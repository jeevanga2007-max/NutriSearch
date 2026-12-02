const { GoogleGenAI } = require("@google/genai");
const { cleanScore, splitIngredients } = require("./helpers");
const { analyse } = require("./rating");
const { dietStatus, hasPossibleAllergenMatch } = require("./personalization");

const DEFAULT_WEIGHTS = {
  nutritionalSuitability: 0.30,
  ingredientQuality: 0.25,
  fitnessGoalCompatibility: 0.20,
  dietaryCompatibility: 0.15,
  foodPreferencesCompatibility: 0.10
};

const RESTRICTION_TO_AVOID = {
  "gluten-free": "gluten",
  "dairy-free": "dairy"
};

function num(doc, key) {
  const v = doc && doc[key];
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

function safeImage(url) {
  return url ? String(url).replace(/^http:\/\//, "https://") : null;
}

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v));
}

function normalizeList(val) {
  if (!Array.isArray(val)) return [];
  return val.map((x) => String(x || "").trim()).filter(Boolean);
}

function hasRecommendationProfile(profile) {
  if (!profile || typeof profile !== "object") return false;
  return Boolean(
    (profile.diet && profile.diet !== "Non-veg") ||
    profile.goal ||
    normalizeList(profile.focusOn).length > 0 ||
    normalizeList(profile.allergies).length > 0 ||
    normalizeList(profile.restrictions).length > 0 ||
    normalizeList(profile.foodPreferences).length > 0
  );
}

function buildAvoidList(profile) {
  const allergies = normalizeList(profile && profile.allergies);
  const restrictions = normalizeList(profile && profile.restrictions);
  const mapped = restrictions.map((r) => RESTRICTION_TO_AVOID[r.toLowerCase()] || r);
  return Array.from(new Set([...allergies, ...mapped]));
}

function toFacts(doc) {
  return {
    category: String(doc.categories_en || "").trim() || null,
    categoryTags: Array.isArray(doc.categories_tags) ? doc.categories_tags : [],
    ingredientsText: String(doc.ingredients_text || "").trim() || null,
    allergens: String(doc.allergens || "").trim() || null,
    allergenTags: Array.isArray(doc.allergens_tags) ? doc.allergens_tags : [],
    traces: String(doc.traces || "").trim() || null,
    traceTags: Array.isArray(doc.traces_tags) ? doc.traces_tags : [],
    dietLabels: Array.isArray(doc.labels_tags) ? doc.labels_tags : [],
    ingredientAnalysisTags: Array.isArray(doc.ingredients_analysis_tags) ? doc.ingredients_analysis_tags : []
  };
}

/**
 * Stage 1: Hard filtering for allergies, dietary restrictions, and missing safety data.
 */
function filterEligibleProduct(doc, profile) {
  if (!doc || !doc.code || !String(doc.product_name || "").trim()) {
    return { eligible: false, reason: "invalid_record", allergySafe: false };
  }

  const facts = toFacts(doc);
  const avoidList = buildAvoidList(profile);
  const hasIngredientData = Boolean(facts.ingredientsText || facts.allergens || facts.allergenTags.length);

  if (avoidList.length > 0) {
    if (!hasIngredientData) {
      return {
        eligible: false,
        reason: "missing_ingredient_data",
        allergySafe: false
      };
    }
    const sources = {
      ingredients: facts.ingredientsText,
      allergens: facts.allergens,
      allergenTags: facts.allergenTags.join(" "),
      traces: facts.traces,
      traceTags: facts.traceTags.join(" ")
    };
    if (hasPossibleAllergenMatch(avoidList, sources)) {
      return {
        eligible: false,
        reason: "allergen_or_restriction_conflict",
        allergySafe: false
      };
    }
  }

  const dietPref = String((profile && profile.diet) || "").trim();
  const dietObj = dietPref && dietPref !== "Non-veg" ? dietStatus(dietPref, facts) : { status: "not_applicable" };
  let dietResult = dietObj.status;

  if (dietResult !== "conflict" && dietPref && dietPref !== "Non-veg") {
    const ingLower = String(facts.ingredientsText || "").toLowerCase();
    const nonVegRe = /\b(?:chicken|beef|pork|mutton|lamb|fish|anchovy|salmon|tuna|shrimp|prawn|crab|lobster|meat|gelatin|lard|tallow)\b/;
    const nonVeganRe = /\b(?:milk|whey|casein|lactose|butter|ghee|cream|cheese|yogurt|curd|paneer|egg|albumin|ovalbumin|honey)\b/;
    if (nonVegRe.test(ingLower)) {
      dietResult = "conflict";
    } else if (dietPref === "Vegan" && (nonVeganRe.test(ingLower) || !facts.ingredientsText)) {
      dietResult = "conflict";
    } else if (dietPref === "Vegetarian" && /\b(?:egg|albumin|ovalbumin)\b/.test(ingLower)) {
      dietResult = "conflict";
    }
  }

  if (dietResult === "conflict") {
    return {
      eligible: false,
      reason: "diet_conflict",
      allergySafe: hasIngredientData
    };
  }

  return {
    eligible: true,
    facts,
    dietResult,
    allergySafe: hasIngredientData
  };
}

