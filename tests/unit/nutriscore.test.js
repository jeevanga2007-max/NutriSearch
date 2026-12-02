const test = require("node:test");
const assert = require("node:assert/strict");
const {
  validateNutrition,
  validateIngredients,
  validateImage,
  computeNutriScore,
  classifyProductAction
} = require("../../server/services/nutriscore");

test("validateNutrition distinguishes zero from missing and rejects impossible values", function () {
  const zeroProduct = {
    "energy-kcal_100g": 0,
    "saturated-fat_100g": 0,
    "sugars_100g": 0,
    "salt_100g": 0
  };
  const zeroRes = validateNutrition(zeroProduct);
  assert.equal(zeroRes.usable, true);
  assert.equal(zeroRes.gradable, true);

  const partial = { "energy-kcal_100g": 120 };
  const partialRes = validateNutrition(partial);
  assert.equal(partialRes.usable, true);
  assert.equal(partialRes.gradable, false);

  const negative = { "energy-kcal_100g": -10, "sugars_100g": 5 };
  assert.equal(validateNutrition(negative).usable, false);

  const impossible = { "sugars_100g": 150 };
  assert.equal(validateNutrition(impossible).usable, false);
});

test("validateIngredients rejects placeholders/errors and accepts short real ingredients", function () {
  assert.equal(validateIngredients(""), false);
  assert.equal(validateIngredients("N/A"), false);
  assert.equal(validateIngredients("API error: timeout"), false);
  assert.equal(validateIngredients("aaaaaa"), false);
  assert.equal(validateIngredients("Milk"), true);
  assert.equal(validateIngredients("Wheat flour, Sugar, Salt"), true);
});

test("validateImage rejects empty or placeholder URLs and accepts valid http/https URLs", function () {
  assert.equal(validateImage({}).hasImage, false);
  assert.equal(validateImage({ image_url: "https://example.com/placeholder.png" }).hasImage, false);
  assert.equal(validateImage({ image_url: "not-a-url" }).hasImage, false);
  assert.equal(validateImage({ image_small_url: "https://images.openfoodfacts.org/food.jpg" }).hasImage, true);
});

test("computeNutriScore accounts for solid vs liquid products and returns null when incomplete", function () {
  const water = {
    product_name: "Natural Mineral Water",
    quantity: "1 L",
    "energy-kcal_100g": 0,
    "saturated-fat_100g": 0,
    "sugars_100g": 0,
    "salt_100g": 0
  };
  assert.equal(computeNutriScore(water).grade, "a");
  assert.equal(computeNutriScore(water).isBeverage, true);

  const soda = {
    product_name: "Cola Soft Drink",
    quantity: "330 ml",
    "energy-kcal_100g": 42,
    "saturated-fat_100g": 0,
    "sugars_100g": 10.6,
    "salt_100g": 0.02
  };
  assert.equal(computeNutriScore(soda).grade, "e");

  const oats = {
    product_name: "Rolled Oats",
    quantity: "500 g",
    "energy-kcal_100g": 370,
    "saturated-fat_100g": 1.2,
    "sugars_100g": 1.0,
    "salt_100g": 0.01,
    "fiber_100g": 10.0,
    "proteins_100g": 13.0
  };
  assert.equal(computeNutriScore(oats).grade, "a");
  assert.equal(computeNutriScore(oats).isBeverage, false);

  assert.equal(computeNutriScore({ "energy-kcal_100g": 200 }), null);
});

test("classifyProductAction enforces Rules A-E and preserves existing A-E grades", function () {
  assert.equal(classifyProductAction({ code: "1", product_name: "Empty" }).action, "delete");
  assert.equal(
    classifyProductAction({ code: "2", product_name: "ImgOnly", image_url: "https://img.test/a.jpg" }).action,
    "delete"
  );
  assert.equal(
    classifyProductAction({ code: "3", product_name: "NoImg", ingredients_text: "Whole wheat" }).action,
    "keep_ungraded"
  );
  assert.equal(
    classifyProductAction({
      code: "4",
      product_name: "Graded",
      nutriscore_grade: "b",
      ingredients_text: "Oats"
    }).action,
    "preserve_graded"
  );
});
