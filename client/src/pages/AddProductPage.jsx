import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";
import { postToServer } from "@/lib/api";

export default function AddProductPage() {
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({
    code: searchParams.get("code") || "",
    name: "",
    brand: "",
    size: "",
    ingredients: "",
    categoryTags: "",
    energy: "",
    fat: "",
    saturatedFat: "",
    carbohydrates: "",
    sugars: "",
    fiber: "",
    proteins: "",
    salt: ""
  });
  const [status, setStatus] = useState({ text: "", error: false, success: false });
  const [submitting, setSubmitting] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const handleCloseScanner = useCallback(() => {
    setScannerOpen(false);
  }, []);

  const handleBarcodeDetected = useCallback((scannedCode) => {
    setScannerOpen(false);
    setForm((prev) => ({ ...prev, code: scannedCode }));
  }, []);

  useEffect(() => {
    document.title = "Add a product — NutriSearch";
  }, []);

  function updateField(key, val) {
    setForm((prev) => ({ ...prev, [key]: val }));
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
      setForm({
        code: "", name: "", brand: "", size: "", ingredients: "", categoryTags: "",
        energy: "", fat: "", saturatedFat: "", carbohydrates: "",
        sugars: "", fiber: "", proteins: "", salt: ""
      });
    } catch (err) {
      setStatus({ text: err.message, error: true, success: false });
    } finally {
      setSubmitting(false);
    }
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
                Can't find a product? Add it from its pack label. Only the barcode and name are required. Nutrition values are per 100 g.
              </p>
            </div>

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
                <div className="input-box">
                  <input id="name" name="name" required maxLength={100} placeholder="e.g. Masala Noodles" value={form.name} onChange={(e) => updateField("name", e.target.value)} />
                </div>
              </div>
            </div>

            <div className="two-col">
              <div className="form-field">
                <label htmlFor="brand">Brand</label>
                <div className="input-box">
                  <input id="brand" name="brand" maxLength={60} value={form.brand} onChange={(e) => updateField("brand", e.target.value)} />
                </div>
              </div>
              <div className="form-field">
                <label htmlFor="size">Pack size</label>
                <div className="input-box">
                  <input id="size" name="size" maxLength={30} placeholder="e.g. 70 g" value={form.size} onChange={(e) => updateField("size", e.target.value)} />
                </div>
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="ingredients">Ingredients</label>
              <div className="input-box">
                <textarea id="ingredients" name="ingredients" rows={3} maxLength={1500} placeholder="Copy them from the label, separated by commas" value={form.ingredients} onChange={(e) => updateField("ingredients", e.target.value)} />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="categoryTags">Category tags (optional)</label>
              <div className="input-box">
                <input id="categoryTags" name="categoryTags" maxLength={300} placeholder="e.g. dairy, milk, beverages" value={form.categoryTags} onChange={(e) => updateField("categoryTags", e.target.value)} />
              </div>
              <small>Separate categories with commas. An admin will review them before publishing.</small>
            </div>

            <div className="section-label">Nutrition per 100 g (optional)</div>

            <div className="two-col">
              {[
                { id: "energy", label: "Energy", unit: "kcal", max: 900 },
                { id: "fat", label: "Fat", unit: "g", max: 100 },
                { id: "saturatedFat", label: "Saturated fat", unit: "g", max: 100 },
                { id: "carbohydrates", label: "Carbohydrates", unit: "g", max: 100 },
                { id: "sugars", label: "Sugars", unit: "g", max: 100 },
                { id: "fiber", label: "Fibre", unit: "g", max: 100 },
                { id: "proteins", label: "Protein", unit: "g", max: 100 },
                { id: "salt", label: "Salt", unit: "g", max: 100 }
              ].map((f) => (
                <div className="form-field" key={f.id}>
                  <label htmlFor={f.id}>{f.label}</label>
                  <div className="input-box">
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
    </main>
  );
}
