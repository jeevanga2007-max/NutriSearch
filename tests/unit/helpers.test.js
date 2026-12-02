const test = require("node:test");
const assert = require("node:assert/strict");
const { cleanScore, splitIngredients, buildNutrition, buildHighlights } = require("../../server/services/helpers");

test("cleanScore accepts only Nutri-Score A through E, case-insensitively", function () {
    for (const grade of ["A", "b", "C", "d", "E"]) {
        assert.equal(cleanScore(grade), grade.toLowerCase());
    }
    for (const grade of [undefined, null, "", "f", "not-applicable", 1]) {
        assert.equal(cleanScore(grade), null);
    }
});

test("splitIngredients preserves commas inside brackets and splits semicolons", function () {
    assert.deepEqual(splitIngredients(" Wheat flour (59%, whole), Palm_oil; Salt [iodized, fine] "), [
        "Wheat flour (59%, whole)", "Palmoil", "Salt [iodized, fine]"
    ]);
});

test("splitIngredients trims empty entries and caps output at 30", function () {
    assert.deepEqual(splitIngredients("one,, two; ;three"), ["one", "two", "three"]);
    const many = Array.from({ length: 35 }, (_, index) => "item" + index).join(",");
    assert.equal(splitIngredients(many).length, 30);
});

test("buildNutrition rounds to one decimal and omits missing or non-number values", function () {
    assert.deepEqual(buildNutrition({
        "energy-kcal_100g": 427.26,
        "fat_100g": 16.54,
        "sugars_100g": null,
        "salt_100g": "2.8"
    }), [
        { label: "Energy", value: 427.3, unit: "kcal" },
        { label: "Fat", value: 16.5, unit: "g" }
    ]);
    assert.deepEqual(buildNutrition({}), []);
});

test("buildHighlights applies exact low and high boundaries", function () {
    assert.deepEqual(buildHighlights({
        "fat_100g": 3,
        "saturated-fat_100g": 5,
        "sugars_100g": 22.5,
        "salt_100g": 0.3
    }), [
        { text: "Low fat", type: "good" },
        { text: "Low salt", type: "good" }
    ]);
    assert.deepEqual(buildHighlights({
        "fat_100g": 17.51,
        "saturated-fat_100g": 5.01,
        "sugars_100g": 22.51,
        "salt_100g": 1.51
    }), [
        { text: "High fat", type: "warn" },
        { text: "High saturated fat", type: "warn" },
        { text: "High sugar", type: "warn" },
        { text: "High salt", type: "warn" }
    ]);
    assert.deepEqual(buildHighlights({}), []);
});
