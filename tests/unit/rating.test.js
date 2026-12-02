const test = require("node:test");
const assert = require("node:assert/strict");
const { analyse } = require("../../server/services/rating");

test("analyse includes allergen, watched-additive, and NOVA warnings", function () {
    const result = analyse({
        nutriscore_grade: "d",
        allergens: "en:milk,en:gluten",
        additives_tags: ["en:e102", "en:e211", "en:e621", "en:e330", "en:e500"],
        nova_group: 4,
        "sugars_100g": 24
    });
    const labels = result.highlights.map((item) => item.text);
    assert.ok(labels.includes("Contains milk"));
    assert.ok(labels.includes("Contains gluten"));
    assert.ok(labels.includes("Additive: Tartrazine (colour)"));
    assert.ok(labels.includes("Additive: Sodium benzoate (preservative)"));
    assert.ok(labels.includes("5 additives"));
    assert.ok(labels.includes("Ultra-processed"));
    assert.match(result.summary, /Nutri-Score D/);
    assert.match(result.summary, /Allergens: milk and gluten\./);
});

test("analyse accepts tag arrays and identifies NOVA group 1", function () {
    const result = analyse({ allergens: ["en:soybeans"], additives_tags: [], nova_group: 1 });
    assert.ok(result.highlights.some((item) => item.text === "Contains soybeans"));
    assert.ok(result.highlights.some((item) => item.text === "Minimally processed"));
});

test("analyse uses neutral no-score wording when no official score exists", function () {
    const result = analyse({ nutriscore_grade: "not-applicable" });
    assert.match(result.summary, /^This product has no Nutri-Score yet\./);
    assert.doesNotMatch(result.summary, /estimated|calculated/i);
});

test("analyse does not flag fewer than five unmonitored additives", function () {
    const result = analyse({ additives_tags: ["en:e330", "en:e500", "en:e551", "en:e300"] });
    assert.equal(result.highlights.some((item) => /additives/.test(item.text)), false);
});
