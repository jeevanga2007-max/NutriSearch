const { cleanScore } = require("./helpers");
const { toSummary } = require("./productDb");
const { filterEligibleProduct } = require("./recommendations");
const { POPULAR_BRANDS } = require("../config/popularBrands");

// All tunable recommendation thresholds, point weights, and request limits live here.
const RECOMMENDATION_CONFIG = Object.freeze({
    defaultLimit: 6,
    maxLimit: 12,
    maxExclude: 24,
    candidateSampleSize: 300,
    weightFloor: 0.1,
    estimatedGradeMultiplier: 0.5,
    points: Object.freeze({
        nutriScore: Object.freeze({ a: 2, b: 1, c: 0, d: -1, e: -1 }),
        image: 1,
        novaGroupFour: -1,
        strongMatch: 2,
        weakMatch: 1,
        foodPreferenceMatch: 1
    }),
    focus: Object.freeze({
        "Low sugar": Object.freeze({ key: "sugars_100g", direction: "max", strong: 5, weak: 10, reason: "Low sugar" }),
        "Low sodium": Object.freeze({ key: "salt_100g", direction: "max", strong: 0.3, weak: 0.75, reason: "Low sodium" }),
        "High protein": Object.freeze({ key: "proteins_100g", direction: "min", strong: 10, weak: 6, reason: "High protein" }),
        "Low fat": Object.freeze({ key: "fat_100g", direction: "max", strong: 3, weak: 8, reason: "Low fat" }),
        "High fibre": Object.freeze({ key: "fiber_100g", direction: "min", strong: 6, weak: 3, reason: "High fibre" })
    }),
    goals: Object.freeze({
        "Lose weight": Object.freeze({ key: "energy-kcal_100g", direction: "max", strong: 250, weak: 350, reason: "Lower energy" }),
        "Build muscle": Object.freeze({ focus: "High protein" }),
        Maintain: Object.freeze({ strongGrades: Object.freeze(["a", "b"]), weakGrades: Object.freeze(["c"]), reason: "Nutri-Score A–C" })
    })
});

const AVOID_FIELDS = ["ingredients_text", "allergens", "allergens_tags", "traces", "traces_tags"];
const AVOID_ALIASES = Object.freeze({
    peanut: ["peanut", "peanuts", "groundnut", "groundnuts", "arachis"],
    peanuts: ["peanut", "peanuts", "groundnut", "groundnuts", "arachis"],
    "tree nut": ["almond", "hazelnut", "walnut", "cashew", "pecan", "pistachio", "macadamia", "brazil nut"],
    "tree nuts": ["almond", "hazelnut", "walnut", "cashew", "pecan", "pistachio", "macadamia", "brazil nut"],
    gluten: ["gluten", "wheat", "barley", "rye", "malt", "triticale"],
    "gluten-free": ["gluten", "wheat", "barley", "rye", "malt", "triticale"],
    dairy: ["milk", "casein", "whey", "lactose", "butter", "cream", "cheese", "ghee", "yogurt", "curd", "paneer"],
    "dairy-free": ["milk", "casein", "whey", "lactose", "butter", "cream", "cheese", "ghee", "yogurt", "curd", "paneer"],
    soy: ["soy", "soya", "soybean", "soybeans"],
    egg: ["egg", "eggs", "albumin", "ovalbumin"],
    eggs: ["egg", "eggs", "albumin", "ovalbumin"],
    fish: ["fish", "anchovy", "cod", "salmon", "tuna"],
    shellfish: ["shellfish", "shrimp", "prawn", "crab", "lobster", "mollusc"]
});

function cleanList(value) {
    if (!Array.isArray(value)) return [];
    return value.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean);
}

