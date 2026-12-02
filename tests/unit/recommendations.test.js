const test = require("node:test");
const assert = require("node:assert/strict");
const { buildRecommendations, hasRecommendationProfile } = require("../../server/services/recommendations");

const CATALOG = [
  {
    code: "10000001",
    product_name: "High Protein Oats",
    brands: "NutriOats",
    ingredients_text: "Rolled oats, whey protein isolate",
    ingredients_analysis_tags: ["en:vegetarian"],
    nutriscore_grade: "a",
    "energy-kcal_100g": 370,
    "proteins_100g": 22,
    "sugars_100g": 2,
    "fat_100g": 5,
    "saturated-fat_100g": 1,
    "fiber_100g": 9,
    "salt_100g": 0.1
  },
  {
    code: "10000002",
    product_name: "Peanut Butter Crunch",
    brands: "NutCo",
    ingredients_text: "Roasted peanuts, sugar, salt",
    allergens: "Peanuts",
    allergens_tags: ["en:peanuts"],
    ingredients_analysis_tags: ["en:vegan"],
    nutriscore_grade: "c",
    "energy-kcal_100g": 580,
    "proteins_100g": 25,
    "sugars_100g": 8,
    "fat_100g": 48,
    "saturated-fat_100g": 7,
    "salt_100g": 0.5
  },
  {
    code: "10000003",
    product_name: "Chicken Jerky",
    brands: "MeatPro",
    ingredients_text: "Chicken breast, salt, spices",
    ingredients_analysis_tags: ["en:non-vegetarian"],
    nutriscore_grade: "b",
    "energy-kcal_100g": 250,
    "proteins_100g": 40,
    "sugars_100g": 1,
    "salt_100g": 2.1
  },
  {
    code: "10000004",
    product_name: "Mystery Snack",
    brands: "UnknownCo",
    ingredients_text: "",
    nutriscore_grade: "a"
  },
  {
    code: "10000005",
    product_name: "Low Protein Sugary Bar",
    brands: "SweetCo",
    ingredients_text: "Sugar, palm oil, wheat flour",
    ingredients_analysis_tags: ["en:vegetarian"],
    nutriscore_grade: "e",
    "energy-kcal_100g": 480,
    "proteins_100g": 3,
    "sugars_100g": 35,
    "fat_100g": 22,
    "saturated-fat_100g": 11,
    "salt_100g": 0.4
  }
];

test("TEST 1 & 2: Vegetarian diet excludes non-veg and peanut allergy excludes peanuts", async function () {
  const res = await buildRecommendations(
    CATALOG,
    { diet: "Vegetarian", allergies: ["Peanuts"], focusOn: ["High protein"] },
    { useAi: false }
  );
  const codes = res.topMatches.map((x) => x.code);
  assert.ok(!codes.includes("10000003"), "non-veg should be excluded");
  assert.ok(!codes.includes("10000002"), "peanut product should be excluded");
  assert.ok(codes.includes("10000001"), "eligible vegetarian high-protein oats should be included");
});

test("TEST 3 & 6: Missing ingredient info is not marked allergy-safe and missing nutrition is not rewarded", async function () {
  const noAllergyRes = await buildRecommendations(CATALOG, { goal: "Eat healthier" }, { useAi: false });
  const mystery = noAllergyRes.topMatches.find((x) => x.code === "10000004");
  assert.ok(mystery);
  assert.equal(mystery.allergySafe, false);
  assert.ok(mystery.suitabilityScore < noAllergyRes.topMatches[0].suitabilityScore);

  const withAllergyRes = await buildRecommendations(CATALOG, { allergies: ["Milk"] }, { useAi: false });
  assert.ok(!withAllergyRes.topMatches.some((x) => x.code === "10000004"));
});

test("TEST 4: Higher-protein preference ranks higher-protein eligible products above low-protein ones", async function () {
  const res = await buildRecommendations(
    CATALOG,
    { diet: "Vegetarian", goal: "Build muscle", focusOn: ["High protein"] },
    { useAi: false }
  );
  assert.equal(res.topMatches[0].code, "10000001");
  assert.ok(res.topMatches[0].suitabilityScore > res.topMatches[res.topMatches.length - 1].suitabilityScore);
});

test("TEST 5 & 10: Changing diet or allergies dynamically recalculates eligible recommendations", async function () {
  const vegRes = await buildRecommendations(CATALOG, { diet: "Vegetarian", allergies: [] }, { useAi: false });
  assert.ok(vegRes.topMatches.some((x) => x.code === "10000002"));

  const peanutFreeRes = await buildRecommendations(CATALOG, { diet: "Vegetarian", allergies: ["Peanuts"] }, { useAi: false });
  assert.ok(!peanutFreeRes.topMatches.some((x) => x.code === "10000002"));

  const veganRes = await buildRecommendations(CATALOG, { diet: "Vegan", allergies: ["Peanuts"] }, { useAi: false });
  assert.ok(!veganRes.topMatches.some((x) => x.code === "10000001"), "whey protein should be excluded for Vegan");
  assert.ok(!veganRes.topMatches.some((x) => x.code === "10000002"), "peanuts should remain excluded");
});

test("TEST 7: No eligible products returns meaningful emptyReason instead of forcing recommendations", async function () {
  const res = await buildRecommendations(
    CATALOG,
    { allergies: ["Peanuts", "Wheat", "Oats", "Chicken"] },
    { useAi: false }
  );
  assert.equal(res.eligibleCount, 0);
  assert.equal(res.topMatches.length, 0);
  assert.ok(res.emptyReason.includes("No eligible products"));
});

test("TEST 8: Incomplete profile is detected cleanly", function () {
  assert.equal(hasRecommendationProfile({}), false);
  assert.equal(hasRecommendationProfile({ age: 25, sex: "Male" }), false);
  assert.equal(hasRecommendationProfile({ goal: "Build muscle" }), true);
});

test("TEST 9: Newly added validated product becomes eligible for recommendation", async function () {
  const withNew = [
    ...CATALOG,
    {
      code: "10000099",
      product_name: "Vegan Pea Protein Shake",
      brands: "PlantPro",
      ingredients_text: "Water, pea protein isolate",
      ingredients_analysis_tags: ["en:vegan"],
      nutriscore_grade: "a",
      "energy-kcal_100g": 80,
      "proteins_100g": 16,
      "sugars_100g": 0.5,
      "salt_100g": 0.2
    }
  ];
  const res = await buildRecommendations(withNew, { diet: "Vegan", allergies: ["Peanuts"], focusOn: ["High protein"] }, { useAi: false });
  assert.equal(res.topMatches[0].code, "10000099");
});
