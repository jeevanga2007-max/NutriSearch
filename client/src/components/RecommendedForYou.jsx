import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getFromServer, isSafeImage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { NutriBadge } from "@/components/MotionPrimitives";

const TABS = [
  { key: "topMatches", label: "Top Matches" },
  { key: "goalMatches", label: "Based on Your Goals" },
  { key: "ingredientFriendly", label: "Ingredient-Friendly" },
  { key: "betterAlternatives", label: "Better Alternatives" }
];

function RecommendationCard({ item }) {
  const explanationText = item.explanation?.aiSummary || item.explanation?.summary || "";
  const nutr = item.nutritionHighlights || {};

  return (
    <article className="rec-card">
      <div className="rec-card-top">
        <div className="rec-card-thumb">
          {isSafeImage(item.image) ? (
            <img src={item.image} alt={item.name} loading="lazy" />
          ) : (
            <span aria-hidden="true">📦</span>
          )}
        </div>
        <div className="rec-card-head">
          <span className="product-brand">{item.brand || "Unknown brand"}</span>
          <h3>{item.name}</h3>
          <div className="rec-score-badges">
            <NutriBadge score={item.score} />
            <span className="rec-suitability-pill" title="Personalized weighted suitability score (separate from Nutri-Score)">
              Suitability: {item.suitabilityScore}/100
            </span>
          </div>
        </div>
      </div>

      <div className="rec-nutr-row">
        {nutr.energyKcal !== null && <span>{nutr.energyKcal} kcal</span>}
        {nutr.proteins !== null && <span>Protein {nutr.proteins}g</span>}
        {nutr.sugars !== null && <span>Sugar {nutr.sugars}g</span>}
        {nutr.fiber !== null && <span>Fibre {nutr.fiber}g</span>}
      </div>

      {explanationText && <p className="rec-explanation">{explanationText}</p>}

      {item.explanation?.disadvantages?.length > 0 && (
        <p className="rec-warn">
          Note: {item.explanation.disadvantages.join("; ")}
        </p>
      )}
      {item.explanation?.uncertainties?.length > 0 && (
        <p className="rec-uncertain">
          {item.explanation.uncertainties[0]}
        </p>
      )}

      <div className="rec-card-actions">
        <Link to={`/product.html?code=${encodeURIComponent(item.code)}`} className="btn-outline">
          View Product
        </Link>
      </div>
    </article>
  );
}

export default function RecommendedForYou() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("topMatches");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");

    getFromServer("/api/products/recommendations")
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Could not load recommendations.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <section className="rec-section" aria-labelledby="recommendedHeading">
      <div className="page-container">
        <div className="rec-header">
          <div>
            <h2 id="recommendedHeading">Recommended For You</h2>
            <p className="rec-subtitle">
              Explainable matches scored from your profile, dietary restrictions, ingredients, and catalog nutrition.
            </p>
          </div>
          {data?.profileComplete && (
            <Link to="/profile.html" className="btn-outline">
              Edit Preferences
            </Link>
          )}
        </div>

        {loading && <p className="status-message">Calculating personalized recommendations...</p>}
        {error && <p className="status-message error" role="alert">{error}</p>}

        {!loading && !error && data && !data.profileComplete && (
          <div className="rec-empty-card">
            <h3>Personalize Your Food Recommendations</h3>
            <p>
              Complete your profile so NutriSearch can discover products that better match your nutritional goals and dietary preferences.
            </p>
            <Link to={user ? "/profile.html" : "/login.html"} className="btn-primary">
              Complete Profile
            </Link>
          </div>
        )}

        {!loading && !error && data?.profileComplete && data.eligibleCount === 0 && (
          <div className="rec-empty-card">
            <h3>No suitable matches found</h3>
            <p>{data.emptyReason}</p>
            <Link to="/profile.html" className="btn-outline">
              Review Preferences
            </Link>
          </div>
        )}

        {!loading && !error && data?.profileComplete && data.eligibleCount > 0 && (
          <>
            <div className="filter-chips" role="tablist" aria-label="Recommendation categories" style={{ marginBottom: 18 }}>
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.key}
                  className={`filter-chip${activeTab === t.key ? " active" : ""}`}
                  onClick={() => setActiveTab(t.key)}
                >
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {activeTab === "betterAlternatives" ? (
              data.betterAlternatives?.length > 0 ? (
                <div className="rec-alt-list">
                  {data.betterAlternatives.map((pair) => (
                    <div key={pair.forProduct.code} className="rec-alt-pair">
                      <p className="rec-alt-label">
                        Instead of <strong>{pair.forProduct.name}</strong> ({pair.forProduct.explanation.disadvantages[0] || "lower suitability"}):
                      </p>
                      <RecommendationCard item={pair.alternative} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="status-message">No higher-scoring alternatives needed for your current top matches.</p>
              )
            ) : (
              <div className="rec-grid">
                {(data[activeTab] || []).map((item) => (
                  <RecommendationCard key={item.code} item={item} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
