import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";
import { getFromServer, isSafeImage, preloadImage, toDetailImageCandidate } from "@/lib/api";
import { extractBarcodeFromQuery } from "@/lib/barcode";
import { NutriBadge, useReducedMotionPref } from "@/components/MotionPrimitives";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "a", label: "Score A" },
  { key: "b", label: "Score B" },
  { key: "c", label: "Score C" },
  { key: "d", label: "Score D" },
  { key: "e", label: "Score E" },
  { key: "unrated", label: "Not Graded" }
];

export default function ResultsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialQuery = searchParams.get("q") || "";
  const [inputValue, setInputValue] = useState(initialQuery);
  const [allProducts, setAllProducts] = useState([]);
  const [scoreFilter, setScoreFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [statusError, setStatusError] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const reduced = useReducedMotionPref();

  useEffect(() => {
    setInputValue(initialQuery);
    let cancelled = false;

    async function load() {
      if (initialQuery.trim().length < 2) {
        setAllProducts([]);
        setLoading(false);
        setStatusError(false);
        setStatusMsg("Type a product or brand in the search box above.");
        return;
      }

      setLoading(true);
      setStatusError(false);
      setStatusMsg("");
      try {
        const data = await getFromServer("/api/products/search?q=" + encodeURIComponent(initialQuery));
        if (cancelled) return;
        setAllProducts(data.products || []);
      } catch (err) {
        if (cancelled) return;
        setAllProducts([]);
        setStatusError(true);
        setStatusMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [initialQuery]);

  const shown = allProducts.filter((p) => {
    if (scoreFilter === "all") return true;
    if (scoreFilter === "unrated") return !p.score;
    return p.score === scoreFilter;
  });
  const word = shown.length === 1 ? "product" : "products";
  const titleText =
    initialQuery.trim().length >= 2 && !loading && !statusError
      ? `${shown.length} ${word} found for “${initialQuery}”`
      : "Search for a product";

  const emptyMessage =
    !loading && !statusError && initialQuery.trim().length >= 2 && shown.length === 0
      ? "No products found. Try another product name or adjust your filters."
      : statusMsg;

  const handleCloseScanner = useCallback(() => {
    setScannerOpen(false);
  }, []);

  const handleBarcodeDetected = useCallback(
    (code) => {
      setScannerOpen(false);
      navigate("/product.html?code=" + encodeURIComponent(code));
    },
    [navigate]
  );

  function handleSearch(e) {
    e.preventDefault();
    setScoreFilter("all");
    const trimmed = inputValue.trim();
    const barcode = extractBarcodeFromQuery(trimmed);
    if (barcode) {
      navigate("/product.html?code=" + encodeURIComponent(barcode));
      return;
    }
    setSearchParams({ q: trimmed });
  }

  function handleCardPreload(product) {
    if (!product?.image) return;
    preloadImage(product.image);
    const detailCandidate = toDetailImageCandidate(product.image);
    if (detailCandidate && detailCandidate !== product.image) {
      preloadImage(detailCandidate);
    }
  }

  return (
    <main>
      <section className="search-page" id="results">
        <div className="page-container">
          <form className="search-form wide" id="searchForm" role="search" onSubmit={handleSearch}>
            <span className="search-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <circle cx="10.8" cy="10.8" r="6.5" />
                <path d="m16 16 4.5 4.5" />
              </svg>
            </span>
            <input
              type="search"
              id="searchInput"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Search a product, brand, or barcode..."
              aria-label="Search for a food product or barcode"
              autoComplete="off"
            />
            <button
              type="button"
              className="scan-trigger-btn"
              aria-label="Scan barcode with camera"
              title="Scan barcode"
              onClick={() => setScannerOpen(true)}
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
              <span>Scan</span>
            </button>
            <button type="submit">Search</button>
          </form>

          <div className="results-header">
            <h2 id="resultsTitle">{titleText}</h2>
          </div>

          <div className="filter-chips" role="group" aria-label="Filter by Nutri-Score">
            {FILTERS.map((f) => {
              const active = scoreFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  className={`filter-chip${active ? " active" : ""}`}
                  data-filter={f.key}
                  aria-pressed={active}
                  onClick={() => setScoreFilter(f.key)}
                >
                  <span>{f.label}</span>
                </button>
              );
            })}
          </div>

          <p
            className={`status-message${statusError ? " error" : ""}`}
            id="status"
            role="status"
            aria-live="polite"
          >
            {emptyMessage}
          </p>

          {loading ? (
            <div className="product-grid" aria-label="Loading search results">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="skeleton-card">
                  <div className="skeleton-thumb" />
                  <div className="skeleton-line" style={{ width: "45%" }} />
                  <div className="skeleton-line" style={{ width: "85%" }} />
                  <div className="skeleton-line" style={{ width: "60%" }} />
                </div>
              ))}
            </div>
          ) : (
            <div className="product-grid" id="productGrid" aria-live="polite" aria-label="Search results">
              {shown.map((product, idx) => (
                <motion.article
                  key={product.code || idx}
                  className="product-card"
                  initial={reduced ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: reduced ? 0 : Math.min(idx * 0.03, 0.25) }}
                  whileHover={reduced ? undefined : { y: -4 }}
                >
                  <Link
                    to={`/product.html?code=${encodeURIComponent(product.code)}&q=${encodeURIComponent(initialQuery)}`}
                    state={{ previewProduct: product }}
                    className="product-card-anchor"
                    onMouseEnter={() => handleCardPreload(product)}
                    onFocus={() => handleCardPreload(product)}
                    onClick={() => handleCardPreload(product)}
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
                        <NutriBadge score={product.score} estimated={Boolean(product.estimated)} />
                      </div>
                      <span className="btn-outline">Check product</span>
                    </div>
                  </Link>
                </motion.article>
              ))}
            </div>
          )}

          {!loading && !statusError && shown.length === 0 && initialQuery.trim().length >= 2 && (
            <div style={{ textAlign: "center", padding: "18px 0" }}>
              <svg width="96" height="64" viewBox="0 0 96 64" fill="none" aria-hidden="true" style={{ opacity: 0.55 }}>
                <line x1="12" y1="52" x2="84" y2="52" stroke="var(--text-secondary)" strokeWidth="2.5" strokeLinecap="round" />
                <rect x="24" y="24" width="18" height="24" rx="4" stroke="var(--primary)" strokeWidth="2" strokeDasharray="3 3" />
                <rect x="52" y="18" width="20" height="30" rx="4" stroke="var(--text-secondary)" strokeWidth="2" strokeDasharray="3 3" />
              </svg>
            </div>
          )}

          <p className="add-link">
            Can't find your product?{" "}
            <Link to="/add-product.html">Add it</Link>
          </p>
        </div>
      </section>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={handleCloseScanner}
        onDetected={handleBarcodeDetected}
      />
    </main>
  );
}
