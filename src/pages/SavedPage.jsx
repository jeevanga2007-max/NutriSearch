import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { isSafeImage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { NutriBadge, useReducedMotionPref } from "@/components/MotionPrimitives";

export default function SavedPage() {
  const { user, loading: authLoading, savedProducts, savedLoading, savedError, refreshSaved, removeSavedProduct } = useAuth();
  const [removingCode, setRemovingCode] = useState("");
  const [actionError, setActionError] = useState("");
  const reduced = useReducedMotionPref();

  useEffect(() => {
    document.title = "Saved Products — NutriSearch";
    if (user) refreshSaved();
  }, [user, refreshSaved]);

  async function handleRemove(e, code) {
    e.preventDefault();
    e.stopPropagation();
    setActionError("");
    setRemovingCode(code);
    try {
      await removeSavedProduct(code);
    } catch (err) {
      setActionError(err.message || "Could not remove saved product.");
    } finally {
      setRemovingCode("");
    }
  }

  return (
    <main>
      <section className="search-page" id="savedPage">
        <div className="page-container">
          <div className="results-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            <div>
              <h1 style={{ fontFamily: "var(--font-display)", fontSize: 20, margin: 0 }}>Saved Products</h1>
              <p style={{ fontSize: 10, color: "var(--text-secondary)", marginTop: 4 }}>
                {user ? `${savedProducts.length} saved ${savedProducts.length === 1 ? "product" : "products"} in your account` : "Sign in to view and manage your saved products."}
              </p>
            </div>
            {user && (
              <Link to="/profile.html" className="btn-outline">
                My Profile →
              </Link>
            )}
          </div>

          {(authLoading || (user && savedLoading && savedProducts.length === 0)) && (
            <div className="product-grid" aria-label="Loading saved products">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton-card">
                  <div className="skeleton-thumb" />
                  <div className="skeleton-line" style={{ width: "45%" }} />
                  <div className="skeleton-line" style={{ width: "85%" }} />
                  <div className="skeleton-line" style={{ width: "60%" }} />
                </div>
              ))}
            </div>
          )}

          {!authLoading && !user && (
            <div className="personalise-card" style={{ textAlign: "center", padding: "36px 20px" }}>
              <p className="status-message" style={{ padding: "0 0 14px" }}>
                Please log in to view your saved products.
              </p>
              <Link to="/login.html" className="btn-primary">
                Log in
              </Link>
            </div>
          )}

          {user && savedError && (
            <div className="personalise-card" style={{ textAlign: "center", padding: "28px 20px" }}>
              <p className="status-message error" role="alert" style={{ padding: "0 0 14px" }}>
                {savedError}
              </p>
              <button type="button" className="btn-primary" onClick={refreshSaved}>
                Try again
              </button>
            </div>
          )}

          {actionError && (
            <p className="status-message error" role="alert" style={{ padding: "8px 0" }}>
              {actionError}
            </p>
          )}

          {user && !savedLoading && !savedError && savedProducts.length === 0 && (
            <div className="personalise-card" style={{ textAlign: "center", padding: "40px 20px" }}>
              <p className="status-message" style={{ padding: "0 0 16px" }}>
                No saved products yet. Explore NutriSearch and save products you want to revisit.
              </p>
              <Link to="/results.html" className="btn-primary">
                Explore Products
              </Link>
            </div>
          )}

          {user && !savedError && savedProducts.length > 0 && (
            <div className="product-grid" id="savedGrid" aria-label="Saved products">
              {savedProducts.map((product, idx) => (
                <motion.article
                  key={product.code}
                  className="product-card"
                  initial={reduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: reduced ? 0 : Math.min(idx * 0.03, 0.25) }}
                >
                  <Link
                    to={`/product.html?code=${encodeURIComponent(product.code)}`}
                    state={{ previewProduct: product }}
                    className="product-card-anchor"
                  >
                    <div className="product-thumb">
                      {isSafeImage(product.image) ? (
                        <img
                          src={product.image}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <span className="thumb-fallback" aria-hidden="true">📦</span>
                      )}
                    </div>
                    <div className="product-info">
                      <span className="product-brand">{product.brand}</span>
                      <h3>{product.name}</h3>
                      <div className="product-meta">
                        <span className="product-size">{product.size}</span>
                        <NutriBadge score={product.score} />
                      </div>
                      <span className="btn-outline">Open product</span>
                    </div>
                  </Link>
                  <div style={{ padding: "0 12px 12px" }}>
                    <button
                      type="button"
                      className="btn-danger full"
                      disabled={removingCode === product.code}
                      onClick={(e) => handleRemove(e, product.code)}
                    >
                      {removingCode === product.code ? "Removing..." : "Remove"}
                    </button>
                  </div>
                </motion.article>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
