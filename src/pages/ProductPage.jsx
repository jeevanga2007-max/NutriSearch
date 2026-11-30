import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { getFromServer, getNutritionLevel, isSafeImage, postToServer } from "@/lib/api";
import { AnimatedNumber, NutriBadge, useReducedMotionPref } from "@/components/MotionPrimitives";

export default function ProductPage() {
  const [searchParams] = useSearchParams();
  const code = searchParams.get("code") || "";
  const query = searchParams.get("q") || "";
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState("Loading product...");
  const [statusError, setStatusError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [saved, setSaved] = useState(false);
  const [assessmentState, setAssessmentState] = useState({ status: "loading", data: null, error: null });
  const reduced = useReducedMotionPref();

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setProduct(null);
      setSaved(false);
      setAssessmentState({ status: "loading", data: null, error: null });

      if (!code) {
        setLoading(false);
        setStatusError(true);
        setStatusMsg("Product not found. Try searching for another product.");
        return;
      }

      setLoading(true);
      setStatusError(false);
      setStatusMsg("Loading product...");
      try {
        const data = await getFromServer("/api/products/" + encodeURIComponent(code));
        if (cancelled) return;
        document.title = `${data.name} — NutriSearch`;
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
          <Link to={`/results.html?q=${encodeURIComponent(query)}`} className="back-link" id="backLink">
            ← Back to results
          </Link>

          {loading && (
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

          {statusError && (
            <div style={{ textAlign: "center", padding: "12px 0 28px" }}>
              <p className="status-message error" id="status" role="status" aria-live="polite">
                {statusMsg}
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 12 }}>
                {code && (
                  <button type="button" className="btn-primary" onClick={() => setRetryKey((k) => k + 1)}>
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
                    initial={reduced ? false : { opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {isSafeImage(product.image) ? (
                      <img id="detailImage" src={product.image} alt="" />
                    ) : (
                      <span id="detailFallback" aria-hidden="true">📦</span>
                    )}
                  </motion.div>

                  <motion.button
                    type="button"
                    className={`btn-primary full${saved ? " saved" : ""}`}
                    id="saveBtn"
                    onClick={() => setSaved((s) => !s)}
                    whileTap={reduced ? undefined : { scale: 0.95 }}
                    animate={saved && !reduced ? { scale: [1, 1.05, 1] } : undefined}
                  >
                    {saved ? "♥ Saved to your list" : "♡ Save to my list"}
                  </motion.button>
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
                    <h2 id="assessmentHeading">Your preference assessment</h2>
                    {assessmentState.status === "loading" && (
                      <p id="assessmentStatus" className="assessment-status" role="status">
                        Loading your saved preferences and product data...
                      </p>
                    )}

                    {assessmentState.status === "error" && (
                      <p id="assessmentStatus" className="assessment-status incomplete" role="status">
                        {assessmentState.error?.status === 401 ? (
                          <>
                            Sign in to assess this product against your saved preferences.{" "}
                            <Link to="/login.html">Sign in</Link>
                          </>
                        ) : assessmentState.error?.code === "PROFILE_REQUIRED" ? (
                          <>
                            Add optional food preferences to your profile, then revisit this product.{" "}
                            <Link to="/profile.html">Add preferences</Link>
                          </>
                        ) : (
                          "Personalized assessment is unavailable. Product details are still shown above."
                        )}
                      </p>
                    )}

                    {assessmentState.status === "ready" && assessment && (
                      <>
                        <p
                          id="assessmentStatus"
                          className={`assessment-status${isCaution ? " caution" : isIncomplete ? " incomplete" : ""}`}
                          role="status"
                        >
                          {isCaution
                            ? "Caution: a possible preference or ingredient conflict needs your attention."
                            : isIncomplete
                            ? "Not enough information to confirm alignment with your selected preferences."
                            : "This product appears to match one or more selected preferences. Review the facts below."}
                        </p>
                        <p id="assessmentAiNote" className="assessment-ai-note">
                          {assessmentState.data.ai?.available
                            ? `AI explanation: ${assessmentState.data.ai.explanation}`
                            : `${assessmentState.data.ai?.message || ""} The factual assessment and deterministic alternatives are shown below.`}
                        </p>
                        <ul id="assessmentReasons" className="assessment-reasons">
                          {(assessment.reasons || []).map((r, i) => (
                            <li
                              key={i}
                              className={r.kind === "caution" ? "reason-caution" : r.kind === "unknown" ? "reason-unknown" : undefined}
                            >
                              {r.text}
                            </li>
                          ))}
                        </ul>
                        <div className="assessment-alternatives">
                          <h3>Similar catalog products</h3>
                          <p id="alternativesMessage">
                            {assessmentState.data.withheldAlternativeCount
                              ? "Some similar products were not promoted because their ingredient, allergen or diet data was incomplete."
                              : assessmentState.data.alternativesMessage}
                          </p>
                          <div id="alternativeList" className="alternative-list">
                            {(assessmentState.data.alternatives || []).map((item) => (
                              <article key={item.code} className="alternative-card">
                                {isSafeImage(item.image) && (
                                  <img className="alternative-image" src={item.image} alt="" />
                                )}
                                <Link to={`/product.html?code=${encodeURIComponent(item.code)}&q=${encodeURIComponent(query)}`}>
                                  <h4>{[item.brand, item.name].filter(Boolean).join(" · ")}</h4>
                                </Link>
                                <p className={item.status === "uncertain" ? "alternative-caution" : undefined}>
                                  {item.status === "uncertain"
                                    ? "Uncertain product information — check the full label and allergen details."
                                    : "Similar catalog item; review its product information."}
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
                        </div>
                      </>
                    )}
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
    </main>
  );
}
