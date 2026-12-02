const { GoogleGenAI } = require("@google/genai");

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    front_check: {
      type: "object",
      properties: {
        is_readable: { type: "boolean" },
        is_food_packaging: { type: "boolean" },
        reason: { type: "string" }
      },
      required: ["is_readable", "is_food_packaging"]
    },
    ingredients_check: {
      type: "object",
      properties: {
        is_readable: { type: "boolean" },
        is_food_packaging: { type: "boolean" },
        has_ingredients_section: { type: "boolean" },
        is_partial: { type: "boolean" },
        reason: { type: "string" }
      },
      required: ["is_readable", "is_food_packaging", "has_ingredients_section", "is_partial"]
    },
    nutrition_check: {
      type: "object",
      properties: {
        is_readable: { type: "boolean" },
        is_food_packaging: { type: "boolean" },
        has_nutrition_table: { type: "boolean" },
        is_partial: { type: "boolean" },
        reason: { type: "string" }
      },
      required: ["is_readable", "is_food_packaging", "has_nutrition_table", "is_partial"]
    },
    product_name: { type: "string" },
    brand: { type: "string" },
    category: { type: "string" },
    quantity: { type: "string" },
    ingredients_raw_text: { type: "string" },
    ingredients: { type: "array", items: { type: "string" } },
    allergens: { type: "array", items: { type: "string" } },
    additives: { type: "array", items: { type: "string" } },
    nutrition: {
      type: "object",
      properties: {
        serving_size: { type: "string" },
        basis: { type: "string" },
        raw_text: { type: "string" },
        energy_kcal: { type: "number", nullable: true },
        total_fat: { type: "number", nullable: true },
        saturated_fat: { type: "number", nullable: true },
        trans_fat: { type: "number", nullable: true },
        carbohydrates: { type: "number", nullable: true },
        total_sugars: { type: "number", nullable: true },
        added_sugars: { type: "number", nullable: true },
        dietary_fibre: { type: "number", nullable: true },
        protein: { type: "number", nullable: true },
        sodium_mg: { type: "number", nullable: true },
        salt_g: { type: "number", nullable: true }
      }
    },
    field_confidence: {
      type: "object",
      properties: {
        product_name: { type: "string" },
        brand: { type: "string" },
        quantity: { type: "string" },
        ingredients: { type: "string" },
        allergens: { type: "string" },
        energy_kcal: { type: "string" },
        total_fat: { type: "string" },
        saturated_fat: { type: "string" },
        trans_fat: { type: "string" },
        carbohydrates: { type: "string" },
        total_sugars: { type: "string" },
        added_sugars: { type: "string" },
        dietary_fibre: { type: "string" },
        protein: { type: "string" },
        sodium_mg: { type: "string" },
        salt_g: { type: "string" }
      }
    },
    warnings: { type: "array", items: { type: "string" } }
  },
  required: ["ingredients_check", "nutrition_check", "ingredients", "allergens", "nutrition", "warnings"]
};

function resolveGeminiModel(rawModel) {
  const value = String(rawModel || "").trim();
  if (!value) return "gemini-2.5-flash";
  // Map display-style names like "Gemini 2.5 Flash" to API model IDs.
  if (/^gemini\s+/i.test(value)) {
    return value.toLowerCase().replace(/\s+/g, "-");
  }
  return value;
}

function parseDataUrl(dataUrl, label) {
  if (!dataUrl) return null;
  if (typeof dataUrl !== "string") {
    const err = new Error(`${label} image payload must be a base64 data URL.`);
    err.status = 400;
    throw err;
  }
  const match = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    const err = new Error(`${label} image must be a valid JPEG, PNG, or WebP data URL.`);
    err.status = 400;
    throw err;
  }
  const mimeType = match[1].toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    const err = new Error(`${label} image format ${mimeType} is not supported.`);
    err.status = 400;
    throw err;
  }
  const base64 = match[2];
  const byteLength = Math.floor((base64.length * 3) / 4);
  if (byteLength > MAX_IMAGE_BYTES) {
    const err = new Error(`${label} image exceeds the 5 MB size limit.`);
    err.status = 413;
    throw err;
  }
  return { mimeType, data: base64 };
}

