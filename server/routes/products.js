// /api/products routes

const express = require("express");
const { searchProducts, getProduct, getSimilarProducts, suggestProduct, getCollection } = require("../services/productDb");
const { currentUser, getRecommendationProfile } = require("../services/auth");
const { assessProduct, rankAlternatives, hasProductPreferences, buildPersonalizedView } = require("../services/personalization");
const { getAiSelection } = require("../services/aiAssessment");
const { extractProductLabels } = require("../services/labelExtractor");
const { buildRecommendations, hasRecommendationProfile } = require("../services/recommendations");
const { loadCandidateProducts, profileHasProductPreferences, recommendFromCandidates, parseLimit, parseExclude } = require("../services/recommend");

const router = express.Router();

const extractAttempts = new Map();
function tooManyExtractions(ip) {
    try {
        if (typeof ip !== "string" || !ip) return false;
        const now = Date.now();
        const entry = extractAttempts.get(ip);
        if (!entry || entry.resetAt <= now) {
            extractAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
            return false;
        }
        entry.count++;
        return entry.count > 30;
    } catch (_) {
        return false;
    }
}

router.post("/extract-label", express.json({ limit: "12mb" }), async function (req, res, next) {
    if (tooManyExtractions(req.ip)) {
        return res.status(429).json({ error: "Too many scan requests. Please wait a few minutes and try again." });
    }
    try {
        const body = req.body || {};
        const result = await extractProductLabels({
            frontImage: body.frontImage,
            ingredientsImage: body.ingredientsImage,
            nutritionImage: body.nutritionImage
        });
        if (!result.ok) {
            return res.status(422).json(result);
        }
        res.json(result);
    } catch (error) {
        next(error);
    }
});


// GET /api/products/recommendations
router.get("/recommendations", async function (req, res, next) {
    try {
        const user = await currentUser(req);
        res.set("Cache-Control", "no-store");

        if (!user) {
            return res.json({
                authenticated: false,
                profileComplete: false,
                topMatches: [],
                goalMatches: [],
                ingredientFriendly: [],
                betterAlternatives: []
            });
        }

        const profile = user.profile || {};
        if (!hasRecommendationProfile(profile)) {
            return res.json({
                authenticated: true,
                profileComplete: false,
                topMatches: [],
                goalMatches: [],
                ingredientFriendly: [],
                betterAlternatives: []
            });
        }

        const q = String(req.query.q || "").trim();
        const products = await getCollection();
        const queryFilter = q.length >= 2
            ? { $or: [{ product_name: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }, { categories_en: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }] }
            : { ingredients_text: { $exists: true, $ne: "" } };

        const docs = await products
            .find(queryFilter, { projection: { _id: 0 } })
            .sort({ nutriscore_grade: 1 })
            .limit(250)
            .toArray();
        const result = await buildRecommendations(docs, profile, { limit: 6 });
        res.json({
            authenticated: true,
            ...result
        });
    } catch (error) {
        next(error);
    }
});

// GET /api/products/stats
router.get("/stats", async function (req, res, next) {
    try {
        const products = await getCollection();
        const totalProducts = await products.countDocuments({});
        res.set("Cache-Control", "no-store");
        res.json({ totalProducts: totalProducts });
    } catch (error) {
        next(error);
    }
});

// GET /api/products/search?q=maggi
router.get("/search", async function (req, res, next) {

    const query = String(req.query.q || "").trim();

    if (query.length < 2 || query.length > 60) {
        return res.status(400).json({ error: "Type 2 to 60 characters to search." });
    }

    try {
        const products = await searchProducts(query);
        res.json({ query: query, count: products.length, products: products });
    } catch (error) {
        next(error);
    }
});

// GET /api/products/recommended?limit=6&exclude=8901234567890
// This home-page endpoint is optional-auth and never returns account profile data.
router.get("/recommended", async function (req, res, next) {
    res.set("Cache-Control", "no-store");
    res.vary("Cookie");
    const limit = parseLimit(req.query.limit);
    if (limit === null) return res.status(400).json({ error: "limit must be a positive number." });
    const exclude = parseExclude(req.query.exclude);
    if (exclude === null) return res.status(400).json({ error: "exclude must contain 8 to 14 digit barcodes." });

    try {
        const profile = await getRecommendationProfile(req);
        const personalized = profileHasProductPreferences(profile);
        const products = await getCollection();
        if (!personalized) {
            const popularDocs = await loadCandidateProducts(products, { exclude, popularOnly: true });
            return res.json(recommendFromCandidates([], popularDocs, null, limit));
        }

        const [personalizedDocs, popularDocs] = await Promise.all([
            loadCandidateProducts(products, { exclude, profile }),
            loadCandidateProducts(products, { exclude, profile, popularOnly: true })
        ]);
        res.json(recommendFromCandidates(personalizedDocs, popularDocs, profile, limit));
    } catch (error) {
        next(error);
    }
});

