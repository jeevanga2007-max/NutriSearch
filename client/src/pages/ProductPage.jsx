import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";
import { getFromServer, getNutritionLevel, isSafeImage, postToServer, preloadImage, toDetailImageCandidate } from "@/lib/api";
import { isValidBarcode } from "@/lib/barcode";
import { useAuth } from "@/context/AuthContext";
import { AnimatedNumber, NutriBadge, useReducedMotionPref } from "@/components/MotionPrimitives";

function ProductImageBox({ fullUrl, previewUrl, alt }) {
  const [fullLoaded, setFullLoaded] = useState(false);
  const [fullFailed, setFullFailed] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    setFullLoaded(false);
    setFullFailed(false);
  }, [fullUrl]);

  useEffect(() => {
    setPreviewFailed(false);
  }, [previewUrl]);

  const hasFull = isSafeImage(fullUrl) && !fullFailed;
  const hasPreview = isSafeImage(previewUrl) && !previewFailed;

  if (!hasFull && !hasPreview) {
    return <span id="detailFallback" aria-hidden="true">📦</span>;
  }

  return (
    <>
      {!fullLoaded && (!hasPreview || (hasFull && previewUrl === fullUrl)) && (
        <div className="product-image-skeleton" aria-hidden="true" />
      )}
      {hasPreview && (!hasFull || (!fullLoaded && previewUrl !== fullUrl)) && (
        <img
          src={previewUrl}
          alt={hasFull ? "" : alt}
          width={240}
          height={210}
          decoding="async"
          className="product-image-preview"
          onError={() => setPreviewFailed(true)}
        />
      )}
      {hasFull && (
        <img
          id="detailImage"
          src={fullUrl}
          alt={alt}
          width={240}
          height={210}
          fetchPriority="high"
          decoding="async"
          className={fullLoaded ? "is-loaded" : "is-loading"}
          onLoad={() => setFullLoaded(true)}
          onError={() => setFullFailed(true)}
        />
      )}
    </>
  );
}

