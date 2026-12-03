const test = require("node:test");
const assert = require("node:assert/strict");
const {
    RECOMMENDATION_CONFIG,
    buildCandidatePipeline,
    classifyThreshold,
    baseScore,
    pickWeightedWithoutReplacement,
    preferenceMatches,
    recommendFromCandidates,
    parseExclude,
    parseLimit
} = require("../../server/services/recommend");

function product(code, overrides = {}) {
    return {
        code,
        product_name: "Catalog snack " + code,
        brands: "Amul",
        quantity: "50 g",
        image_small_url: "https://images.example.test/" + code + ".jpg",
        ingredients_text: "Rice flour, oats, salt",
        allergens: "",
        allergens_tags: [],
        traces: "",
        traces_tags: [],
        labels_tags: ["en:vegan"],
        ingredients_analysis_tags: ["en:vegan"],
        nutriscore_grade: "a",
        "energy-kcal_100g": 200,
        sugars_100g: 4,
        salt_100g: 0.2,
        proteins_100g: 12,
        fat_100g: 2,
        fiber_100g: 7,
        ...overrides
    };
}

test("all focus thresholds classify values at and around their boundaries", function () {
    const cases = [
        ["Low sugar", [5, "strong"], [5.01, "weak"], [10, "weak"], [10.01, null]],
        ["Low sodium", [0.3, "strong"], [0.301, "weak"], [0.75, "weak"], [0.751, null]],
        ["High protein", [10, "strong"], [9.99, "weak"], [6, "weak"], [5.99, null]],
        ["Low fat", [3, "strong"], [3.01, "weak"], [8, "weak"], [8.01, null]],
        ["High fibre", [6, "strong"], [5.99, "weak"], [3, "weak"], [2.99, null]]
    ];
    for (const [label, ...values] of cases) {
        const rule = RECOMMENDATION_CONFIG.focus[label];
        for (const [value, expected] of values) assert.equal(classifyThreshold(value, rule), expected, `${label} at ${value}`);
    }
});

test("goal thresholds cover lose-weight, build-muscle, and maintain rules", function () {
    const lose = RECOMMENDATION_CONFIG.goals["Lose weight"];
    assert.equal(classifyThreshold(250, lose), "strong");
    assert.equal(classifyThreshold(250.01, lose), "weak");
    assert.equal(classifyThreshold(350, lose), "weak");
    assert.equal(classifyThreshold(350.01, lose), null);
    assert.deepEqual(RECOMMENDATION_CONFIG.goals["Build muscle"], { focus: "High protein" });
    for (const grade of ["a", "b"]) {
        assert.deepEqual(preferenceMatches(product("8900000000001", { nutriscore_grade: grade }), { goal: "Maintain" }), [
            { strength: "strong", reason: "Nutri-Score A–C" }
        ]);
    }
    assert.deepEqual(preferenceMatches(product("8900000000001", { nutriscore_grade: "c" }), { goal: "Maintain" }), [
        { strength: "weak", reason: "Nutri-Score A–C" }
    ]);
    for (const grade of ["d", "e"]) assert.deepEqual(preferenceMatches(product("8900000000001", { nutriscore_grade: grade }), { goal: "Maintain" }), []);
});

test("base score applies official and estimated Nutri-Score, image, and NOVA points", function () {
    assert.equal(baseScore(product("8900000000001", { nutriscore_grade: "a" })), 3);
    assert.equal(baseScore(product("8900000000002", { nutriscore_grade: "b" })), 2);
    assert.equal(baseScore(product("8900000000003", { nutriscore_grade: "c" })), 1);
    assert.equal(baseScore(product("8900000000004", { nutriscore_grade: "d" })), 0);
    assert.equal(baseScore(product("8900000000005", { nutriscore_grade: "e", image_small_url: null })), -1);
    assert.equal(baseScore(product("8900000000006", { nutriscore_grade: "a", nutriscore_methodology: "nutriscore-fsa-v1" })), 2);
    assert.equal(baseScore(product("8900000000007", { nutriscore_grade: "a", nova_group: 4 })), 2);
});

