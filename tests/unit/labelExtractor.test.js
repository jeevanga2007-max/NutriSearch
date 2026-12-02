const test = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveGeminiModel,
  parseDataUrl,
  normalizeExtractedResult,
  extractProductLabels
} = require("../../server/services/labelExtractor");

const SAMPLE_JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a";

test("resolveGeminiModel normalizes display names and defaults cleanly", function () {
  assert.equal(resolveGeminiModel("Gemini 2.5 Flash"), "gemini-2.5-flash");
  assert.equal(resolveGeminiModel("gemini-2.5-flash"), "gemini-2.5-flash");
  assert.equal(resolveGeminiModel(""), "gemini-2.5-flash");
});

test("parseDataUrl validates mime type and rejects malformed payloads", function () {
  const parsed = parseDataUrl(SAMPLE_JPEG, "Ingredients");
  assert.equal(parsed.mimeType, "image/jpeg");
  assert.ok(parsed.data.length > 0);

  assert.throws(() => parseDataUrl("not-a-data-url", "Front"), { status: 400 });
  assert.throws(() => parseDataUrl("data:image/gif;base64,R0lGODlh", "Front"), { status: 400 });
});

test("normalizeExtractedResult rejects blurry, wrong-type, missing-ingredients, and missing-nutrition images", function () {
  const blurry = normalizeExtractedResult(
    {
      ingredients_check: { is_readable: false, is_food_packaging: true, has_ingredients_section: false, is_partial: false },
      nutrition_check: { is_readable: true, is_food_packaging: true, has_nutrition_table: false, is_partial: false },
      ingredients: [],
      allergens: [],
      nutrition: {},
      warnings: []
    },
    { hasIngredients: true }
  );
  assert.equal(blurry.ok, false);
  assert.equal(blurry.errorCode, "BLURRY_IMAGE");
  assert.equal(blurry.title, "Image is Too Blurry");

  const wrong = normalizeExtractedResult(
    {
      ingredients_check: { is_readable: true, is_food_packaging: false, has_ingredients_section: false, is_partial: false },
      nutrition_check: { is_readable: true, is_food_packaging: true, has_nutrition_table: false, is_partial: false },
      ingredients: [],
      allergens: [],
      nutrition: {},
      warnings: []
    },
    { hasIngredients: true }
  );
  assert.equal(wrong.ok, false);
  assert.equal(wrong.errorCode, "WRONG_IMAGE");

  const noIng = normalizeExtractedResult(
    {
      ingredients_check: { is_readable: true, is_food_packaging: true, has_ingredients_section: false, is_partial: false },
      nutrition_check: { is_readable: true, is_food_packaging: true, has_nutrition_table: false, is_partial: false },
      ingredients: [],
      allergens: [],
      nutrition: {},
      warnings: []
    },
    { hasIngredients: true }
  );
  assert.equal(noIng.ok, false);
  assert.equal(noIng.errorCode, "INGREDIENTS_NOT_DETECTED");

  const noNutr = normalizeExtractedResult(
    {
      ingredients_check: { is_readable: true, is_food_packaging: true, has_ingredients_section: true, is_partial: false },
      nutrition_check: { is_readable: true, is_food_packaging: true, has_nutrition_table: false, is_partial: false },
      ingredients: ["Wheat flour"],
      allergens: [],
      nutrition: {},
      warnings: []
    },
    { hasIngredients: true, hasNutrition: true }
  );
  assert.equal(noNutr.ok, false);
  assert.equal(noNutr.errorCode, "NUTRITION_NOT_DETECTED");
});

test("normalizeExtractedResult preserves zero vs null, separates sodium/salt, and flags per-serving or partial scans", function () {
  const res = normalizeExtractedResult(
    {
      ingredients_check: { is_readable: true, is_food_packaging: true, has_ingredients_section: true, is_partial: true },
      nutrition_check: { is_readable: true, is_food_packaging: true, has_nutrition_table: true, is_partial: false },
      product_name: "Roasted Oats",
      brand: "NutriBrand",
      quantity: "500 g",
      ingredients_raw_text: "Rolled oats (100%)",
      ingredients: ["Rolled oats (100%)"],
      allergens: ["Oats"],
      additives: [],
      nutrition: {
        serving_size: "40 g",
        basis: "per_serving",
        energy_kcal: 150,
        total_fat: 3,
        saturated_fat: 0,
        trans_fat: null,
        carbohydrates: 27,
        total_sugars: 0,
        added_sugars: 0,
        dietary_fibre: 4,
        protein: 5,
        sodium_mg: 200,
        salt_g: null
      },
      field_confidence: {
        product_name: "high",
        ingredients: "high",
        energy_kcal: "high",
        saturated_fat: "high",
        sodium_mg: "high",
        protein: "low"
      },
      warnings: []
    },
    { hasIngredients: true, hasNutrition: true }
  );

  assert.equal(res.ok, true);
  assert.equal(res.extraction_status, "incomplete");
  assert.equal(res.nutrition.basis, "per_serving");
  assert.equal(res.nutrition.saturated_fat, 0);
  assert.equal(res.nutrition.trans_fat, null);
  assert.equal(res.nutrition.salt_g, 0.5);
  assert.equal(res.field_confidence.salt_g, "medium");
  assert.equal(res.field_confidence.protein, "low");
  assert.equal(res.field_confidence.trans_fat, "missing");
  assert.ok(res.warnings.some((w) => w.includes("per serving")));
  assert.ok(res.warnings.some((w) => w.includes("partially captured")));
});

test("extractProductLabels calls Gemini vision client and returns normalized extraction", async function () {
  const fakeClient = {
    models: {
      async generateContent() {
        return {
          text: JSON.stringify({
            ingredients_check: { is_readable: true, is_food_packaging: true, has_ingredients_section: true, is_partial: false },
            nutrition_check: { is_readable: true, is_food_packaging: true, has_nutrition_table: true, is_partial: false },
            product_name: "Plain Milk",
            brand: "DairyCo",
            quantity: "1 L",
            ingredients_raw_text: "Toned milk",
            ingredients: ["Toned milk"],
            allergens: ["Milk"],
            additives: [],
            nutrition: {
              serving_size: "200 ml",
              basis: "per_100ml",
              energy_kcal: 58,
              total_fat: 3,
              saturated_fat: 2,
              carbohydrates: 4.8,
              total_sugars: 4.8,
              protein: 3,
              salt_g: 0.1
            },
            field_confidence: {
              product_name: "high",
              ingredients: "high",
              energy_kcal: "high"
            },
            warnings: []
          })
        };
      }
    }
  };

  const out = await extractProductLabels({
    ingredientsImage: SAMPLE_JPEG,
    nutritionImage: SAMPLE_JPEG,
    client: fakeClient
  });
  assert.equal(out.ok, true);
  assert.equal(out.extraction_status, "complete");
  assert.equal(out.product_name, "Plain Milk");
  assert.equal(out.nutrition.basis, "per_100ml");
  assert.equal(out.nutrition.energy_kcal, 58);
});
