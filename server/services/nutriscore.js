const NUTRIENT_KEYS = [
  "energy-kcal_100g",
  "fat_100g",
  "saturated-fat_100g",
  "carbohydrates_100g",
  "sugars_100g",
  "fiber_100g",
  "proteins_100g",
  "salt_100g",
  "sodium_100g"
];

const CORE_GRADING_KEYS = ["energy-kcal_100g", "saturated-fat_100g", "sugars_100g"];

const PLACEHOLDER_INGREDIENTS = new Set([
  "na", "n a", "none", "null", "undefined", "unknown", "nil", "nothing",
  "test", "testing", "sample", "placeholder", "ingredients", "not available",
  "not applicable", "no ingredients", "error", "failed", "api error",
  "timeout", "unavailable", "tbd", "xxx", "yyy", "zzz"
]);

const PLACEHOLDER_IMAGE_RE = /(?:placeholder|no[-_]?image|default[-_]?img|missing[-_]?image|blank\.|spacer\.)/i;

const LIQUID_QUANTITY_RE = /\b\d+(?:[.,]\d+)?\s*(?:ml|cl|dl|l|litre|liter|litres|liters)\b/i;
const BEVERAGE_NAME_RE = /\b(?:juice|nectar|soda|cola|soft\s*drink|energy\s*drink|sports?\s*drink|sparkling\s*water|mineral\s*water|drinking\s*water|coconut\s*water|iced\s*tea|green\s*tea|lemonade|squash|sharbat|lassi|buttermilk|milkshake|smoothie|beverage|kombu?cha)\b/i;
const WATER_NAME_RE = /^(?:mineral\s+|sparkling\s+|spring\s+|drinking\s+|natural\s+)*water$/i;

function numOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function validateNutrition(doc) {
  if (!doc || typeof doc !== "object") {
    return { usable: false, gradable: false, invalidReason: "Missing product record", presentCount: 0 };
  }

  let presentCount = 0;
  for (const key of NUTRIENT_KEYS) {
    const val = doc[key];
    if (val === undefined || val === null) continue;
    if (typeof val !== "number" || !Number.isFinite(val) || val < 0) {
      return { usable: false, gradable: false, invalidReason: `Invalid negative or non-numeric ${key}`, presentCount };
    }
    if (key === "energy-kcal_100g" && val > 950) {
      return { usable: false, gradable: false, invalidReason: `Impossible energy-kcal_100g (${val})`, presentCount };
    }
    if (key !== "energy-kcal_100g" && val > 100) {
      return { usable: false, gradable: false, invalidReason: `Impossible ${key} (${val} > 100g)`, presentCount };
    }
    presentCount++;
  }

  if (presentCount === 0) {
    return { usable: false, gradable: false, invalidReason: null, presentCount: 0 };
  }

  const hasSaltOrSodium = numOrNull(doc.salt_100g) !== null || numOrNull(doc.sodium_100g) !== null;
  const hasCore = CORE_GRADING_KEYS.every((k) => numOrNull(doc[k]) !== null) && hasSaltOrSodium;

  return {
    usable: true,
    gradable: hasCore,
    invalidReason: null,
    presentCount,
    completeness: hasCore ? (presentCount >= 7 ? "complete" : "gradable") : "partial"
  };
}

function validateIngredients(text) {
  if (typeof text !== "string") return false;
  const trimmed = text.trim();
  if (trimmed.length < 2) return false;

  const normalized = trimmed.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized || PLACEHOLDER_INGREDIENTS.has(normalized)) return false;

  if (/\b(?:error|failed|exception|timeout|unavailable|404|500|502|503)\b/i.test(trimmed) && trimmed.length < 120) {
    return false;
  }

  const letters = trimmed.replace(/[^a-zA-Z]/g, "");
  if (letters.length < 2) return false;
  if (/^(.)\1+$/i.test(letters)) return false;

  return true;
}

function isValidImageUrl(url) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || PLACEHOLDER_IMAGE_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function validateImage(doc) {
  if (!doc || typeof doc !== "object") return { hasImage: false, validUrl: null };
  const primary = isValidImageUrl(doc.image_url) ? doc.image_url.trim() : null;
  const small = isValidImageUrl(doc.image_small_url) ? doc.image_small_url.trim() : null;
  const validUrl = primary || small || null;
  return { hasImage: Boolean(validUrl), validUrl };
}

