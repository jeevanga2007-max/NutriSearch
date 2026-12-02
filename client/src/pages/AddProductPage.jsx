import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";
import SmartProductScannerModal from "@/components/SmartProductScannerModal";
import { postToServer } from "@/lib/api";

const INITIAL_FORM = {
  code: "",
  name: "",
  brand: "",
  size: "",
  servingSize: "",
  nutritionBasis: "per_100g",
  ingredients: "",
  allergens: "",
  categoryTags: "",
  energy: "",
  fat: "",
  saturatedFat: "",
  transFat: "",
  carbohydrates: "",
  sugars: "",
  addedSugars: "",
  fiber: "",
  proteins: "",
  salt: "",
  sodium: ""
};

const CONFIDENCE_LABELS = {
  high: { text: "Verified extraction", cls: "conf-high" },
  medium: { text: "Needs review", cls: "conf-medium" },
  low: { text: "Needs review", cls: "conf-low" },
  missing: { text: "Missing information", cls: "conf-missing" }
};

function ConfidenceBadge({ level, lowValue, onApplyLow }) {
  if (!level) return null;
  const meta = CONFIDENCE_LABELS[level] || CONFIDENCE_LABELS.medium;
  return (
    <span className="field-conf-wrap">
      <span className={`field-conf-badge ${meta.cls}`}>{meta.text}</span>
      {level === "low" && lowValue !== undefined && lowValue !== "" && lowValue !== null && (
        <button
          type="button"
          className="field-conf-apply"
          onClick={() => onApplyLow(String(lowValue))}
        >
          Apply uncertain value ({String(lowValue)})
        </button>
      )}
    </span>
  );
}

