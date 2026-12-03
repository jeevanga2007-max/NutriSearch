import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import SoftAurora from "@/components/SoftAurora";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";
import RecommendedForYou from "@/components/RecommendedForYou";
import { useTheme } from "@/context/ThemeContext";
import { apiUrl, FETCH_CREDENTIALS, getFromServer } from "@/lib/api";
import { extractBarcodeFromQuery } from "@/lib/barcode";
import { AnimatedNumber, NutriBadge, useReducedMotionPref } from "@/components/MotionPrimitives";

const SUGGESTIONS = ["Maggi", "Amul", "Oats", "Parle-G", "Kellogg's"];
const RECENT_SUGGESTION_KEY = "nutrisearch_recent_suggestions";
const RECOMMENDATION_TIMEOUT_MS = 4000;
const NUTRI_CHIPS = [
  { letter: "A", cls: "nb-a", title: "Grade A — Excellent" },
  { letter: "B", cls: "nb-b", title: "Grade B — Good" },
  { letter: "C", cls: "nb-c", title: "Grade C — Fair" },
  { letter: "D", cls: "nb-d", title: "Grade D — Poor" },
  { letter: "E", cls: "nb-e", title: "Grade E — Bad" }
];

const HEADLINE_WORDS = ["Know", "what's", "really", "in", "your", "food"];

const FLOAT_PACKS = [
  { id: "noodle", x: "7%", y: "18%", depth: 18, label: "Noodle pack" },
  { id: "milk", x: "86%", y: "16%", depth: 24, label: "Milk carton" },
  { id: "biscuit", x: "10%", y: "66%", depth: 14, label: "Biscuit packet" },
  { id: "juice", x: "84%", y: "64%", depth: 20, label: "Juice box" }
];

function FloatingPack({ pack, idx, smoothMouseX, smoothMouseY, reduced }) {
  const px = useTransform(smoothMouseX, (v) => v * pack.depth);
  const py = useTransform(smoothMouseY, (v) => v * pack.depth);
  return (
    <motion.div
      style={{
        position: "absolute",
        left: pack.x,
        top: pack.y,
        color: "var(--primary)",
        opacity: 0.11,
        x: reduced ? 0 : px,
        y: reduced ? 0 : py
      }}
    >
      <motion.div
        animate={reduced ? undefined : { y: [-6, 6, -6] }}
        transition={{ duration: 4 + idx * 0.7, repeat: Infinity, ease: "easeInOut" }}
      >
        <PackSilhouette id={pack.id} />
      </motion.div>
    </motion.div>
  );
}