function scoreNutrition(doc) {
  const gradeMap = { a: 95, b: 78, c: 60, d: 38, e: 18 };
  const grade = cleanScore(doc.nutriscore_grade);
  let score = grade ? gradeMap[grade] : 35; // never reward ungraded products

  const sugars = num(doc, "sugars_100g");
  const satFat = num(doc, "saturated-fat_100g");
  const salt = num(doc, "salt_100g");
  const fiber = num(doc, "fiber_100g");
  const proteins = num(doc, "proteins_100g");

  let presentCount = 0;
  if (sugars !== null) {
    presentCount++;
    if (sugars <= 5) score += 6;
    else if (sugars > 22.5) score -= 10;
  }
  if (satFat !== null) {
    presentCount++;
    if (satFat <= 1.5) score += 5;
    else if (satFat > 5) score -= 8;
  }
  if (salt !== null) {
    presentCount++;
    if (salt <= 0.3) score += 5;
    else if (salt > 1.5) score -= 8;
  }
  if (fiber !== null) {
    presentCount++;
    if (fiber >= 6) score += 6;
  }
  if (proteins !== null) {
    presentCount++;
    if (proteins >= 10) score += 5;
  }

  if (presentCount === 0) {
    score = Math.min(score, 25); // missing nutrition cannot score high
  }

  return clamp(Math.round(score));
}

function scoreIngredients(doc) {
  const ingText = String(doc.ingredients_text || "").trim();
  if (!ingText) return 20; // missing ingredients penalized

  const rating = analyse(doc);
  let score = 82;
  const warns = rating.highlights.filter((h) => h.type === "warn" && (h.text.startsWith("Additive:") || h.text.includes("additives") || h.text === "Ultra-processed"));
  score -= warns.length * 14;
  if (rating.highlights.some((h) => h.text === "Minimally processed")) score += 12;
  if (splitIngredients(ingText).length <= 5) score += 6;
  return clamp(Math.round(score));
}