export default function ProductPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const code = searchParams.get("code") || "";
  const query = searchParams.get("q") || "";
  const backTo = query ? `/results.html?q=${encodeURIComponent(query)}` : "/index.html";
  const preview = location.state?.previewProduct?.code === code ? location.state.previewProduct : null;
  const previewImageUrl = isSafeImage(preview?.image) ? preview.image : "";
  const speculativeDetailUrl = toDetailImageCandidate(previewImageUrl);

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState("Loading product...");
  const [statusError, setStatusError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [savingProduct, setSavingProduct] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [assessmentState, setAssessmentState] = useState({ status: "loading", data: null, error: null });
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanLookup, setScanLookup] = useState(null);
  const scanRequestRef = useRef(0);
  const { user, savedProducts, saveProduct, removeSavedProduct } = useAuth();
  const reduced = useReducedMotionPref();
  const saved = Boolean(product && savedProducts.some((p) => p.code === product.code));

  const handleCloseScanner = useCallback(() => {
    scanRequestRef.current += 1;
    setScannerOpen(false);
    setScanLookup(null);
  }, []);

  const handleBarcodeDetected = useCallback(
    async (scannedCode) => {
      const requestId = scanRequestRef.current + 1;
      scanRequestRef.current = requestId;

      if (product && product.code === scannedCode) {
        setScanLookup({ status: "found", code: scannedCode, product, error: "" });
        return;
      }

      setScanLookup({ status: "loading", code: scannedCode, product: null, error: "" });
      try {
        const found = await getFromServer("/api/products/" + encodeURIComponent(scannedCode));
        if (scanRequestRef.current !== requestId) return;
        setScanLookup({ status: "found", code: scannedCode, product: found, error: "" });
      } catch (err) {
        if (scanRequestRef.current !== requestId) return;
        if (err.status === 404 || err.status === 400) {
          setScanLookup({
            status: "not_found",
            code: scannedCode,
            product: null,
            error: "No matching product was found in NutriSearch."
          });
        } else {
          setScanLookup({
            status: "error",
            code: scannedCode,
            product: null,
            error: err.message || "Unable to look up that barcode. Please try again."
          });
        }
      }
    },
    [product]
  );

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setProduct(null);
      setSaveError("");
      setAssessmentState({ status: "loading", data: null, error: null });

      if (!code) {
        setLoading(false);
        setStatusError(true);
        setStatusMsg("Product not found. Try searching for another product.");
        return;
      }

      if (speculativeDetailUrl) preloadImage(speculativeDetailUrl);
      if (preview?.name) document.title = `${preview.name} — NutriSearch`;

      setLoading(true);
      setStatusError(false);
      setStatusMsg("Loading product...");
      try {
        const data = await getFromServer("/api/products/" + encodeURIComponent(code));
        if (cancelled) return;
        document.title = `${data.name} — NutriSearch`;
        if (isSafeImage(data.image)) preloadImage(data.image);
        setProduct(data);
        setLoading(false);
        setStatusMsg("");

        try {
          const assess = await postToServer("/api/products/" + encodeURIComponent(code) + "/assessment", {});
          if (!cancelled) setAssessmentState({ status: "ready", data: assess, error: null });
        } catch (err) {
          if (!cancelled) setAssessmentState({ status: "error", data: null, error: err });
        }
      } catch (err) {
        if (cancelled) return;
        setProduct(null);
        setLoading(false);
        setStatusError(true);
        if (err.status === 404 || err.status === 400) {
          setStatusMsg("Product not found. Try searching for another product.");
        } else {
          setStatusMsg("Unable to load product information. Please try again.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [code, retryKey]);

  const assessment = assessmentState.data?.assessment;
  const isCaution = assessment && (assessment.status === "caution" || assessment.allergyStatus === "possible_conflict");
  const isIncomplete =
    assessment &&
    (assessment.status === "insufficient_data" ||
      assessment.allergyStatus === "incomplete" ||
      assessment.allergyStatus === "no_possible_match");

  return (
    <main>
      <section className="product-page" id="product">
        <div className="page-container">
          <Link to={backTo} className="back-link" id="backLink">
            {query ? "← Back to results" : "← Back to home"}
          </Link>

          {loading && !preview && (
            <div className="product-layout" aria-label="Loading product details">
              <div className="product-side">
                <div className="skeleton-card" style={{ height: 240 }} />
              </div>
              <div className="product-main">
                <div className="skeleton-line" style={{ width: "30%", height: 14, marginBottom: 10 }} />
                <div className="skeleton-line" style={{ width: "65%", height: 24, marginBottom: 16 }} />
                <div className="skeleton-line" style={{ width: "90%", height: 80, marginBottom: 16 }} />
                <div className="skeleton-line" style={{ width: "85%", height: 120 }} />
              </div>
            </div>
          )}

          {loading && preview && !statusError && (
            <div className="product-layout" id="productLayout">
              <div className="product-side">
                <div className="product-image">
                  <ProductImageBox
                    fullUrl={speculativeDetailUrl}
                    previewUrl={previewImageUrl}
                    alt={preview.name || ""}
                  />
                </div>
              </div>
              <div className="product-main">
                <span className="product-brand" id="detailBrand">{preview.brand}</span>
                <h1 id="detailName">{preview.name}</h1>
                <div className="score-row">
                  <NutriBadge id="detailBadge" score={preview.score} estimated={Boolean(preview.estimated)} large />
                  <strong id="detailScore">
                    {preview.score ? `Nutri-Score ${preview.score.toUpperCase()}` : "Nutri-Score not available"}
                  </strong>
                  <span id="detailSize">{preview.size || ""}</span>
                </div>
                <div className="skeleton-line" style={{ width: "90%", height: 76, marginBottom: 16 }} />
                <div className="skeleton-line" style={{ width: "85%", height: 110 }} />
              </div>
            </div>
          )}

          {statusError && (
            <div style={{ textAlign: "center", padding: "12px 0 28px" }}>
              <p className="status-message error" id="status" role="status" aria-live="polite">
                {statusMsg}
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 12 }}>
                {isValidBarcode(code) && (
                  <Link
                    to={`/add-product.html?code=${encodeURIComponent(code.trim())}`}
                    className="btn-primary"
                  >
                    Add this product
                  </Link>
                )}
                {code && (
                  <button type="button" className="btn-outline" onClick={() => setRetryKey((k) => k + 1)}>
                    Try again
                  </button>
                )}
                <Link to="/results.html" className="btn-outline">
                  Back to Search
                </Link>
                <Link to="/" className="btn-outline">
                  Return Home
                </Link>
              </div>
            </div>
          )}

          {!loading && !statusError && product && (
            <div className="product-layout" id="productLayout">
              <>
                <div className="product-side">
                  <motion.div
                    className="product-image"
                    initial={reduced ? false : { opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <ProductImageBox
                      fullUrl={product.image}
                      previewUrl={previewImageUrl}
                      alt={product.name || ""}
                    />
                  </motion.div>

                  <motion.button
                    type="button"
                    className={`btn-primary full${saved ? " saved" : ""}`}
                    id="saveBtn"
                    disabled={savingProduct}
                    onClick={async () => {
                      if (!user) {
                        setSaveError("Please log in to save products.");
                        return;
                      }
                      setSaveError("");
                      setSavingProduct(true);
                      try {
                        if (saved) {
                          await removeSavedProduct(product.code);
                        } else {
                          await saveProduct(product.code);
                        }
                      } catch (err) {
                        setSaveError(err.message || "Could not update saved product.");
                      } finally {
                        setSavingProduct(false);
                      }
                    }}
                    whileTap={reduced ? undefined : { scale: 0.95 }}
                    animate={saved && !reduced ? { scale: [1, 1.05, 1] } : undefined}
                  >
                    {savingProduct ? "Saving..." : saved ? "Saved ✓" : "Save Product"}
                  </motion.button>

                  <motion.button
                    type="button"
                    className="btn-scan-barcode full"
                    id="scanBarcodeBtn"
                    onClick={() => {
                      setScanLookup(null);
                      setScannerOpen(true);
                    }}
                    whileHover={reduced ? undefined : { y: -1 }}
                    whileTap={reduced ? undefined : { scale: 0.97 }}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                      <line x1="7" y1="8" x2="7" y2="16" />
                      <line x1="11" y1="8" x2="11" y2="16" />
                      <line x1="15" y1="8" x2="15" y2="16" />
                      <line x1="18" y1="8" x2="18" y2="16" />
                    </svg>
                    <span>Scan Barcode</span>
                  </motion.button>

                  {saveError && (
                    <p className="auth-message" role="alert" style={{ marginTop: 6 }}>
                      {saveError}{" "}
                      {!user && <Link to="/login.html" className="link-green">Log in</Link>}
                    </p>
                  )}
                </div>

                <div className="product-main">
                  <span className="product-brand" id="detailBrand">{product.brand}</span>
                  <h1 id="detailName">{product.name}</h1>

                  <div className="score-row">
                    <motion.div
                      className="nutri-badge-wrap"
                      initial={reduced ? false : { scale: 0.6, rotateY: 90, opacity: 0 }}
                      animate={{ scale: 1, rotateY: 0, opacity: 1 }}
                      transition={{ duration: 0.45, ease: [0.34, 1.56, 0.64, 1] }}
                    >
                      <NutriBadge
                        id="detailBadge"
                        score={product.score}
                        estimated={Boolean(product.estimated)}
                        large
                      />
                    </motion.div>
                    <strong id="detailScore">
                      {product.score ? `Nutri-Score ${product.score.toUpperCase()}` : "Nutri-Score not available"}
                    </strong>
                    <span id="detailSize">
                      {[product.size, product.countries].filter(Boolean).join(" · ")}
                    </span>
                  </div>

                  <div className="ai-box">
                    <div className="ai-head">✨ Quick highlights</div>
                    <div className="tag-list" id="detailHighlights">
                      {(product.highlights || []).map((item, idx) => (
                        <motion.span
                          key={item.text + idx}
                          className={`tag ${item.type === "warn" ? "tag-warn" : "tag-good"}`}
                          initial={reduced ? false : { opacity: 0, scale: 0.85 }}
                          animate={
                            reduced
                              ? { opacity: 1 }
                              : item.type === "warn"
                              ? { opacity: 1, scale: 1, x: [0, -3, 3, -2, 0] }
                              : { opacity: 1, scale: [0.88, 1.06, 1] }
                          }
                          transition={{ duration: 0.35, delay: reduced ? 0 : idx * 0.06 }}
                        >
                          {item.text}
                        </motion.span>
                      ))}
                    </div>
                    <motion.p
                      id="detailSummary"
                      initial={reduced ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.45, delay: 0.15 }}
                    >
                      {product.summary || ""}
                    </motion.p>
                    <p className="ai-note">
                      Based on simple rules, as general guidance only. Not medical advice.
                    </p>
                  </div>

                  <section
                    className="personalized-assessment detail-card"
                    id="personalizedAssessment"
                    aria-labelledby="assessmentHeading"
                    aria-live="polite"
                    data-assessment-status={assessment?.status}
                  >
                    <h2 id="assessmentHeading">Your Personalized Food Assessment</h2>
                    {assessmentState.status === "loading" && (
                      <p id="assessmentStatus" className="assessment-status" role="status">
                        Analyzing this product against your saved preferences...
                      </p>
                    )}

                    {assessmentState.status === "error" && (
                      <div id="assessmentStatus" className="pfa-empty-prefs" role="status">
                        {assessmentState.error?.status === 401 ? (
                          <>
                            <p>Sign in to see how this product matches your saved diet, allergies, and nutrition targets.</p>
                            <Link to="/login.html" className="btn-primary">Sign in</Link>
                          </>
                        ) : assessmentState.error?.code === "PROFILE_REQUIRED" ? (
                          <>
                            <p>We don't have enough information about your food preferences to personalize this assessment.</p>
                            <Link to="/profile.html" className="btn-primary">Set Your Food Preferences</Link>
                          </>
                        ) : (
                          <p>Unable to load your personalized food assessment right now. Product details are still shown above.</p>
                        )}
                      </div>
                    )}

                    {assessmentState.status === "ready" && assessment && (() => {
                      const pfa = assessment.personalized;
                      const compat = pfa?.compatibility || {
                        label: isCaution ? "Poor Match" : isIncomplete ? "Insufficient Information" : "Good Match",
                        tone: isCaution ? "conflict" : isIncomplete ? "unknown" : "good",
                        summary: isCaution
                          ? "Caution: a possible preference or ingredient conflict needs your attention."
                          : isIncomplete
                          ? "Not enough information to confirm alignment with your selected preferences."
                          : "This product appears to match one or more selected preferences."
                      };
                      const comparisons = pfa?.comparisons || [];
                      const observations = pfa?.observations || [];
                      const recommendation = pfa?.recommendation || "";

                      return (
                        <div className="pfa-sections">
                          {/* A. Overall compatibility */}
                          <div className={`pfa-compat pfa-tone-${compat.tone}`} id="assessmentStatus" role="status">
                            <div className="pfa-compat-head">
                              <span className="pfa-compat-label">Overall compatibility</span>
                              <span className={`pfa-badge pfa-badge-${compat.tone}`}>{compat.label}</span>
                            </div>
                            <p className="pfa-compat-summary">{compat.summary}</p>
                            {assessmentState.data.ai?.available && assessmentState.data.ai?.explanation && (
                              <p id="assessmentAiNote" className="pfa-ai-note">
                                {assessmentState.data.ai.explanation}
                              </p>
                            )}
                          </div>

                          {/* B. How this product matches your preferences */}
                          {comparisons.length > 0 && (
                            <div className="pfa-block">
                              <h3 className="pfa-subheading">How this product matches your preferences</h3>
                              <ul className="pfa-list" id="assessmentReasons">
                                {comparisons.map((c, i) => (
                                  <li key={i} className={`pfa-item pfa-tone-${c.status}`}>
                                    <span className={`pfa-dot pfa-dot-${c.status}`} aria-hidden="true" />
                                    <div>
                                      <strong>{c.label}:</strong> {c.detail}
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* C. Important things you should know */}
                          {observations.length > 0 && (
                            <div className="pfa-block">
                              <h3 className="pfa-subheading">Important things you should know</h3>
                              <div className="pfa-obs-grid">
                                {observations.map((obs, i) => (
                                  <div key={i} className={`pfa-obs-card pfa-tone-${obs.tone}`}>
                                    <span className={`pfa-obs-tag pfa-badge-${obs.tone}`}>{obs.title}</span>
                                    <p>{obs.text}</p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* D. What we recommend */}
                          {recommendation && (
                            <div className="pfa-block pfa-rec-box">
                              <h3 className="pfa-subheading">What we recommend</h3>
                              <p>{recommendation}</p>
                            </div>
                          )}

                          {/* E. Similar products */}
                          <div className="assessment-alternatives">
                            <h3 className="pfa-subheading">Similar catalog products</h3>
                            {(assessmentState.data.alternatives || []).length === 0 ? (
                              <p id="alternativesMessage" className="pfa-muted">
                                {assessmentState.data.withheldAlternativeCount
                                  ? "Some similar products were withheld because their ingredient, allergen, or diet data was incomplete."
                                  : assessmentState.data.alternativesMessage || "No sufficiently supported alternatives were found in this product category."}
                              </p>
                            ) : (
                              <>
                                {assessmentState.data.withheldAlternativeCount > 0 && (
                                  <p id="alternativesMessage" className="pfa-muted">
                                    Some similar products were withheld because their ingredient, allergen, or diet data was incomplete.
                                  </p>
                                )}
                                <div id="alternativeList" className="alternative-list">
                                  {(assessmentState.data.alternatives || []).map((item) => (
                                    <article key={item.code} className="alternative-card">
                                      {isSafeImage(item.image) && (
                                        <img className="alternative-image" src={item.image} alt="" loading="lazy" />
                                      )}
                                      <Link to={`/product.html?code=${encodeURIComponent(item.code)}&q=${encodeURIComponent(query)}`}>
                                        <h4>{[item.brand, item.name].filter(Boolean).join(" · ")}</h4>
                                      </Link>
                                      <p className={item.status === "uncertain" ? "alternative-caution" : undefined}>
                                        {item.status === "uncertain"
                                          ? "Uncertain product information — check the full label and allergen details."
                                          : "Better match for your preferences:"}
                                      </p>
                                      {item.reasons?.length > 0 && (
                                        <ul>
                                          {item.reasons.map((reason, idx) => (
                                            <li key={idx}>{reason}</li>
                                          ))}
                                        </ul>
                                      )}
                                    </article>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                    <p className="ai-note">
                      Product data can be incomplete. This is general food information, not medical advice, and is not a determination that a product is safe to eat.
                    </p>
                  </section>

                  <div className="detail-grid">
                    <div className="detail-card">
                      <h3>Ingredients</h3>
                      <div className="tag-list" id="detailIngredients">
                        {(product.ingredients || []).map((ing, idx) => (
                          <motion.span
                            key={ing + idx}
                            className="tag"
                            initial={reduced ? false : { opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.2, delay: reduced ? 0 : Math.min(idx * 0.025, 0.4) }}
                          >
                            {ing}
                          </motion.span>
                        ))}
                      </div>
                    </div>

                    <div className="detail-card">
                      <h3>Nutrition per 100 g</h3>
                      <div id="detailNutrition">
                        {(product.nutrition || []).map((row, idx) => {
                          const { pct, tone } = getNutritionLevel(row.label, row.value);
                          return (
                            <div key={row.label} className="nutrition-bar-row">
                              <div className="nutrition-row">
                                <span>{row.label}</span>
                                <strong>
                                  <AnimatedNumber value={row.value} decimals={row.value % 1 !== 0 ? 1 : 0} /> {row.unit}
                                </strong>
                              </div>
                              <div className="nutrition-bar-track" aria-hidden="true">
                                <motion.div
                                  className={`nutrition-bar-fill tone-${tone}`}
                                  initial={reduced ? { width: `${pct}%` } : { width: 0 }}
                                  whileInView={{ width: `${pct}%` }}
                                  viewport={{ once: true, amount: 0.4 }}
                                  transition={{ duration: reduced ? 0 : 0.6, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            </div>
          )}
        </div>
      </section>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={handleCloseScanner}
        onDetected={handleBarcodeDetected}
        title="Scan Product Barcode"
      >
        {scanLookup && (
          <div className="scanner-lookup-card">
            {scanLookup.status === "loading" && (
              <div className="scanner-lookup-loading" role="status" aria-live="polite">
                <p className="scanner-status">
                  Looking up barcode <strong>{scanLookup.code}</strong>...
                </p>
                <div className="scanner-lookup-actions">
                  <button type="button" className="btn-outline" onClick={handleCloseScanner}>
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {scanLookup.status === "found" && scanLookup.product && (
              <div className="scanner-match">
                <div className="scanner-match-header">
                  {isSafeImage(scanLookup.product.image) ? (
                    <img
                      src={scanLookup.product.image}
                      alt={scanLookup.product.name}
                      className="scanner-match-img"
                    />
                  ) : (
                    <div className="scanner-match-img scanner-match-fallback" aria-hidden="true">
                      📦
                    </div>
                  )}
                  <div className="scanner-match-meta">
                    <span className="product-brand">{scanLookup.product.brand || "Unknown brand"}</span>
                    <h3>{scanLookup.product.name}</h3>
                    <div className="scanner-match-badges">
                      <NutriBadge score={scanLookup.product.score} estimated={Boolean(scanLookup.product.estimated)} />
                      <span className="scanner-match-code">Barcode: {scanLookup.product.code}</span>
                    </div>
                  </div>
                </div>

                {scanLookup.product.ingredients?.length > 0 && (
                  <p className="scanner-match-summary">
                    <strong>Ingredients:</strong> {scanLookup.product.ingredients.slice(0, 6).join(", ")}
                    {scanLookup.product.ingredients.length > 6 ? "..." : ""}
                  </p>
                )}

                <div className="scanner-lookup-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      const targetCode = scanLookup.product.code;
                      handleCloseScanner();
                      navigate(`/product.html?code=${encodeURIComponent(targetCode)}`, {
                        state: { previewProduct: scanLookup.product }
                      });
                    }}
                  >
                    Open Product Details
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => setScanLookup(null)}
                  >
                    Scan Again
                  </button>
                  <button type="button" className="btn-outline" onClick={handleCloseScanner}>
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {(scanLookup.status === "not_found" || scanLookup.status === "error") && (
              <div className="scanner-lookup-empty" role="status" aria-live="polite">
                <p className="status-message error">{scanLookup.error}</p>
                <p className="scanner-status">
                  Scanned barcode: <strong>{scanLookup.code}</strong>
                </p>
                <div className="scanner-lookup-actions">
                  <Link
                    to="/results.html"
                    className="btn-primary"
                    onClick={handleCloseScanner}
                  >
                    Search Manually
                  </Link>
                  <Link
                    to={`/add-product.html?code=${encodeURIComponent(scanLookup.code)}`}
                    className="btn-outline"
                    onClick={handleCloseScanner}
                  >
                    Add Product
                  </Link>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => setScanLookup(null)}
                  >
                    Scan Again
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </BarcodeScannerModal>
    </main>
  );
}