test("pipeline honors exclusions and samples only after candidate matching", function () {
    const pipeline = buildCandidatePipeline({ exclude: ["8900000000001"], popularOnly: true, profile: { allergies: ["Peanuts"] } });
    const sampleIndex = pipeline.findIndex((stage) => stage.$sample);
    assert.ok(sampleIndex > 0);
    assert.equal(pipeline[sampleIndex].$sample.size, 300);
    assert.ok(pipeline.slice(0, sampleIndex).some((stage) => JSON.stringify(stage).includes("8900000000001")));
    assert.ok(pipeline.slice(0, sampleIndex).some((stage) => JSON.stringify(stage).includes("_recommendationBrand")));
    assert.ok(pipeline.slice(0, sampleIndex).some((stage) => JSON.stringify(stage).includes("$nor")));
    assert.deepEqual(parseExclude("8900000000001,8900000000002"), ["8900000000001", "8900000000002"]);
    assert.equal(parseExclude("bad-code"), null);
    assert.equal(parseExclude(Array.from({ length: 30 }, (_, index) => String(8900000000000 + index)).join(",")).length, 24);
    assert.equal(parseLimit("20"), 12);
    assert.equal(parseLimit("0"), 1);
    assert.equal(parseLimit("many"), null);
});

test("hard allergy filters exclude conflicts while weak matches fill after strong matches", function () {
    const strong = product("8900000000001", { sugars_100g: 3, brands: "Amul" });
    const weak = product("8900000000002", { sugars_100g: 8, brands: "Britannia" });
    const conflicting = product("8900000000003", {
        brands: "Parle",
        ingredients_text: "Rice flour, peanuts, salt",
        allergens: "Peanuts",
        allergens_tags: ["en:peanuts"]
    });
    const response = recommendFromCandidates([strong, weak, conflicting], [], { focusOn: ["Low sugar"], allergies: ["Peanuts"] }, 2, () => 0.5);
    assert.equal(response.mode, "personalised");
    assert.equal(response.products.length, 2);
    assert.deepEqual(new Set(response.products.map((item) => item.code)), new Set([strong.code, weak.code]));
    assert.ok(response.products.some((item) => item.why.includes("Low sugar")));
    assert.doesNotMatch(JSON.stringify(response), /Peanuts|peanuts/);
});

test("weighted picks are without replacement and keep one product per first brand", function () {
    const response = recommendFromCandidates([
        product("8900000000001", { brands: "Amul,Other", sugars_100g: 3 }),
        product("8900000000002", { brands: "Amul,Another", sugars_100g: 3 }),
        product("8900000000003", { brands: "Britannia", sugars_100g: 3 }),
        product("8900000000004", { brands: "Parle", sugars_100g: 3 })
    ], [], { focusOn: ["Low sugar"] }, 6, () => 0.7);
    assert.equal(response.products.length, 3);
    assert.equal(new Set(response.products.map((item) => item.brand.toLowerCase())).size, 3);
});

test("Efraimidis-Spirakis weighted sampling favors higher scores with a seeded random source", function () {
    let seed = 123456789;
    const random = () => {
        seed = (1664525 * seed + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    const choices = [
        { code: "8900000000001", brand: "high", recommendationScore: 10 },
        { code: "8900000000002", brand: "low", recommendationScore: 1 }
    ];
    let highCount = 0;
    for (let iteration = 0; iteration < 2500; iteration++) {
        if (pickWeightedWithoutReplacement(choices, 1, random)[0].brand === "high") highCount++;
    }
    assert.ok(highCount > 1900, `higher-score choice selected ${highCount}/2500 times`);
});

test("selection returns the requested limit when enough eligible brands exist", function () {
    const docs = Array.from({ length: 8 }, (_, index) => product(String(8900000000000 + index), {
        brands: "Brand " + index,
        sugars_100g: 4
    }));
    const response = recommendFromCandidates(docs, [], { focusOn: ["Low sugar"] }, 6, () => 0.4);
    assert.equal(response.products.length, 6);
});