function scoreFitnessGoals(doc, profile) {
  const goal = String((profile && profile.goal) || "");
  const focusOn = normalizeList(profile && profile.focusOn);
  if (!goal && focusOn.length === 0) return 60;

  const kcal = num(doc, "energy-kcal_100g");
  const proteins = num(doc, "proteins_100g");
  const sugars = num(doc, "sugars_100g");
  const fat = num(doc, "fat_100g");
  const fiber = num(doc, "fiber_100g");
  const salt = num(doc, "salt_100g");
  const sodium = num(doc, "sodium_100g");
  const effectiveSodium = sodium !== null ? sodium : (salt !== null ? salt / 2.5 : null);

  const subScores = [];

  if (goal === "Build muscle") {
    subScores.push(proteins === null ? 25 : clamp(Math.round((proteins / 20) * 100)));
  } else if (goal === "Lose weight") {
    if (kcal === null && sugars === null) subScores.push(25);
    else {
      let s = 70;
      if (kcal !== null) s = kcal <= 150 ? 92 : kcal <= 300 ? 70 : 35;
      if (sugars !== null && sugars > 15) s -= 20;
      subScores.push(clamp(s));
    }
  } else if (goal === "Eat healthier" || goal === "Maintain") {
    const g = cleanScore(doc.nutriscore_grade);
    subScores.push(g === "a" ? 95 : g === "b" ? 80 : g === "c" ? 65 : g ? 35 : 40);
  }

  for (const f of focusOn) {
    if (f === "High protein") {
      subScores.push(proteins === null ? 25 : clamp(Math.round((proteins / 18) * 100)));
    } else if (f === "Low sugar") {
      subScores.push(sugars === null ? 25 : sugars <= 5 ? 95 : sugars <= 12 ? 65 : 25);
    } else if (f === "Low fat") {
      subScores.push(fat === null ? 25 : fat <= 3 ? 95 : fat <= 10 ? 65 : 25);
    } else if (f === "Low sodium") {
      subScores.push(effectiveSodium === null ? 25 : effectiveSodium <= 0.12 ? 95 : effectiveSodium <= 0.4 ? 65 : 25);
    } else if (f === "High fibre") {
      subScores.push(fiber === null ? 25 : clamp(Math.round((fiber / 10) * 100)));
    }
  }

  if (subScores.length === 0) return 60;
  return Math.round(subScores.reduce((a, b) => a + b, 0) / subScores.length);
}

function scoreDietary(dietResult) {
  if (dietResult === "match") return 100;
  if (dietResult === "unknown") return 40;
  return 70; // no dietary restriction specified
}