function cleanConfidence(raw, hasValue) {
  if (!hasValue) return "missing";
  const val = String(raw || "").trim().toLowerCase();
  if (val === "high" || val === "medium" || val === "low") return val;
  return "medium";
}

function sanitizeNutrient(val, max) {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0 || num > max) return null;
  return Math.round(num * 100) / 100;
}

function buildValidationFailure(code, title, message, actions, warnings = []) {
  return {
    ok: false,
    errorCode: code,
    title,
    message,
    actions,
    warnings
  };
}

/**
 * Validate and normalize raw OCR/vision extraction JSON into NutriSearch's
 * structured form-autofill schema with strict per-field confidence.
 */
function normalizeExtractedResult(raw, { hasFront = false, hasIngredients = false, hasNutrition = false } = {}) {
  if (!raw || typeof raw !== "object") {
    return buildValidationFailure(
      "EXTRACTION_FAILURE",
      "Unable to Read Image",
      "Something went wrong while processing your image. Please try again. If the issue continues, you can enter the product details manually.",
      ["Try Again", "Enter Manually"]
    );
  }

  const warnings = Array.isArray(raw.warnings)
    ? raw.warnings.map((w) => String(w || "").trim()).filter(Boolean)
    : [];

  const ingCheck = raw.ingredients_check || {};
  const nutrCheck = raw.nutrition_check || {};
  const frontCheck = raw.front_check || {};

  if (
    (hasIngredients && ingCheck.is_readable === false) ||
    (hasNutrition && nutrCheck.is_readable === false) ||
    (hasFront && frontCheck.is_readable === false && !hasIngredients && !hasNutrition)
  ) {
    return buildValidationFailure(
      "BLURRY_IMAGE",
      "Image is Too Blurry",
      "We couldn't clearly read the text in this image. Please hold your camera steady, improve the lighting, and scan again.",
      ["Retake Image", "Upload Another Image"],
      warnings
    );
  }

  if (
    (hasIngredients && ingCheck.is_food_packaging === false) ||
    (hasNutrition && nutrCheck.is_food_packaging === false) ||
    (hasFront && frontCheck.is_food_packaging === false && !hasIngredients && !hasNutrition)
  ) {
    return buildValidationFailure(
      "WRONG_IMAGE",
      "Incorrect Image Detected",
      "This image doesn't appear to contain the required product information. Please scan the ingredients list or nutritional label correctly.",
      ["Scan Again", "Choose Another Image"],
      warnings
    );
  }

  const ingredientsList = Array.isArray(raw.ingredients)
    ? raw.ingredients.map((item) => String(item || "").trim()).filter(Boolean)
    : [];
  const rawIngredientsText = String(raw.ingredients_raw_text || "").trim();
  const ingredientsText = rawIngredientsText || ingredientsList.join(", ");

  if (hasIngredients && (!ingCheck.has_ingredients_section || (!ingredientsText && !ingredientsList.length))) {
    return buildValidationFailure(
      "INGREDIENTS_NOT_DETECTED",
      "Ingredients Not Found",
      "We couldn't identify an ingredients list in this image. Please position the complete ingredients section inside the scanning frame and try again.",
      ["Retake Ingredients Image", "Continue Manually"],
      warnings
    );
  }

  const rawNutr = raw.nutrition || {};
  const basisRaw = String(rawNutr.basis || "").trim().toLowerCase();
  const basis = basisRaw.includes("100ml") || basisRaw.includes("100 ml")
    ? "per_100ml"
    : basisRaw.includes("serving") && !basisRaw.includes("100")
      ? "per_serving"
      : "per_100g";

  const nutrition = {
    serving_size: String(rawNutr.serving_size || "").trim(),
    basis,
    raw_text: String(rawNutr.raw_text || "").trim(),
    energy_kcal: sanitizeNutrient(rawNutr.energy_kcal, 900),
    total_fat: sanitizeNutrient(rawNutr.total_fat, 100),
    saturated_fat: sanitizeNutrient(rawNutr.saturated_fat, 100),
    trans_fat: sanitizeNutrient(rawNutr.trans_fat, 100),
    carbohydrates: sanitizeNutrient(rawNutr.carbohydrates, 100),
    total_sugars: sanitizeNutrient(rawNutr.total_sugars, 100),
    added_sugars: sanitizeNutrient(rawNutr.added_sugars, 100),
    dietary_fibre: sanitizeNutrient(rawNutr.dietary_fibre, 100),
    protein: sanitizeNutrient(rawNutr.protein, 100),
    sodium_mg: sanitizeNutrient(rawNutr.sodium_mg, 50000),
    salt_g: sanitizeNutrient(rawNutr.salt_g, 100)
  };

  const hasAnyNutrient = [
    nutrition.energy_kcal,
    nutrition.total_fat,
    nutrition.saturated_fat,
    nutrition.carbohydrates,
    nutrition.total_sugars,
    nutrition.dietary_fibre,
    nutrition.protein,
    nutrition.sodium_mg,
    nutrition.salt_g
  ].some((v) => v !== null);

  if (hasNutrition && (!nutrCheck.has_nutrition_table || !hasAnyNutrient)) {
    return buildValidationFailure(
      "NUTRITION_NOT_DETECTED",
      "Nutrition Information Not Found",
      "We couldn't identify a nutritional information table. Please scan the back of the package where the nutrition facts are printed.",
      ["Retake Nutrition Image", "Continue Manually"],
      warnings
    );
  }

  if (basis === "per_serving") {
    warnings.push("Nutrition values appear to be per serving rather than per 100 g/ml. Please verify before saving.");
  }
  if (ingCheck.is_partial) {
    warnings.push("The ingredients list may be partially captured. Verify that no ingredients were cut off.");
  }
  if (nutrCheck.is_partial) {
    warnings.push("Some nutritional table rows were unreadable or missing.");
  }

  const rawConf = raw.field_confidence || {};
  const productName = String(raw.product_name || "").trim();
  const brand = String(raw.brand || "").trim();
  const category = String(raw.category || "").trim();
  const quantity = String(raw.quantity || "").trim();
  const allergens = Array.isArray(raw.allergens)
    ? raw.allergens.map((a) => String(a || "").trim()).filter(Boolean)
    : [];
  const additives = Array.isArray(raw.additives)
    ? raw.additives.map((a) => String(a || "").trim()).filter(Boolean)
    : [];

  const fieldConfidence = {
    product_name: cleanConfidence(rawConf.product_name, Boolean(productName)),
    brand: cleanConfidence(rawConf.brand, Boolean(brand)),
    quantity: cleanConfidence(rawConf.quantity, Boolean(quantity)),
    ingredients: cleanConfidence(rawConf.ingredients, Boolean(ingredientsText)),
    allergens: cleanConfidence(rawConf.allergens, allergens.length > 0),
    energy_kcal: cleanConfidence(rawConf.energy_kcal, nutrition.energy_kcal !== null),
    total_fat: cleanConfidence(rawConf.total_fat, nutrition.total_fat !== null),
    saturated_fat: cleanConfidence(rawConf.saturated_fat, nutrition.saturated_fat !== null),
    trans_fat: cleanConfidence(rawConf.trans_fat, nutrition.trans_fat !== null),
    carbohydrates: cleanConfidence(rawConf.carbohydrates, nutrition.carbohydrates !== null),
    total_sugars: cleanConfidence(rawConf.total_sugars, nutrition.total_sugars !== null),
    added_sugars: cleanConfidence(rawConf.added_sugars, nutrition.added_sugars !== null),
    dietary_fibre: cleanConfidence(rawConf.dietary_fibre, nutrition.dietary_fibre !== null),
    protein: cleanConfidence(rawConf.protein, nutrition.protein !== null),
    sodium_mg: cleanConfidence(rawConf.sodium_mg, nutrition.sodium_mg !== null),
    salt_g: cleanConfidence(rawConf.salt_g, nutrition.salt_g !== null)
  };

  // Derive salt_g from sodium_mg only if salt_g is absent and mark as medium confidence for review
  if (nutrition.salt_g === null && nutrition.sodium_mg !== null) {
    nutrition.salt_g = Math.round(((nutrition.sodium_mg / 1000) * 2.5) * 100) / 100;
    fieldConfidence.salt_g = fieldConfidence.sodium_mg === "low" ? "low" : "medium";
    warnings.push("Salt was derived from Sodium (mg) using salt = sodium × 2.5; please verify.");
  }

  const isIncomplete = Boolean(ingCheck.is_partial || nutrCheck.is_partial || warnings.length > 0);

  return {
    ok: true,
    extraction_status: isIncomplete ? "incomplete" : "complete",
    product_name: productName,
    brand,
    category,
    quantity,
    ingredients_raw_text: ingredientsText,
    ingredients: ingredientsList,
    allergens,
    additives,
    nutrition,
    field_confidence: fieldConfidence,
    warnings
  };
}