router.post("/:code/assessment", async function (req, res, next) {
    const code = req.params.code;
    if (!/^\d{8,14}$/.test(code)) {
        return res.status(400).json({ error: "That does not look like a valid barcode." });
    }

    try {
        const user = await currentUser(req);
        if (!user) return res.status(401).json({ error: "Please log in to personalize this product." });
        if (!user.profile || !hasProductPreferences(user.profile)) {
            return res.status(409).json({
                code: "PROFILE_REQUIRED",
                error: "Save personalization preferences on your profile to get a product assessment."
            });
        }

        const product = await getProduct(code);
        const candidates = await getSimilarProducts(code, product.assessmentFacts, 40);
        const assessment = assessProduct(product, user.profile);
        const ranked = rankAlternatives(product, candidates, user.profile, 8);
        const selection = await getAiSelection({
            status: assessment.status,
            reasons: assessment.reasons.map(function (reason) { return { id: reason.id, text: reason.text, kind: reason.kind }; }),
            candidates: ranked.eligible.map(function (candidate) {
                return {
                    id: candidate.product.code,
                    reasons: candidate.reasons.map(function (reason) { return { id: reason.id, text: reason.text }; })
                };
            }),
            maxRecommendations: 3
        });

        const selectedReasonIds = selection.available ? selection.selectedReasonIds : [];
        const reasonOrder = new Map(selectedReasonIds.map(function (id, index) { return [id, index]; }));
        const reasons = assessment.reasons.slice().sort(function (a, b) {
            const aPriority = a.kind === "caution" || a.kind === "unknown" ? 0 : 1;
            const bPriority = b.kind === "caution" || b.kind === "unknown" ? 0 : 1;
            return aPriority - bPriority ||
                (reasonOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (reasonOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER);
        });
        const eligibleById = new Map(ranked.eligible.map(function (candidate) { return [candidate.product.code, candidate]; }));
        const recommendationIds = selection.available && selection.alternatives.length
            ? selection.alternatives.map(function (alternative) { return alternative.productId; })
            : ranked.eligible.slice(0, 3).map(function (candidate) { return candidate.product.code; });
        const alternatives = recommendationIds.map(function (id) {
            const candidate = eligibleById.get(id);
            if (!candidate) return null;
            const item = candidate.product;
            const aiChoice = selection.available && selection.alternatives.find(function (alternative) {
                return alternative.productId === id;
            });
            const chosenReasons = new Set(aiChoice ? aiChoice.reasonIds : []);
            const candidateReasons = candidate.reasons.slice().sort(function (a, b) {
                return Number(chosenReasons.has(b.id)) - Number(chosenReasons.has(a.id));
            });
            return {
                code: item.code,
                name: item.name,
                brand: item.brand,
                size: item.size,
                score: item.score,
                image: item.image,
                status: candidate.status,
                reasons: candidateReasons.map(function (reason) { return reason.text; })
            };
        }).filter(Boolean);

        const personalized = buildPersonalizedView(product, user.profile, assessment);

        res.set("Cache-Control", "no-store");
        res.json({
            assessment: {
                status: assessment.status,
                allergyStatus: assessment.allergyStatus,
                reasons,
                cautions: assessment.cautions,
                personalized
            },
            ai: {
                available: selection.available,
                message: selection.available
                    ? "AI selected the most relevant verified facts and catalog alternatives."
                    : selection.reason,
                explanation: selection.explanation || ""
            },
            alternatives,
            withheldAlternativeCount: ranked.withheld.length,
            alternativesMessage: alternatives.length
                ? ""
                : "No sufficiently supported alternatives were found in this product category."
        });
    } catch (error) {
        next(error);
    }
});


// GET /api/products/3017624010701
router.get("/:code", async function (req, res, next) {

    const code = req.params.code;

    // A barcode is only digits (8 to 14 of them)
    if (!/^\d{8,14}$/.test(code)) {
        return res.status(400).json({ error: "That does not look like a valid barcode." });
    }

    try {
        const product = await getProduct(code);
        res.json(product);
    } catch (error) {
        next(error);
    }
});

// POST /api/products   (add a product that is missing)
// Simple limit: 10 additions per hour per visitor
const addAttempts = new Map();

function tooManyAdds(ip) {
    try {
        if (typeof ip !== "string" || !ip) return false;
        const now = Date.now();
        if (addAttempts.size > 5000) {
            for (const [key, entry] of addAttempts) {
                if (entry.resetAt <= now) addAttempts.delete(key);
            }
            if (addAttempts.size > 5000) return false;
        }

        const entry = addAttempts.get(ip);
        if (!entry || entry.resetAt <= now) {
            addAttempts.set(ip, { count: 1, resetAt: now + 60 * 60 * 1000 });
            return false;
        }

        entry.count++;
        return entry.count > 10;
    } catch (_) {
        return false;
    }
}

router.post("/", async function (req, res, next) {

    if (tooManyAdds(req.ip)) {
        return res.status(429).json({ error: "Too many products added. Try again later." });
    }

    try {
        const user = await currentUser(req).catch(function () { return null; });
        const result = await suggestProduct(req.body || {}, user ? user.email : "guest");
        res.status(201).json(result);
    } catch (error) {
        next(error);
    }
});

module.exports = router;