function scoreFoodPreferences(doc, profile) {
  const prefs = normalizeList(profile && profile.foodPreferences);
  if (prefs.length === 0) return 60;
  const haystack = [
    doc.product_name,
    doc.brands,
    doc.categories_en,
    doc.ingredients_text
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const hits = prefs.filter((p) => haystack.includes(p.toLowerCase())).length;
  if (hits === 0) return 35;
  return clamp(65 + hits * 20);
}

function buildDeterministicExplanation(doc, profile, subScores, filterRes) {
  const matchedPreferences = [];
  const nutritionalFactors = [];
  const ingredientFactors = [];
  const disadvantages = [];
  const uncertainties = [];

  const goal = String((profile && profile.goal) || "");
  const focusOn = normalizeList(profile && profile.focusOn);
  const diet = String((profile && profile.diet) || "");

  if (diet && filterRes.dietResult === "match") {
    matchedPreferences.push(`Matches ${diet} preference`);
  } else if (diet && filterRes.dietResult === "unknown") {
    uncertainties.push(`${diet} suitability is unconfirmed because ingredient/label tags are incomplete.`);
  }

  const proteins = num(doc, "proteins_100g");
  const sugars = num(doc, "sugars_100g");
  const fat = num(doc, "fat_100g");
  const satFat = num(doc, "saturated-fat_100g");
  const fiber = num(doc, "fiber_100g");
  const salt = num(doc, "salt_100g");
  const kcal = num(doc, "energy-kcal_100g");

  if (proteins !== null) {
    if ((goal === "Build muscle" || focusOn.includes("High protein")) && proteins >= 10) {
      matchedPreferences.push("High protein");
      nutritionalFactors.push(`Protein: ${proteins} g per 100 g`);
    } else if (proteins >= 8) {
      nutritionalFactors.push(`Protein: ${proteins} g per 100 g`);
    }
  } else if (goal === "Build muscle" || focusOn.includes("High protein")) {
    uncertainties.push("Protein per 100 g is missing.");
  }

  if (sugars !== null) {
    if (sugars <= 5) {
      if (focusOn.includes("Low sugar")) matchedPreferences.push("Low sugar");
      nutritionalFactors.push(`Low sugar: ${sugars} g per 100 g`);
    } else if (sugars > 22.5) {
      disadvantages.push(`High sugar (${sugars} g per 100 g)`);
    }
  } else {
    uncertainties.push("Sugars per 100 g is not listed.");
  }

  if (satFat !== null && satFat > 5) {
    disadvantages.push(`High saturated fat (${satFat} g per 100 g)`);
  }
  if (salt !== null) {
    if (salt <= 0.3) {
      if (focusOn.includes("Low sodium")) matchedPreferences.push("Low sodium");
      nutritionalFactors.push(`Low salt: ${salt} g per 100 g`);
    } else if (salt > 1.5) {
      disadvantages.push(`High salt (${salt} g per 100 g)`);
    }
  }
  if (fiber !== null && fiber >= 6) {
    if (focusOn.includes("High fibre")) matchedPreferences.push("High fibre");
    nutritionalFactors.push(`Dietary fibre: ${fiber} g per 100 g`);
  }
  if (fat !== null && fat <= 3 && focusOn.includes("Low fat")) {
    matchedPreferences.push("Low fat");
    nutritionalFactors.push(`Low fat: ${fat} g per 100 g`);
  }

  if (!String(doc.ingredients_text || "").trim()) {
    uncertainties.push("Ingredients list is missing; not marked allergy-safe.");
  } else {
    const rating = analyse(doc);
    const additiveWarns = rating.highlights.filter((h) => h.type === "warn" && h.text.startsWith("Additive:"));
    if (additiveWarns.length > 0) {
      disadvantages.push(additiveWarns.map((w) => w.text).join(", "));
    } else {
      ingredientFactors.push("No flagged watch-list additives detected in available data.");
    }
    if (Number(doc.nova_group) === 4) {
      disadvantages.push("Ultra-processed (NOVA group 4)");
    } else if (Number(doc.nova_group) === 1) {
      ingredientFactors.push("Minimally processed (NOVA group 1)");
    }
  }

  const grade = cleanScore(doc.nutriscore_grade);
  const parts = [];
  if (matchedPreferences.length > 0) {
    parts.push(`Matches your preferences (${matchedPreferences.join(", ")}).`);
  }
  if (nutritionalFactors.length > 0) {
    parts.push(`Key nutrition: ${nutritionalFactors.slice(0, 3).join("; ")}.`);
  }
  if (grade) {
    parts.push(`Existing Nutri-Score: ${grade.toUpperCase()}.`);
  }
  if (parts.length === 0) {
    parts.push("Eligible based on available catalog nutrition and ingredient records.");
  }

  return {
    summary: parts.join(" "),
    matchedPreferences,
    nutritionalFactors,
    ingredientFactors,
    disadvantages,
    uncertainties,
    kcal
  };
}

async function maybeRefineWithAi(items, profile) {
  const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
  const rawModel = String(process.env.GEMINI_MODEL || "").trim();
  if (!apiKey || !rawModel || items.length === 0) return false;
  const model = /^gemini\s+/i.test(rawModel) ? rawModel.toLowerCase().replace(/\s+/g, "-") : rawModel;

  try {
    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 6000, retryOptions: { attempts: 1 } } });
    const payload = items.slice(0, 5).map((it) => ({
      code: it.code,
      name: it.name,
      suitabilityScore: it.suitabilityScore,
      nutriScore: it.score ? it.score.toUpperCase() : "ungraded",
      matched: it.explanation.matchedPreferences,
      facts: it.explanation.nutritionalFactors,
      disadvantages: it.explanation.disadvantages,
      uncertainties: it.explanation.uncertainties
    }));

    const res = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text:
                "Write a concise 1-2 sentence grounded explanation for each product using ONLY the provided facts. " +
                "Never invent numbers, never make medical/allergy-safe claims, and return JSON { explanations: [{ code, text }] }.\n" +
                JSON.stringify({ goal: profile.goal || null, focusOn: profile.focusOn || [], products: payload })
            }
          ]
        }
      ],
      config: { temperature: 0.1, responseMimeType: "application/json" }
    });

    const parsed = JSON.parse(res.text || "{}");
    const byCode = new Map((parsed.explanations || []).map((e) => [String(e.code), String(e.text || "").trim()]));
    for (const item of items) {
      const text = byCode.get(item.code);
      if (text && text.length >= 15 && text.length <= 320 && !/(?:cure|diagnos|treat|medically|allergy[- ]?free)/i.test(text)) {
        item.explanation.aiSummary = text;
      }
    }
    return true;
  } catch {
    return false;
  }
}