async function extractProductLabels({ frontImage, ingredientsImage, nutritionImage, client } = {}) {
  const frontPart = parseDataUrl(frontPartInput(frontImage), "Front");
  const ingPart = parseDataUrl(frontPartInput(ingredientsImage), "Ingredients");
  const nutrPart = parseDataUrl(frontPartInput(nutritionImage), "Nutrition");

  if (!frontPart && !ingPart && !nutrPart) {
    const err = new Error("Provide at least one product image (ingredients, nutrition, or front label).");
    err.status = 400;
    throw err;
  }

  const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
  const model = resolveGeminiModel(process.env.GEMINI_VISION_MODEL || process.env.GEMINI_MODEL);
  if (!client && !apiKey) {
    const err = new Error("OCR extraction service is not configured (GEMINI_API_KEY missing).");
    err.status = 503;
    throw err;
  }

  const ai = client || new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 25000, retryOptions: { attempts: 1 } }
  });

  const parts = [
    {
      text: [
        "You are a strict food packaging OCR & structured data extractor for NutriSearch.",
        "Analyze the labeled images (FRONT, INGREDIENTS, NUTRITION) and return ONLY valid JSON matching the schema.",
        "Rules:",
        "1. Never invent, guess, or hallucinate ingredients or nutrition numbers. Leave missing numeric fields null.",
        "2. Distinguish 0 from missing. Preserve exact units; prefer per 100g / 100ml values in numeric fields and record basis ('per_100g', 'per_100ml', or 'per_serving').",
        "3. Never confuse sodium_mg with salt_g, saturated_fat with total_fat, or added_sugars with total_sugars.",
        "4. Validate each provided image independently:",
        "   - Set is_readable=false if blurry, glary, or unreadable.",
        "   - Set is_food_packaging=false if the photo is unrelated (not food packaging) or wrong type (e.g. only a barcode for ingredients/nutrition).",
        "   - Set has_ingredients_section=false if the INGREDIENTS image has no ingredients list.",
        "   - Set has_nutrition_table=false if the NUTRITION image has no nutrition facts table.",
        "   - Set is_partial=true if text is cut off or incomplete.",
        "5. For field_confidence, use 'high' (crystal clear), 'medium' (readable but slightly uncertain), 'low' (hard to read/ambiguous), or 'missing'."
      ].join("\n")
    }
  ];

  if (frontPart) {
    parts.push({ text: "IMAGE TYPE: FRONT" });
    parts.push({ inlineData: frontPart });
  }
  if (ingPart) {
    parts.push({ text: "IMAGE TYPE: INGREDIENTS" });
    parts.push({ inlineData: ingPart });
  }
  if (nutrPart) {
    parts.push({ text: "IMAGE TYPE: NUTRITION" });
    parts.push({ inlineData: nutrPart });
  }

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts }],
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: EXTRACTION_SCHEMA
    }
  });

  const rawText = typeof response?.text === "string"
    ? response.text
    : response?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!rawText) {
    return buildValidationFailure(
      "EXTRACTION_FAILURE",
      "Unable to Read Image",
      "Something went wrong while processing your image. Please try again. If the issue continues, you can enter the product details manually.",
      ["Try Again", "Enter Manually"]
    );
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return buildValidationFailure(
      "EXTRACTION_FAILURE",
      "Unable to Read Image",
      "Something went wrong while processing your image. Please try again. If the issue continues, you can enter the product details manually.",
      ["Try Again", "Enter Manually"]
    );
  }

  return normalizeExtractedResult(parsed, {
    hasFront: Boolean(frontPart),
    hasIngredients: Boolean(ingPart),
    hasNutrition: Boolean(nutrPart)
  });
}

function frontPartInput(value) {
  return value && typeof value === "string" && value.trim() ? value.trim() : null;
}

module.exports = {
  resolveGeminiModel,
  parseDataUrl,
  normalizeExtractedResult,
  extractProductLabels
};