function PackSilhouette({ id }) {
  if (id === "noodle") {
    return (
      <svg width="46" height="54" viewBox="0 0 46 54" fill="none">
        <rect x="6" y="8" width="34" height="38" rx="6" stroke="currentColor" strokeWidth="2" />
        <path d="M12 20 Q23 14 34 20 M12 27 Q23 21 34 27 M12 34 Q23 28 34 34" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === "milk") {
    return (
      <svg width="44" height="56" viewBox="0 0 44 56" fill="none">
        <path d="M14 6 L30 6 L36 16 L36 50 L8 50 L8 16 Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <line x1="8" y1="16" x2="36" y2="16" stroke="currentColor" strokeWidth="1.8" />
        <rect x="15" y="25" width="14" height="14" rx="3" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  if (id === "biscuit") {
    return (
      <svg width="52" height="42" viewBox="0 0 52 42" fill="none">
        <rect x="4" y="6" width="44" height="30" rx="5" stroke="currentColor" strokeWidth="2" />
        <circle cx="18" cy="21" r="6" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="34" cy="21" r="6" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  return (
    <svg width="42" height="54" viewBox="0 0 42 54" fill="none">
      <rect x="8" y="14" width="26" height="34" rx="4" stroke="currentColor" strokeWidth="2" />
      <path d="M21 14 L21 6 L29 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="21" cy="31" r="6" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export default function HomePage() {
  const [query, setQuery] = useState("");
  const [searchError, setSearchError] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [hoveredChip, setHoveredChip] = useState(null);
  const [indexedCount, setIndexedCount] = useState(null);
  const [recommendationState, setRecommendationState] = useState("loading");
  const [recommendedProducts, setRecommendedProducts] = useState([]);
  const [recommendationMode, setRecommendationMode] = useState("popular");
  const [recommendationReason, setRecommendationReason] = useState("");
  const [shufflePending, setShufflePending] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const heroRef = useRef(null);
  const recommendationRequestRef = useRef(null);
  const recommendationMountedRef = useRef(false);
  const shownRecommendationCodesRef = useRef([]);
  const navigate = useNavigate();
  const { theme } = useTheme();
  const reduced = useReducedMotionPref();

  const rawMouseX = useMotionValue(0);
  const rawMouseY = useMotionValue(0);
  const smoothMouseX = useSpring(rawMouseX, { stiffness: 60, damping: 18 });
  const smoothMouseY = useSpring(rawMouseY, { stiffness: 60, damping: 18 });

  const requestRecommendations = useCallback(async (shuffle = false) => {
    const controller = new AbortController();
    if (recommendationRequestRef.current) recommendationRequestRef.current.abort();
    recommendationRequestRef.current = controller;
    const timerId = setTimeout(() => controller.abort(), RECOMMENDATION_TIMEOUT_MS);
    if (shuffle) setShufflePending(true);
    else setRecommendationState("loading");

    try {
      let recent = [];
      try {
        const stored = JSON.parse(localStorage.getItem(RECENT_SUGGESTION_KEY) || "[]");
        if (Array.isArray(stored)) recent = stored.filter((code) => typeof code === "string" && /^\d{8,14}$/.test(code)).slice(0, 12);
      } catch { /* Ignore unavailable or malformed local storage. */ }
      const excluded = Array.from(new Set([
        ...(shuffle ? shownRecommendationCodesRef.current : []),
        ...recent
      ])).slice(0, 24);
      const params = new URLSearchParams({ limit: "6" });
      if (excluded.length) params.set("exclude", excluded.join(","));
      const response = await fetch(apiUrl(`/api/products/recommended?${params}`), {
        cache: "no-store",
        credentials: FETCH_CREDENTIALS,
        signal: controller.signal
      });
      if (!response.ok) throw new Error("Recommendation request failed.");
      const data = await response.json();
      const products = Array.isArray(data.products)
        ? data.products.filter((product) => product && typeof product.code === "string" && /^\d{8,14}$/.test(product.code) && typeof product.name === "string" && product.name.trim())
        : [];
      if (!products.length) throw new Error("No recommendations available.");
      if (!recommendationMountedRef.current || controller.signal.aborted) return;

      setRecommendedProducts(products);
      setRecommendationMode(data.mode === "personalised" ? "personalised" : "popular");
      setRecommendationReason(typeof data.reason === "string" ? data.reason : "");
      setRecommendationState("ready");
      shownRecommendationCodesRef.current = products.map((product) => product.code);
      try {
        const nextRecent = Array.from(new Set([
          ...shownRecommendationCodesRef.current,
          ...recent
        ])).slice(0, 12);
        localStorage.setItem(RECENT_SUGGESTION_KEY, JSON.stringify(nextRecent));
      } catch { /* Recommendations still work when storage is unavailable. */ }
    } catch {
      if (!recommendationMountedRef.current || controller.signal.aborted && shuffle) return;
      if (!shuffle) setRecommendationState("fallback");
    } finally {
      clearTimeout(timerId);
      if (recommendationRequestRef.current === controller) recommendationRequestRef.current = null;
      if (recommendationMountedRef.current && shuffle) setShufflePending(false);
    }
  }, []);

  useEffect(() => {
    recommendationMountedRef.current = true;
    requestRecommendations(false);
    return () => {
      recommendationMountedRef.current = false;
      if (recommendationRequestRef.current) recommendationRequestRef.current.abort();
    };
  }, [requestRecommendations]);

  useEffect(() => {
    let cancelled = false;
    async function fetchStats() {
      try {
        const data = await getFromServer("/api/products/stats");
        if (!cancelled && typeof data.totalProducts === "number") {
          setIndexedCount(data.totalProducts);
        }
      } catch {
        /* keep fallback if offline */
      }
    }
    fetchStats();
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") fetchStats();
    }, 30000);
    const onFocus = () => fetchStats();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  function goToResults(q) {
    navigate("/results.html?q=" + encodeURIComponent(String(q || "").trim()));
  }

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

  function handleSubmit(e) {
    e.preventDefault();
    if (!query.trim()) {
      setSearchError("Please enter a product name");
      return;
    }
    setSearchError("");
    const barcode = extractBarcodeFromQuery(query);
    if (barcode) {
      navigate("/product.html?code=" + encodeURIComponent(barcode));
      return;
    }
    goToResults(query);
  }

  function handleMouseMove(e) {
    if (reduced || !heroRef.current) return;
    const rect = heroRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    rawMouseX.set(nx);
    rawMouseY.set(ny);
  }

  return (
    <main>
      <section
        className="hero"
        id="home"
        ref={heroRef}
        onMouseMove={handleMouseMove}
      >
        <div className="hero-aurora-bg" aria-hidden="true">
          <SoftAurora
            color1={theme === "dark" ? "#36A96B" : "#238B55"}
            color2={theme === "dark" ? "#193B29" : "#C5D6C1"}
            lightMode={theme === "light"}
            opacity={theme === "dark" ? 0.26 : 0.14}
            speed={0.45}
            enableMouseInteraction={false}
            clickPulse={false}
          />
        </div>

        {/* Floating pack silhouettes */}
        <div className="hero-floats" aria-hidden="true">
          {FLOAT_PACKS.map((pack, idx) => (
            <FloatingPack
              key={pack.id}
              pack={pack}
              idx={idx}
              smoothMouseX={smoothMouseX}
              smoothMouseY={smoothMouseY}
              reduced={reduced}
            />
          ))}
        </div>

        {/* Trust badge */}
        <motion.div
          className="badge"
          role="note"
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <span className="badge-dot" aria-hidden="true">✓</span>
          Free to use · Powered by Open Food Facts
        </motion.div>

        {/* Word-by-word masked headline */}
        <h1>
          {HEADLINE_WORDS.map((word, i) => (
            <span
              key={word + i}
              style={{ display: "inline-block", overflow: "hidden", marginRight: "0.26em", verticalAlign: "bottom" }}
            >
              <motion.span
                style={{ display: "inline-block" }}
                initial={reduced ? false : { y: "105%", opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{
                  duration: reduced ? 0.1 : 0.45,
                  delay: reduced ? 0 : i * 0.055,
                  ease: [0.16, 1, 0.3, 1]
                }}
              >
                {word}
              </motion.span>
            </span>
          ))}
        </h1>

        <motion.p
          className="hero-description"
          initial={reduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: reduced ? 0 : 0.28 }}
        >
          Search any product or brand, pick the one you have, and see its
          ingredients, nutrition and a simple health rating.
        </motion.p>

        {/* Barcode with sweeping scanner line */}
        <div className="barcode-wrap" aria-hidden="true">
          <svg className="barcode-svg" width="160" height="56" viewBox="0 0 160 56">
            {[4, 9, 12, 18, 22, 25, 30, 34, 37, 43, 47, 50, 55, 59, 62, 68, 72, 77, 80, 86, 90, 93, 98, 102, 105, 111, 115, 118, 123, 127, 130, 136, 140, 145, 148, 154].map(
              (x, idx) => (
                <rect
                  key={x}
                  x={x}
                  y="4"
                  width={idx % 3 === 0 ? 3.5 : idx % 2 === 0 ? 2 : 1.2}
                  height="48"
                  rx="1"
                  fill="var(--text-primary)"
                  opacity="0.5"
                />
              )
            )}
            {!reduced && (
              <motion.rect
                x="0"
                y="0"
                width="160"
                height="3"
                rx="1.5"
                fill="var(--scanner-green)"
                style={{ filter: "drop-shadow(0 0 6px var(--scanner-green))" }}
                initial={{ y: 4, opacity: 0.7 }}
                animate={{ y: [4, 48, 4], opacity: searchFocused ? [0.75, 1, 0.75] : [0.55, 0.95, 0.55] }}
                transition={{ duration: searchFocused ? 1.1 : 2.2, repeat: Infinity, ease: "easeInOut" }}
              />
            )}
          </svg>
        </div>

        {/* Search Form */}
        <motion.form
          className={`search-form${searchFocused ? " is-focused" : ""}`}
          id="searchForm"
          role="search"
          onSubmit={handleSubmit}
          initial={reduced ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: reduced ? 0 : 0.34, ease: [0.16, 1, 0.3, 1] }}
        >
          <span className="search-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <circle cx="10.8" cy="10.8" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
          </span>

          <input
            type="search"
            id="searchInput"
            value={query}
            onChange={(e) => { setQuery(e.target.value); if (searchError) setSearchError(""); }}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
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

          <motion.button
            type="submit"
            whileHover={reduced ? undefined : { scale: 1.03 }}
            whileTap={reduced ? undefined : { scale: 0.97 }}
          >
            Search
          </motion.button>
        </motion.form>

        <BarcodeScannerModal
          open={scannerOpen}
          onClose={handleCloseScanner}
          onDetected={handleBarcodeDetected}
        />

        {/* Empty search warning */}
        {searchError && (
          <motion.p
            className="search-error-msg"
            role="alert"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
          >
            {searchError}
          </motion.p>
        )}

        {/* Recommended products; the static links remain available if the API is offline. */}
        <div className="suggestion-area">
          <div className="suggestions" role="group" aria-label="Product suggestions">
            <span className="try-label" id="suggestionLabel">
              {recommendationState === "ready" && recommendationMode === "personalised" ? "Recommended for you" : "Try:"}
            </span>
            <div className="suggestion-list" id="suggestionList" aria-live="polite">
              {recommendationState === "loading" && Array.from({ length: 6 }, (_, idx) => (
                <span className="suggestion-skeleton" key={`skeleton-${idx}`} aria-hidden="true" />
              ))}
              {recommendationState === "ready" && recommendedProducts.map((product, idx) => {
                const why = Array.isArray(product.why) ? product.why.filter((item) => typeof item === "string") : [];
                const title = [product.name, ...why].filter(Boolean).join(" · ");
                const name = product.name.length > 28 ? product.name.slice(0, 27).trimEnd() + "…" : product.name;
                return (
                  <motion.a
                    key={product.code}
                    className="suggestion-chip product-suggestion-chip"
                    href={`/product.html?code=${encodeURIComponent(product.code)}`}
                    title={title}
                    data-product-code={product.code}
                    initial={reduced ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: reduced ? 0 : 0.25, delay: reduced ? 0 : idx * 0.035 }}
                    whileHover={reduced ? undefined : { y: -2, scale: 1.035 }}
                    whileTap={reduced ? undefined : { scale: 0.97 }}
                  >
                    <span className="product-suggestion-name">{name}</span>
                    {product.score && <NutriBadge score={product.score} estimated={Boolean(product.estimated)} />}
                  </motion.a>
                );
              })}
              {recommendationState === "fallback" && SUGGESTIONS.map((item, idx) => (
                <motion.button
                  key={item}
                  type="button"
                  className="suggestion-chip"
                  data-query={item}
                  onClick={() => goToResults(item)}
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduced ? 0 : 0.25, delay: reduced ? 0 : idx * 0.035 }}
                  whileHover={reduced ? undefined : { y: -2, scale: 1.05 }}
                  whileTap={reduced ? undefined : { scale: 0.96 }}
                >
                  {item}
                </motion.button>
              ))}
            </div>
            {recommendationState === "ready" && (
              <button
                type="button"
                className="suggestion-shuffle"
                id="shuffleBtn"
                aria-label="Show different suggestions"
                title="Show different suggestions"
                disabled={shufflePending}
                onClick={() => requestRecommendations(true)}
              >
                <span aria-hidden="true">↻</span>
              </button>
            )}
          </div>
          <p className="suggestion-reason" id="suggestionReason" hidden={!recommendationReason}>
            {recommendationReason}
          </p>
        </div>

        {/* Nutri-Score A-E chips with neighbor magnet nudge */}
        <div className="nutri-bar" role="list" aria-label="Nutri-Score grades A to E">
          {NUTRI_CHIPS.map((chip, idx) => {
            const offset =
              hoveredChip === null || reduced
                ? 0
                : idx === hoveredChip
                ? 0
                : idx < hoveredChip
                ? -4
                : 4;
            return (
              <motion.div
                key={chip.letter}
                role="listitem"
                initial={reduced ? false : { opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 20, delay: reduced ? 0 : 0.45 + idx * 0.05 }}
              >
                <motion.span
                  className={`nutri-bar-chip ${chip.cls}`}
                  title={chip.title}
                  aria-label={`Grade ${chip.letter}`}
                  onMouseEnter={() => setHoveredChip(idx)}
                  onMouseLeave={() => setHoveredChip(null)}
                  animate={{
                    y: hoveredChip === idx && !reduced ? -5 : 0,
                    x: offset,
                    scale: hoveredChip === idx && !reduced ? 1.14 : 1
                  }}
                  transition={{ type: "spring", stiffness: 320, damping: 20 }}
                >
                  {chip.letter}
                </motion.span>
              </motion.div>
            );
          })}
        </div>

        {/* How it works */}
        <section className="how-it-works" aria-labelledby="howTitle">
          <h2 className="how-title" id="howTitle">How it works</h2>
          <div className="how-steps">
            {[
              {
                num: 1,
                title: "Search",
                desc: "Type a brand or product name and see every match from our database.",
                svg: (
                  <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
                    <motion.circle
                      cx="28" cy="28" r="16" stroke="var(--primary)" strokeWidth="2.5"
                      initial={reduced ? false : { pathLength: 0 }}
                      whileInView={{ pathLength: 1 }}
                      viewport={{ once: true, amount: 0.5 }}
                      transition={{ duration: 0.7 }}
                    />
                    <motion.path
                      d="M40 40 L56 56" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round"
                      initial={reduced ? false : { pathLength: 0 }}
                      whileInView={{ pathLength: 1 }}
                      viewport={{ once: true, amount: 0.5 }}
                      transition={{ duration: 0.4, delay: 0.4 }}
                    />
                  </svg>
                )
              },
              {
                num: 2,
                title: "Read the Score",
                desc: "The Nutri-Score (A–E) gives you an instant picture of nutritional quality.",
                svg: (
                  <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
                    <motion.rect
                      x="8" y="12" width="48" height="40" rx="8" stroke="var(--primary)" strokeWidth="2.5"
                      initial={reduced ? false : { pathLength: 0 }}
                      whileInView={{ pathLength: 1 }}
                      viewport={{ once: true, amount: 0.5 }}
                      transition={{ duration: 0.7 }}
                    />
                    <rect x="18" y="22" width="12" height="20" rx="4" fill="var(--status-healthy)" />
                    <rect x="34" y="30" width="12" height="12" rx="4" fill="var(--status-moderate)" />
                    <text x="24" y="36" fontFamily="Georgia,serif" fontSize="10" fontWeight="900" fill="white" textAnchor="middle">A</text>
                  </svg>
                )
              },
              {
                num: 3,
                title: "Understand It",
                desc: "Get plain-language summaries, ingredient tags, and nutrition facts.",
                svg: (
                  <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
                    <motion.circle
                      cx="32" cy="24" r="12" stroke="var(--primary)" strokeWidth="2.5"
                      initial={reduced ? false : { pathLength: 0 }}
                      whileInView={{ pathLength: 1 }}
                      viewport={{ once: true, amount: 0.5 }}
                      transition={{ duration: 0.7 }}
                    />
                    <motion.path
                      d="M26 36 L38 36 L36 48 L28 48 Z" stroke="var(--primary)" strokeWidth="2.5" strokeLinejoin="round"
                      initial={reduced ? false : { pathLength: 0 }}
                      whileInView={{ pathLength: 1 }}
                      viewport={{ once: true, amount: 0.5 }}
                      transition={{ duration: 0.5, delay: 0.35 }}
                    />
                  </svg>
                )
              }
            ].map((step, i) => (
              <motion.div
                key={step.num}
                className="how-step"
                initial={reduced ? false : { opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.4, delay: reduced ? 0 : i * 0.1 }}
              >
                <div className="how-step-num">{step.num}</div>
                <div className="how-step-illus" aria-hidden="true">{step.svg}</div>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Counter strip */}
        <div className="counter-strip" role="list">
          <div className="counter-item" role="listitem">
            <span className="counter-num">
              <AnimatedNumber value={indexedCount !== null ? indexedCount : 23000} suffix={indexedCount !== null ? "" : "+"} />
            </span>
            <span className="counter-label">Products indexed</span>
          </div>
          <div className="counter-item" role="listitem">
            <span className="counter-num">A–E</span>
            <span className="counter-label">Score grades</span>
          </div>
          <div className="counter-item" role="listitem">
            <span className="counter-num"><AnimatedNumber value={100} suffix="% free" /></span>
            <span className="counter-label">Always</span>
          </div>
        </div>

        {/* SDG Cards with 3D hover tilt */}
        <div className="sdg-row" role="list">
          <motion.article
            className="sdg-card"
            role="listitem"
            whileHover={reduced ? undefined : { rotateX: 3, rotateY: -4, y: -4 }}
            transition={{ type: "spring", stiffness: 260, damping: 20 }}
          >
            <span className="sdg-icon" aria-hidden="true">🌱</span>
            <div>
              <h3>SDG 3 — Good Health</h3>
              <p>Helping families make informed food choices to support healthier lives.</p>
            </div>
          </motion.article>

          <motion.article
            className="sdg-card"
            role="listitem"
            whileHover={reduced ? undefined : { rotateX: 3, rotateY: 4, y: -4 }}
            transition={{ type: "spring", stiffness: 260, damping: 20 }}
          >
            <span className="sdg-icon" aria-hidden="true">♻️</span>
            <div>
              <h3>SDG 12 — Responsible Consumption</h3>
              <p>Encouraging mindful, sustainable food decisions for people and planet.</p>
            </div>
          </motion.article>
        </div>

        {/* Feature Cards */}
        <div className="features">
          <article className="feature-card">
            <div className="feature-icon" aria-hidden="true">🔍</div>
            <h2>Search by name or brand</h2>
            <p>Type a keyword and instantly see every listed product that matches.</p>
          </article>
          <article className="feature-card">
            <div className="feature-icon" aria-hidden="true">✓</div>
            <h2>Pick your product</h2>
            <p>Tap the exact product you have from the results list.</p>
          </article>
          <article className="feature-card">
            <div className="feature-icon" aria-hidden="true">✨</div>
            <h2>Understand it</h2>
            <p>Get ingredients, nutrition facts and a plain-language AI summary.</p>
          </article>
        </div>
      </section>

      <RecommendedForYou />
    </main>
  );
}