async function buildRecommendations(docs, profile, options = {}) {
  const weights = { ...DEFAULT_WEIGHTS, ...(options.weights || {}) };
  const limit = options.limit || 6;
  const profileComplete = hasRecommendationProfile(profile);

  const scored = [];
  let excludedCount = 0;

  for (const doc of docs || []) {
    const filterRes = filterEligibleProduct(doc, profile);
    if (!filterRes.eligible) {
      excludedCount++;
      continue;
    }

    const subScores = {
      nutritionalSuitability: scoreNutrition(doc),
      ingredientQuality: scoreIngredients(doc),
      fitnessGoalCompatibility: scoreFitnessGoals(doc, profile),
      dietaryCompatibility: scoreDietary(filterRes.dietResult),
      foodPreferencesCompatibility: scoreFoodPreferences(doc, profile)
    };

    const suitabilityScore = Math.round(
      subScores.nutritionalSuitability * weights.nutritionalSuitability +
      subScores.ingredientQuality * weights.ingredientQuality +
      subScores.fitnessGoalCompatibility * weights.fitnessGoalCompatibility +
      subScores.dietaryCompatibility * weights.dietaryCompatibility +
      subScores.foodPreferencesCompatibility * weights.foodPreferencesCompatibility
    );

    const explanation = buildDeterministicExplanation(doc, profile, subScores, filterRes);

    scored.push({
      code: doc.code,
      name: String(doc.product_name || "Unnamed product").trim(),
      brand: String(doc.brands || "").split(",")[0].trim(),
      size: doc.quantity || "",
      category: String(doc.categories_en || "").trim(),
      image: safeImage(doc.image_small_url || doc.image_url),
      score: cleanScore(doc.nutriscore_grade),
      suitabilityScore,
      subScores,
      allergySafe: filterRes.allergySafe,
      nutritionHighlights: {
        energyKcal: num(doc, "energy-kcal_100g"),
        proteins: num(doc, "proteins_100g"),
        sugars: num(doc, "sugars_100g"),
        fat: num(doc, "fat_100g"),
        saturatedFat: num(doc, "saturated-fat_100g"),
        fiber: num(doc, "fiber_100g"),
        salt: num(doc, "salt_100g")
      },
      explanation
    });
  }

  const bySuitability = scored.slice().sort((a, b) => b.suitabilityScore - a.suitabilityScore);
  const topMatches = bySuitability.slice(0, limit);

  const goalMatches = scored
    .slice()
    .sort((a, b) => b.subScores.fitnessGoalCompatibility - a.subScores.fitnessGoalCompatibility || b.suitabilityScore - a.suitabilityScore)
    .slice(0, limit);

  const ingredientFriendly = scored
    .filter((item) => item.allergySafe)
    .sort((a, b) => b.subScores.ingredientQuality - a.subScores.ingredientQuality || b.suitabilityScore - a.suitabilityScore)
    .slice(0, limit);

  const disadvantaged = scored
    .filter((item) => item.explanation.disadvantages.length > 0)
    .sort((a, b) => a.suitabilityScore - b.suitabilityScore)
    .slice(0, 3);

  const betterAlternatives = disadvantaged.map((item) => {
    const better = bySuitability.find(
      (cand) => cand.code !== item.code && cand.suitabilityScore > item.suitabilityScore + 10
    );
    return better ? { forProduct: item, alternative: better } : null;
  }).filter(Boolean);

  const aiEnhanced = options.useAi === false ? false : await maybeRefineWithAi(topMatches, profile || {});

  return {
    profileComplete,
    weights,
    totalEvaluated: (docs || []).length,
    eligibleCount: scored.length,
    excludedCount,
    topMatches,
    goalMatches,
    ingredientFriendly,
    betterAlternatives,
    aiEnhanced,
    emptyReason:
      scored.length === 0
        ? "No eligible products matched your dietary, allergy, and ingredient verification requirements. Try adjusting your filters or adding products with complete ingredient labels."
        : ""
  };
}

module.exports = {
  DEFAULT_WEIGHTS,
  hasRecommendationProfile,
  filterEligibleProduct,
  scoreNutrition,
  scoreIngredients,
  scoreFitnessGoals,
  buildRecommendations
};