function profileHasProductPreferences(profile) {
    if (!profile || typeof profile !== "object") return false;
    return Boolean(
        Object.hasOwn(RECOMMENDATION_CONFIG.goals, profile.goal) ||
        cleanList(profile.focusOn).some((item) => Object.hasOwn(RECOMMENDATION_CONFIG.focus, item)) ||
        ["Vegetarian", "Eggetarian", "Vegan"].includes(profile.diet) ||
        cleanList(profile.allergies).length ||
        cleanList(profile.restrictions).length ||
        cleanList(profile.foodPreferences).length
    );
}

function lower(value) {
    return String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function allergyTerms(profile) {
    const raw = [...cleanList(profile && profile.allergies), ...cleanList(profile && profile.restrictions)];
    const expanded = new Set();
    for (const item of raw) {
        const key = lower(item);
        const matchingGroups = Object.entries(AVOID_ALIASES)
            .filter(([group, aliases]) => group === key || aliases.includes(key))
            .map(([, aliases]) => aliases);
        if (matchingGroups.length) matchingGroups.flat().forEach((alias) => expanded.add(alias));
        else expanded.add(item.trim());
    }
    return Array.from(expanded).filter(Boolean);
}

function buildCandidatePipeline({ exclude = [], profile = null, popularOnly = false } = {}) {
    const filters = [
        { code: { $type: "string", $regex: /^[0-9]{8,14}$/, $nin: exclude } },
        { product_name: { $type: "string", $ne: "" } },
        { brands: { $type: "string", $ne: "" } },
        { $or: [
            { image_small_url: { $type: "string", $ne: "" } },
            { image_url: { $type: "string", $ne: "" } }
        ] },
        { "energy-kcal_100g": { $type: "number", $gte: 0 } },
        { sugars_100g: { $type: "number", $gte: 0 } },
        { salt_100g: { $type: "number", $gte: 0 } }
    ];
    const avoid = allergyTerms(profile);
    if (avoid.length) {
        filters.push({ $or: AVOID_FIELDS.map((field) => ({ [field]: { $type: "string", $ne: "" } })) });
        filters.push({ $nor: avoid.map((term) => {
            const words = AVOID_ALIASES[lower(term)] || [term];
            const pattern = new RegExp("\\b(?:" + words.map(escapeRegex).join("|") + ")\\b", "i");
            return { $or: AVOID_FIELDS.map((field) => ({ [field]: pattern })) };
        }) });
    }

    const pipeline = [
        { $match: { $and: filters } },
        { $set: { _recommendationBrand: {
            $toLower: {
                $trim: {
                    input: { $arrayElemAt: [{ $split: ["$brands", ","] }, 0] }
                }
            }
        } } }
    ];
    if (popularOnly) {
        pipeline.push({ $match: { _recommendationBrand: { $in: POPULAR_BRANDS.map((brand) => brand.toLocaleLowerCase()) } } });
    }
    pipeline.push({ $sample: { size: RECOMMENDATION_CONFIG.candidateSampleSize } });
    return pipeline;
}

async function loadCandidateProducts(collection, options) {
    return collection.aggregate(buildCandidatePipeline(options), { maxTimeMS: 12000 }).toArray();
}

function classifyThreshold(value, rule) {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    if (rule.direction === "max") {
        if (value <= rule.strong) return "strong";
        if (value <= rule.weak) return "weak";
    } else {
        if (value >= rule.strong) return "strong";
        if (value >= rule.weak) return "weak";
    }
    return null;
}

function preferenceMatches(product, profile) {
    const matches = [];
    for (const focus of cleanList(profile && profile.focusOn)) {
        const rule = RECOMMENDATION_CONFIG.focus[focus];
        if (!rule) continue;
        const strength = classifyThreshold(product[rule.key], rule);
        if (strength) matches.push({ strength, reason: rule.reason });
    }

    const goal = RECOMMENDATION_CONFIG.goals[profile && profile.goal];
    if (goal && goal.key) {
        const strength = classifyThreshold(product[goal.key], goal);
        if (strength) matches.push({ strength, reason: goal.reason });
    } else if (goal && goal.focus) {
        const rule = RECOMMENDATION_CONFIG.focus[goal.focus];
        const strength = classifyThreshold(product[rule.key], rule);
        if (strength) matches.push({ strength, reason: rule.reason });
    } else if (goal && goal.strongGrades) {
        const grade = cleanScore(product.nutriscore_grade);
        if (goal.strongGrades.includes(grade)) matches.push({ strength: "strong", reason: goal.reason });
        else if (goal.weakGrades.includes(grade)) matches.push({ strength: "weak", reason: goal.reason });
    }

    const foodPreferences = cleanList(profile && profile.foodPreferences).map(lower);
    if (foodPreferences.length) {
        const searchable = lower([
            product.product_name,
            product.brands,
            product.categories_en,
            product.ingredients_text
        ].filter(Boolean).join(" "));
        if (foodPreferences.some((item) => item.length > 1 && searchable.includes(item))) {
            matches.push({ strength: "weak", reason: "Matches a food preference", points: RECOMMENDATION_CONFIG.points.foodPreferenceMatch });
        }
    }
    return matches;
}

function isEstimatedGrade(product) {
    return Boolean(product && product.nutriscore_methodology === "nutriscore-fsa-v1");
}

function baseScore(product) {
    const grade = cleanScore(product.nutriscore_grade);
    let gradePoints = grade ? RECOMMENDATION_CONFIG.points.nutriScore[grade] : 0;
    const estimated = isEstimatedGrade(product);
    if (estimated) gradePoints *= RECOMMENDATION_CONFIG.estimatedGradeMultiplier;
    const image = product.image_small_url || product.image_url;
    return gradePoints +
        (image ? RECOMMENDATION_CONFIG.points.image : 0) +
        (Number(product.nova_group) === 4 ? RECOMMENDATION_CONFIG.points.novaGroupFour : 0);
}

function assessCandidate(product, profile, { popular = false } = {}) {
    const filterResult = filterEligibleProduct(product, profile || {});
    if (!filterResult.eligible) return null;
    const matches = popular ? [] : preferenceMatches(product, profile || {});
    const hardPreferenceExists = Boolean(
        ["Vegetarian", "Eggetarian", "Vegan"].includes(profile && profile.diet) ||
        cleanList(profile && profile.allergies).length ||
        cleanList(profile && profile.restrictions).length
    );
    const hasAvoidPreference = Boolean(cleanList(profile && profile.allergies).length || cleanList(profile && profile.restrictions).length);
    let hardMatchStrength = null;
    if (hasAvoidPreference && filterResult.allergySafe) hardMatchStrength = "strong";
    else if (["Vegetarian", "Eggetarian", "Vegan"].includes(profile && profile.diet)) {
        hardMatchStrength = filterResult.dietResult === "match" ? "strong" : filterResult.dietResult === "unknown" ? "weak" : null;
    }
    const why = Array.from(new Set(matches.map((match) => match.reason)));
    if (hardPreferenceExists && why.length === 0 && hardMatchStrength) why.push("Fits your dietary settings");
    let score = baseScore(product);
    for (const match of matches) {
        score += match.points || RECOMMENDATION_CONFIG.points[match.strength + "Match"];
    }
    if (hardMatchStrength && matches.length === 0) score += RECOMMENDATION_CONFIG.points[hardMatchStrength + "Match"];
    const summary = toSummary(product);
    const grade = cleanScore(product.nutriscore_grade);
    return {
        code: String(summary.code),
        brand: lower(summary.brand) || String(summary.code),
        recommendationScore: Math.max(RECOMMENDATION_CONFIG.weightFloor, score),
        hasPreferenceMatch: matches.length > 0 || Boolean(hardMatchStrength),
        hasStrongMatch: matches.some((match) => match.strength === "strong") || (hardMatchStrength === "strong" && matches.length === 0),
        why,
        output: {
            code: summary.code,
            name: summary.name,
            brand: summary.brand,
            size: summary.size,
            score: grade,
            estimated: isEstimatedGrade(product),
            image: summary.image || (product.image_url ? String(product.image_url).replace(/^http:\/\//, "https://") : null),
            why
        }
    };
}

function pickWeightedWithoutReplacement(candidates, limit, random = Math.random, existing = []) {
    const usedCodes = new Set(existing.map((item) => String(item.code)));
    const usedBrands = new Set(existing.map((item) => item.brand));
    const ranked = [];
    for (const item of candidates || []) {
        if (usedCodes.has(String(item.code)) || usedBrands.has(item.brand)) continue;
        const value = Math.min(1, Math.max(Number.MIN_VALUE, Number(random()) || 0));
        const weight = Math.max(RECOMMENDATION_CONFIG.weightFloor, Number(item.recommendationScore) || 0);
        ranked.push({ item, key: Math.pow(value, 1 / weight) });
    }
    ranked.sort((a, b) => b.key - a.key);
    const result = existing.slice();
    for (const { item } of ranked) {
        if (result.length >= limit) break;
        if (usedCodes.has(String(item.code)) || usedBrands.has(item.brand)) continue;
        result.push(item);
        usedCodes.add(String(item.code));
        usedBrands.add(item.brand);
    }
    return result;
}

function recommendFromCandidates(personalizedDocs, popularDocs, profile, limit = RECOMMENDATION_CONFIG.defaultLimit, random = Math.random) {
    const isPersonalized = profileHasProductPreferences(profile);
    if (!isPersonalized) {
        const picks = pickWeightedWithoutReplacement(
            (popularDocs || []).map((doc) => assessCandidate(doc, null, { popular: true })).filter(Boolean),
            limit,
            random
        );
        return { mode: "popular", reason: "", products: picks.map((pick) => pick.output) };
    }

    const candidates = (personalizedDocs || []).map((doc) => assessCandidate(doc, profile)).filter(Boolean);
    let picked = pickWeightedWithoutReplacement(candidates.filter((item) => item.hasStrongMatch), limit, random);
    if (picked.length < limit) {
        picked = pickWeightedWithoutReplacement(
            candidates.filter((item) => item.hasPreferenceMatch),
            limit,
            random,
            picked
        );
    }
    if (picked.length < limit) {
        const popular = (popularDocs || []).map((doc) => assessCandidate(doc, profile)).filter(Boolean);
        picked = pickWeightedWithoutReplacement(popular, limit, random, picked);
    }
    const reasons = Array.from(new Set(picked.flatMap((item) => item.why))).slice(0, 5);
    return {
        mode: "personalised",
        reason: reasons.length ? "Picked for: " + reasons.map((reason) => reason.toLowerCase()).join(", ") : "",
        products: picked.map((item) => item.output)
    };
}

function parseLimit(value) {
    if (value === undefined) return RECOMMENDATION_CONFIG.defaultLimit;
    if (typeof value !== "string" || !/^\d+$/.test(value.trim())) return null;
    return Math.min(RECOMMENDATION_CONFIG.maxLimit, Math.max(1, Number(value)));
}

function parseExclude(value) {
    if (value === undefined || value === "") return [];
    if (typeof value !== "string") return null;
    const codes = Array.from(new Set(value.split(",").filter(Boolean))).slice(0, RECOMMENDATION_CONFIG.maxExclude);
    if (codes.some((code) => !/^[0-9]{8,14}$/.test(code))) return null;
    return codes;
}

module.exports = {
    RECOMMENDATION_CONFIG,
    buildCandidatePipeline,
    loadCandidateProducts,
    classifyThreshold,
    profileHasProductPreferences,
    preferenceMatches,
    baseScore,
    pickWeightedWithoutReplacement,
    recommendFromCandidates,
    parseLimit,
    parseExclude
};