function isLiquidProduct(doc) {
  const qty = String(doc.quantity || "");
  const name = String(doc.product_name || "");
  const cat = String(doc.categories_en || "");
  if (LIQUID_QUANTITY_RE.test(qty)) return true;
  if (BEVERAGE_NAME_RE.test(name) || BEVERAGE_NAME_RE.test(cat)) return true;
  return false;
}

function pointsFromThresholds(value, thresholds) {
  let pts = 0;
  for (const t of thresholds) {
    if (value > t) pts++;
    else break;
  }
  return pts;
}

function computeNutriScore(doc) {
  const nutr = validateNutrition(doc);
  if (!nutr.gradable) return null;

  const kcal = numOrNull(doc["energy-kcal_100g"]);
  const kj = kcal * 4.184;
  const sugars = numOrNull(doc["sugars_100g"]);
  const satFat = numOrNull(doc["saturated-fat_100g"]);
  const salt = numOrNull(doc["salt_100g"]);
  const sodium = numOrNull(doc["sodium_100g"]);
  const sodiumMg = sodium !== null ? sodium * 1000 : (salt / 2.5) * 1000;
  const fiber = numOrNull(doc["fiber_100g"]) ?? 0;
  const proteins = numOrNull(doc["proteins_100g"]) ?? 0;

  const beverage = isLiquidProduct(doc);

  const energyPts = beverage
    ? pointsFromThresholds(kj, [0, 30, 60, 90, 120, 150, 180, 210, 240, 270])
    : pointsFromThresholds(kj, [335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350]);

  const sugarPts = beverage
    ? pointsFromThresholds(sugars, [0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13.5])
    : pointsFromThresholds(sugars, [4.5, 9, 13.5, 18, 22.5, 27, 31, 36, 40, 45]);

  const satFatPts = pointsFromThresholds(satFat, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const sodiumPts = pointsFromThresholds(sodiumMg, [90, 180, 270, 360, 450, 540, 630, 720, 810, 900]);

  const negativePoints = energyPts + sugarPts + satFatPts + sodiumPts;
  const fiberPts = pointsFromThresholds(fiber, [0.9, 1.9, 2.8, 3.7, 4.7]);
  const proteinPts = pointsFromThresholds(proteins, [1.6, 3.2, 4.8, 6.4, 8.0]);

  const positivePoints = negativePoints >= 11 ? fiberPts : fiberPts + proteinPts;
  const score = negativePoints - positivePoints;

  let grade;
  if (beverage) {
    const name = String(doc.product_name || "").trim();
    if (WATER_NAME_RE.test(name) && kcal === 0 && sugars === 0) grade = "a";
    else if (score <= 1) grade = "b";
    else if (score <= 5) grade = "c";
    else if (score <= 9) grade = "d";
    else grade = "e";
  } else {
    if (score <= -1) grade = "a";
    else if (score <= 2) grade = "b";
    else if (score <= 10) grade = "c";
    else if (score <= 18) grade = "d";
    else grade = "e";
  }

  return {
    grade,
    score,
    negativePoints,
    positivePoints,
    isBeverage: beverage,
    methodology: "nutriscore-fsa-v1",
    completeness: nutr.completeness
  };
}

function classifyProductAction(doc) {
  const existingGrade = String(doc.nutriscore_grade || "").trim().toLowerCase();
  const isAlreadyGraded = ["a", "b", "c", "d", "e"].includes(existingGrade);
  const nutr = validateNutrition(doc);
  const hasIngredients = validateIngredients(doc.ingredients_text);
  const img = validateImage(doc);
  const hasUsefulInfo = nutr.usable || hasIngredients;

  if (!hasUsefulInfo) {
    return {
      action: "delete",
      reason: img.hasImage ? "rule_c_image_only_no_useful_info" : "rule_a_no_image_no_useful_info",
      hasImage: img.hasImage,
      nutr,
      hasIngredients
    };
  }

  if (isAlreadyGraded) {
    return {
      action: "preserve_graded",
      grade: existingGrade,
      hasImage: img.hasImage,
      nutr,
      hasIngredients
    };
  }

  const computed = computeNutriScore(doc);
  if (computed) {
    return {
      action: "grade",
      computed,
      hasImage: img.hasImage,
      nutr,
      hasIngredients
    };
  }

  return {
    action: "keep_ungraded",
    hasImage: img.hasImage,
    nutr,
    hasIngredients
  };
}

module.exports = {
  NUTRIENT_KEYS,
  validateNutrition,
  validateIngredients,
  isValidImageUrl,
  validateImage,
  isLiquidProduct,
  computeNutriScore,
  classifyProductAction
};