export default function AddProductPage() {
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({
    ...INITIAL_FORM,
    code: searchParams.get("code") || ""
  });
  const [dirtyFields, setDirtyFields] = useState(() => new Set());
  const [fieldConfidence, setFieldConfidence] = useState({});
  const [lowConfidenceSuggestions, setLowConfidenceSuggestions] = useState({});
  const [extractionSummary, setExtractionSummary] = useState(null);

  const [status, setStatus] = useState({ text: "", error: false, success: false });
  const [submitting, setSubmitting] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [smartScanner, setSmartScanner] = useState({ open: false, initialStep: 0 });

  const handleCloseScanner = useCallback(() => {
    setScannerOpen(false);
  }, []);

  const handleBarcodeDetected = useCallback((scannedCode) => {
    setScannerOpen(false);
    setForm((prev) => ({ ...prev, code: scannedCode }));
  }, []);

  const handleCloseSmartScanner = useCallback(() => {
    setSmartScanner((prev) => ({ ...prev, open: false }));
  }, []);

  useEffect(() => {
    document.title = "Add a product — NutriSearch";
  }, []);

  function updateField(key, val) {
    setForm((prev) => ({ ...prev, [key]: val }));
    setDirtyFields((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }

  function handleSmartExtracted(result) {
    setSmartScanner({ open: false, initialStep: 0 });

    const conf = result.field_confidence || {};
    const nutr = result.nutrition || {};
    const sodiumGrams =
      nutr.sodium_mg !== null && nutr.sodium_mg !== undefined
        ? String(Math.round((nutr.sodium_mg / 1000) * 1000) / 1000)
        : "";

    const candidates = [
      { formKey: "name", value: result.product_name, confKey: "product_name" },
      { formKey: "brand", value: result.brand, confKey: "brand" },
      { formKey: "categoryTags", value: result.category, confKey: "product_name" },
      { formKey: "size", value: result.quantity, confKey: "quantity" },
      { formKey: "servingSize", value: nutr.serving_size, confKey: "quantity" },
      { formKey: "ingredients", value: result.ingredients_raw_text, confKey: "ingredients" },
      { formKey: "allergens", value: (result.allergens || []).join(", "), confKey: "allergens" },
      { formKey: "energy", value: nutr.energy_kcal, confKey: "energy_kcal" },
      { formKey: "fat", value: nutr.total_fat, confKey: "total_fat" },
      { formKey: "saturatedFat", value: nutr.saturated_fat, confKey: "saturated_fat" },
      { formKey: "transFat", value: nutr.trans_fat, confKey: "trans_fat" },
      { formKey: "carbohydrates", value: nutr.carbohydrates, confKey: "carbohydrates" },
      { formKey: "sugars", value: nutr.total_sugars, confKey: "total_sugars" },
      { formKey: "addedSugars", value: nutr.added_sugars, confKey: "added_sugars" },
      { formKey: "fiber", value: nutr.dietary_fibre, confKey: "dietary_fibre" },
      { formKey: "proteins", value: nutr.protein, confKey: "protein" },
      { formKey: "salt", value: nutr.salt_g, confKey: "salt_g" },
      { formKey: "sodium", value: sodiumGrams, confKey: "sodium_mg" }
    ];

    const hasManualEdits = candidates.some(
      (c) => dirtyFields.has(c.formKey) && c.value !== null && c.value !== undefined && c.value !== ""
    );
    const overwriteManual = hasManualEdits
      ? window.confirm("Some fields were manually edited. Replace them with the newly extracted values?")
      : true;

    const nextForm = { ...form, nutritionBasis: nutr.basis || "per_100g" };
    const nextConf = {};
    const nextLow = {};
    const reviewFields = [];

    for (const c of candidates) {
      const level = conf[c.confKey] || (c.value !== null && c.value !== undefined && c.value !== "" ? "medium" : "missing");
      nextConf[c.formKey] = level;

      if (level === "missing" || c.value === null || c.value === undefined || c.value === "") {
        continue;
      }
      if (dirtyFields.has(c.formKey) && !overwriteManual) {
        continue;
      }
      if (level === "low") {
        nextLow[c.formKey] = c.value;
        reviewFields.push(c.formKey);
        continue;
      }
      if (level === "medium") {
        reviewFields.push(c.formKey);
      }
      nextForm[c.formKey] = String(c.value);
    }

    setForm(nextForm);
    setFieldConfidence(nextConf);
    setLowConfidenceSuggestions(nextLow);
    setExtractionSummary({
      status: result.extraction_status,
      productDetected: Boolean(result.product_name),
      ingredientsDetected: Boolean(result.ingredients_raw_text),
      nutritionDetected: Object.values(nutr).some((v) => typeof v === "number"),
      additives: result.additives || [],
      warnings: result.warnings || [],
      reviewCount: reviewFields.length
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const body = {};
    Object.entries(form).forEach(([k, v]) => {
      if (v !== "") body[k] = v;
    });
    setSubmitting(true);
    setStatus({ text: "Saving...", error: false, success: false });
    try {
      const data = await postToServer("/api/products", body);
      setStatus({ text: data.message || "Submitted for admin review!", error: false, success: true });
      setForm({ ...INITIAL_FORM });
      setDirtyFields(new Set());
      setFieldConfidence({});
      setLowConfidenceSuggestions({});
      setExtractionSummary(null);
    } catch (err) {
      setStatus({ text: err.message, error: true, success: false });
    } finally {
      setSubmitting(false);
    }
  }

  function inputBoxClass(fieldKey) {
    const level = fieldConfidence[fieldKey];
    if (level === "medium" || level === "low") return "input-box needs-review";
    return "input-box";
  }

  return (
    <main>
      <section className="auth-page" id="addProduct">
        <div className="page-container">
          <Link to="/" className="back-link">← Back to search</Link>

          <form className="account-card" id="addForm" onSubmit={handleSubmit}>
            <div>
              <h2>Add a product</h2>
              <p className="add-note">
                Can't find a product? Scan its packaging with your camera or enter details from the pack label. Nutrition values are per 100 g unless noted.
              </p>
            </div>

            <div className="smart-scan-banner">
              <button
                type="button"
                id="smartScanBtn"
                className="btn-scan-barcode full"
                style={{ marginTop: 0 }}
                onClick={() => setSmartScanner({ open: true, initialStep: 0 })}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
                <span>SCAN PRODUCT USING CAMERA</span>
              </button>
            </div>

            {extractionSummary && (
              <div className="smart-extraction-summary" role="status" aria-live="polite">
                <p className="smart-extraction-title">
                  Product information extracted successfully! Please review the details before saving.
                </p>
                <ul className="smart-extraction-checklist">
                  <li>{extractionSummary.productDetected ? "✓" : "○"} Product name detected</li>
                  <li>{extractionSummary.ingredientsDetected ? "✓" : "○"} Ingredients detected</li>
                  <li>{extractionSummary.nutritionDetected ? "✓" : "○"} Nutrition information detected</li>
                  <li>{extractionSummary.reviewCount} field(s) requiring manual verification</li>
                </ul>
                {extractionSummary.additives.length > 0 && (
                  <p className="smart-extraction-meta">
                    <strong>Additives / preservatives identified:</strong> {extractionSummary.additives.join(", ")}
                  </p>
                )}
                {extractionSummary.warnings.length > 0 && (
                  <ul className="smart-extraction-warnings">
                    {extractionSummary.warnings.map((w, i) => (
                      <li key={i}>⚠ {w}</li>
                    ))}
                  </ul>
                )}
                <div className="scanner-lookup-actions" style={{ justifyContent: "flex-start" }}>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => setSmartScanner({ open: true, initialStep: 1 })}
                  >
                    Retake Ingredients Photo
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => setSmartScanner({ open: true, initialStep: 2 })}
                  >
                    Retake Nutrition Photo
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => setSmartScanner({ open: true, initialStep: 0 })}
                  >
                    Scan Again
                  </button>
                </div>
              </div>
            )}

            <div className="two-col">
              <div className="form-field">
                <label htmlFor="code">Barcode (8–14 digits)</label>
                <div className="input-box">
                  <input id="code" name="code" required inputMode="numeric" pattern="\d{8,14}" placeholder="e.g. 8901058000000" value={form.code} onChange={(e) => updateField("code", e.target.value)} />
                  <button
                    type="button"
                    className="input-scan-btn"
                    aria-label="Scan barcode with camera"
                    onClick={() => setScannerOpen(true)}
                  >
                    Scan
                  </button>
                </div>
              </div>
              <div className="form-field">
                <label htmlFor="name">Product name</label>
                <div className={inputBoxClass("name")}>
                  <input id="name" name="name" required maxLength={100} placeholder="e.g. Masala Noodles" value={form.name} onChange={(e) => updateField("name", e.target.value)} />
                </div>
                <ConfidenceBadge
                  level={fieldConfidence.name}
                  lowValue={lowConfidenceSuggestions.name}
                  onApplyLow={(v) => updateField("name", v)}
                />
              </div>
            </div>

            <div className="two-col">
              <div className="form-field">
                <label htmlFor="brand">Brand</label>
                <div className={inputBoxClass("brand")}>
                  <input id="brand" name="brand" maxLength={60} value={form.brand} onChange={(e) => updateField("brand", e.target.value)} />
                </div>
                <ConfidenceBadge
                  level={fieldConfidence.brand}
                  lowValue={lowConfidenceSuggestions.brand}
                  onApplyLow={(v) => updateField("brand", v)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="size">Pack size</label>
                <div className={inputBoxClass("size")}>
                  <input id="size" name="size" maxLength={30} placeholder="e.g. 70 g" value={form.size} onChange={(e) => updateField("size", e.target.value)} />
                </div>
                <ConfidenceBadge
                  level={fieldConfidence.size}
                  lowValue={lowConfidenceSuggestions.size}
                  onApplyLow={(v) => updateField("size", v)}
                />
              </div>
            </div>

            <div className="two-col">
              <div className="form-field">
                <label htmlFor="servingSize">Serving size (optional)</label>
                <div className={inputBoxClass("servingSize")}>
                  <input id="servingSize" name="servingSize" maxLength={40} placeholder="e.g. 30 g" value={form.servingSize} onChange={(e) => updateField("servingSize", e.target.value)} />
                </div>
              </div>
              <div className="form-field">
                <label htmlFor="nutritionBasis">Nutrition basis</label>
                <div className="input-box">
                  <select id="nutritionBasis" name="nutritionBasis" value={form.nutritionBasis} onChange={(e) => updateField("nutritionBasis", e.target.value)}>
                    <option value="per_100g">Per 100 g</option>
                    <option value="per_100ml">Per 100 ml</option>
                    <option value="per_serving">Per serving</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="ingredients">Ingredients</label>
              <div className={inputBoxClass("ingredients")}>
                <textarea id="ingredients" name="ingredients" rows={3} maxLength={1500} placeholder="Copy them from the label, separated by commas" value={form.ingredients} onChange={(e) => updateField("ingredients", e.target.value)} />
              </div>
              <ConfidenceBadge
                level={fieldConfidence.ingredients}
                lowValue={lowConfidenceSuggestions.ingredients}
                onApplyLow={(v) => updateField("ingredients", v)}
              />
            </div>

            <div className="two-col">
              <div className="form-field">
                <label htmlFor="allergens">Allergens (optional)</label>
                <div className={inputBoxClass("allergens")}>
                  <input id="allergens" name="allergens" maxLength={300} placeholder="e.g. Wheat, Milk, Soy" value={form.allergens} onChange={(e) => updateField("allergens", e.target.value)} />
                </div>
                <ConfidenceBadge
                  level={fieldConfidence.allergens}
                  lowValue={lowConfidenceSuggestions.allergens}
                  onApplyLow={(v) => updateField("allergens", v)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="categoryTags">Category tags (optional)</label>
                <div className="input-box">
                  <input id="categoryTags" name="categoryTags" maxLength={300} placeholder="e.g. dairy, milk, beverages" value={form.categoryTags} onChange={(e) => updateField("categoryTags", e.target.value)} />
                </div>
                <small>Separate categories with commas. An admin will review them before publishing.</small>
              </div>
            </div>

            <div className="section-label">
              Nutrition ({form.nutritionBasis === "per_100ml" ? "per 100 ml" : form.nutritionBasis === "per_serving" ? "per serving" : "per 100 g"}) (optional)
            </div>

            <div className="two-col">
              {[
                { id: "energy", label: "Energy", unit: "kcal", max: 900 },
                { id: "fat", label: "Total Fat", unit: "g", max: 100 },
                { id: "saturatedFat", label: "Saturated fat", unit: "g", max: 100 },
                { id: "transFat", label: "Trans fat", unit: "g", max: 100 },
                { id: "carbohydrates", label: "Carbohydrates", unit: "g", max: 100 },
                { id: "sugars", label: "Sugars", unit: "g", max: 100 },
                { id: "addedSugars", label: "Added sugars", unit: "g", max: 100 },
                { id: "fiber", label: "Fibre", unit: "g", max: 100 },
                { id: "proteins", label: "Protein", unit: "g", max: 100 },
                { id: "salt", label: "Salt", unit: "g", max: 100 },
                { id: "sodium", label: "Sodium", unit: "g", max: 100 }
              ].map((f) => (
                <div className="form-field" key={f.id}>
                  <label htmlFor={f.id}>{f.label}</label>
                  <div className={inputBoxClass(f.id)}>
                    <input
                      id={f.id}
                      name={f.id}
                      type="number"
                      step="any"
                      min="0"
                      max={f.max}
                      value={form[f.id]}
                      onChange={(e) => updateField(f.id, e.target.value)}
                    />
                    <span className="unit">{f.unit}</span>
                  </div>
                  <ConfidenceBadge
                    level={fieldConfidence[f.id]}
                    lowValue={lowConfidenceSuggestions[f.id]}
                    onApplyLow={(v) => updateField(f.id, v)}
                  />
                </div>
              ))}
            </div>

            {status.text && (
              <motion.p
                id="status"
                className={`status-message${status.error ? " error" : ""}`}
                role="status"
                aria-live="polite"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
              >
                {status.success ? "✓ " : ""}
                {status.text}
              </motion.p>
            )}

            <button type="submit" className="btn-primary full" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit product"}
            </button>
          </form>
        </div>
      </section>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={handleCloseScanner}
        onDetected={handleBarcodeDetected}
        title="Scan barcode to add product"
      />

      <SmartProductScannerModal
        open={smartScanner.open}
        initialStep={smartScanner.initialStep}
        onClose={handleCloseSmartScanner}
        onExtracted={handleSmartExtracted}
      />
    </main>
  );
}
