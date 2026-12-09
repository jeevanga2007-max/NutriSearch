# NutriSearch — Readiness Check & Feature Recommendations

> **Note:** This review reflects the current codebase (`client/` React + Vite frontend and `server/` Node/Express + MongoDB API). No syllabus or requirements PDF was found in the repository, so Course Requirements are checked against standard full-stack + SDG + GenAI lab expectations.

---

## Phase 2 — Readiness Scorecard

**Overall Verdict: READY WITH FIXES**

| # | Area | Status | Evidence & Findings |
| --- | --- | --- | --- |
| 1 | **Course requirements** | **Ready** | Full-stack MERN app (`client/` React + Vite, `server/` Express 5, MongoDB Atlas), authentication (`server/routes/auth.js`), GenAI (`server/services/aiAssessment.js`, `server/services/labelExtractor.js`, `server/services/recommendations.js`), SDG 3 & SDG 12 cards (`client/src/pages/HomePage.jsx:650-677`, `client/src/components/Footer.jsx:15`), and two-project Vercel deployment (`DEPLOY.md`). No syllabus PDF exists in the repo to check team-specific deliverables. |
| 2 | **Functionality** | **Needs work** | Core flows are implemented end to end (search, barcode scan, product detail, add product with AI label scan, signup/login/Google sign-in/forgot/reset password, profile targets, saved products, recommendations, admin moderation & inventory). **Gaps found:** (a) `toSummary()` and `toDetail()` in `server/services/productDb.js:88-122` omit `estimated: Boolean(doc.nutriscore_methodology === "nutriscore-fsa-v1")`, so the `(est.)` badge only renders on Home `Recommended` chips (`server/services/recommend.js:238`), not on search results or product detail; (b) `ProductPage.jsx` cannot be E2E-verified locally right now because Playwright's headless Chromium binary is not installed (`no playwright cache`). |
| 3 | **Security** | **Needs work** | **Strong:** `crypto.scrypt` password hashing with 16-byte random salt (`server/services/auth.js:67-79`), HMAC-SHA256 signed `HttpOnly` session cookies (`server/services/auth.js:81-109`), `SameSite=None; Secure` in cross-site Vercel production, `resetUrl` omitted when `NODE_ENV === "production"` (`server/routes/auth.js:312-314`), strict input validation, and IP rate limiting on `POST /api/products` (10/hr) and `POST /api/products/extract-label` (30/15m). No `.env` in git history. **Gaps:** `npm audit --omit=dev` reports **2 vulnerabilities** (1 moderate, 1 high) in `react-router` (`6.0.0 - 7.18.2`); `server/` lacks its own `package-lock.json` (`ENOLOCK`); forgot-password/login routes have no IP rate limiting. |
| 4 | **Data and legal** | **Needs work** | Medical disclaimer (`"Based on simple rules, as general guidance only. Not medical advice."`) is present on `ProductPage.jsx:410` and `ProfilePage.jsx:293`. `HomePage.jsx:290` states `"Powered by Open Food Facts"`. **Gaps:** No Open Food Facts **ODbL** license link/attribution in `client/src/components/Footer.jsx` or old `README.md`; no dedicated privacy notice explaining what personal data (`users` collection: name, email, hashed password, optional age/sex/height/weight/diet/allergies, `savedCodes`) is stored and why. |
| 5 | **Quality** | **Needs work** | `npm run check` passed (**37 JS files, 13 HTML pages, 5 stylesheets**). `npm test` passed (**82/82** unit & API tests using in-memory `fakeDatabase.js`). **Gaps:** `npm run test:e2e` failed all **24** browser tests because Playwright's Chromium binary is not installed; `lighthouse` CLI is not installed so Lighthouse scores could not be measured; `_removed/` (legacy HTML/data backup) still sits in the repo; `client/src/styles/index.css` is **5,386 lines** in one file. |
| 6 | **Responsiveness & accessibility** | **Ready** | `client/src/styles/index.css` defines light/dark `[data-theme="dark"]` tokens, responsive breakpoints (`900px`, `820px`, `768px`, `680px`, `640px`, `520px`, `480px`), and **18+** `@media (prefers-reduced-motion: reduce)` rules plus `useReducedMotionPref()` in `MotionPrimitives.jsx`. Semantic landmarks, `aria-live="polite"`, `role="alert"`, and `aria-pressed` are used across forms and filters. Live visual testing at `360px`/`390px`/`768px`/`1440px` could not be automated without Playwright's Chromium binary. |
| 7 | **Deployment** | **Ready** | Split `client/` (`client/vercel.json` with `/api/:path*` rewrite proxy to `https://nutri-search.vercel.app` and SPA fallback) and `server/` (`server/vercel.json` pinned to `bom1`, `app.set("trust proxy", 1)`, CORS + `SameSite=None` support). `.vercelignore` excludes `data/`, `scripts/`, `tests/`, `_removed/`, `.env*`. **Minor note:** `server/services/mongo.js:22` reads `DB_NAME` / `MONGODB_DB`, and `client/src/lib/api.js:4` reads `VITE_API_BASE` — several env vars (`DB_NAME`, `CLIENT_URL`, `COOKIE_SAMESITE`, `GEMINI_VISION_MODEL`, `VITE_API_BASE`) are missing from root `.env.example`. |
| 8 | **Documentation** | **Needs work** | `DEPLOY.md` is up to date for the two-project Vercel proxy setup, but the old `README.md` lacked an architecture diagram, Mermaid flows, ODbL license attribution, API reference table, and complete env var table (addressed in Phase 4). |

### Top 10 Fixes (Ordered by Importance)

| Rank | Fix | Why It Matters | Effort |
| --- | --- | --- | --- |
| 1 | **Add Open Food Facts ODbL attribution to `Footer.jsx` and `README.md`** | Legal requirement under the Open Database License (ODbL) for using Open Food Facts data. | 10 mins |
| 2 | **Include `estimated` flag in `toSummary()` and `toDetail()` (`server/services/productDb.js`)** | Currently `estimated: true` is only returned by `/api/products/recommended`, not `/search` or `/:code`, even though `ResultsPage.jsx` and `ProductPage.jsx` check `product.estimated`. | 15 mins |
| 3 | **Add a concise Privacy Notice on Profile / Auth pages** | Explains what personal/health-related fields (`age`, `weight`, `allergies`, `savedCodes`) are stored in MongoDB and how to delete/clear them. | 20 mins |
| 4 | **Install Playwright browser & run E2E suite (`npx playwright install chromium && npm run test:e2e`)** | Verifies all 24 responsive/theme/functional browser tests pass against the real Vite build. | 10 mins |
| 5 | **Update `.env.example` with missing variables (`DB_NAME`, `CLIENT_URL`, `COOKIE_SAMESITE`, `GEMINI_VISION_MODEL`, `VITE_API_BASE`)** | Prevents confusion when teammates or evaluators configure environment variables. | 10 mins |
| 6 | **Add IP rate limiting to `/api/auth/login` and `/api/auth/forgot-password`** | Protects against brute-force login and password-reset email spam (matching the rate limiter already in `products.js`). | 30 mins |
| 7 | **Upgrade `react-router-dom` (or evaluate v7 migration)** | Resolves the 2 `npm audit` vulnerabilities (1 moderate, 1 high) in `react-router`. | 1–2 hrs |
| 8 | **Generate `server/package-lock.json` (`npm --prefix server i --package-lock-only`)** | Enables `npm audit` and deterministic installs when Vercel builds `Root Directory: server`. | 5 mins |
| 9 | **Remove `_removed/` directory once cleanup is confirmed** | Keeps the repository tidy and avoids confusing reviewers with legacy HTML backups. | 5 mins |
| 10 | **Run Lighthouse on Home, Results, and Product pages** | Confirms Performance, Accessibility, Best Practices, and SEO metrics before viva/submission. | 20 mins |

---

## Phase 3 — Feature Recommendations

### Status of Candidate Features in the Current Codebase

Several candidate features from the review list are **already implemented** in NutriSearch:
- **Barcode scanning (camera + image + manual):** **Complete** (`client/src/components/BarcodeScannerModal.jsx`, `client/src/lib/barcode.js` using `BarcodeDetector` + `@zxing/browser` fallback).
- **Saved products stored on the server:** **Complete** (`GET/POST/DELETE /api/auth/saved` in `server/routes/auth.js`, `SavedPage.jsx`, `ProductPage.jsx`).
- **Personal warnings on the product page:** **Complete** (`POST /api/products/:code/assessment` + `buildPersonalizedView` in `server/services/personalization.js`).
- **Healthier / better alternatives:** **Complete** (`rankAlternatives` on `ProductPage.jsx` + `Better Alternatives` tab in `RecommendedForYou.jsx`).
- **GenAI plain-language explanation & Smart Label Scanner:** **Complete** (`server/services/aiAssessment.js`, `server/services/labelExtractor.js`, `SmartProductScannerModal.jsx`).
- **Admin moderation for user-added products:** **Complete** (`server/routes/admin.js`, `AdminPage.jsx`, `InventoryPage.jsx`).

### Ranked Feature Table (Next Additions)

| Rank | Feature | User Impact | Grade / Demo Impact | Effort | Risk | Dependencies | Files to Change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **Side-by-side product comparison (2–3 items)** | High — lets shoppers compare sugar, salt, protein, and Nutri-Score directly | Very High — super visual in a 2-minute viva demo | 3–4 hrs | Low (read-only over existing `GET /api/products/:code`) | None | `client/src/App.jsx`, `client/src/pages/ComparePage.jsx` (new), `ResultsPage.jsx`, `ProductPage.jsx`, `SavedPage.jsx` |
| 2 | **Share product link & "Report wrong data" button** | High — builds trust when catalog labels are outdated | High — shows real-world data quality loop with existing Admin queue | 2–3 hrs | Low | Existing `product_suggestions` / `admin.js` pattern | `client/src/pages/ProductPage.jsx`, `server/routes/products.js`, `server/routes/admin.js`, `client/src/pages/AdminPage.jsx` |
| 3 | **Search history & recently viewed products** | Medium-High — fast repeat lookups without re-typing | Medium — nice polish on Home & Results | 1.5–2 hrs | Very Low (client `localStorage`) | None | `client/src/pages/HomePage.jsx`, `client/src/pages/ProductPage.jsx`, `client/src/pages/ResultsPage.jsx` |
| 4 | **Daily intake tracker (log foods vs profile targets)** | High — turns the Profile target rings into an active daily log | High — strong SDG 3 story | 5–6 hrs | Medium (new MongoDB collection + date/timezone handling) | Requires auth + `computeTargets` shared from `ProfilePage.jsx` | `server/routes/auth.js` (or `logs.js`), `client/src/pages/ProfilePage.jsx`, `ProductPage.jsx` |
| 5 | **Admin product photo upload (Cloudinary / Vercel Blob)** | Medium — lets admins fix missing product photos without external URLs | Medium | 3–4 hrs | Medium (external storage keys & CORS) | Cloud storage SDK / env vars | `server/routes/admin.js`, `client/src/pages/InventoryPage.jsx`, `AddProductPage.jsx` |
| 6 | **Installable PWA + offline recent products** | Medium — useful in supermarkets with weak signal | Medium | 3–4 hrs | Medium (service worker caching stale API/HTML responses) | `vite-plugin-pwa` | `client/vite.config.js`, `client/index.html`, `client/public/manifest.webmanifest` |
| 7 | **Hindi & regional language support (i18n)** | High for Indian consumers | Medium — impressive if complete, awkward if half-translated | 6–8 hrs | Medium (translating all deterministic backend messages & UI) | `i18next` or translation JSON | `client/src/**`, `server/services/rating.js`, `personalization.js` |

### Top 5 Picks for the Time Left

1. **Side-by-side product comparison (2–3 products)** — ~3–4 hours
2. **Share product link + "Report wrong data" button** — ~2–3 hours
3. **Search history & recently viewed products** — ~1.5–2 hours
4. **Daily intake tracker (log servings against Profile targets)** — ~5–6 hours
5. **Product photo upload / URL preview in Add Product & Admin** — ~3–4 hours

### Implementation Outlines for Top 3 Picks

#### 1. Side-by-Side Product Comparison
- **Routes & Data:** No new backend route needed (reuse `GET /api/products/:code` in parallel via `Promise.all`, or add optional `GET /api/products/compare?codes=a,b,c` in `server/routes/products.js`).
- **Client Files:**
  - `client/src/context/CompareContext.jsx` (or `localStorage` key `nutrisearch_compare_codes`, max 3 barcodes).
  - `client/src/pages/ComparePage.jsx` + route `/compare` & `/compare.html` in `client/src/App.jsx`.
  - Add `"Compare"` toggle button on `ResultsPage.jsx` cards, `SavedPage.jsx`, and `ProductPage.jsx`.
- **Tests:** Unit test for comparison highlighting (lowest sugar/salt, highest protein/fibre per 100 g) and E2E test selecting 2 products and viewing `/compare`.

#### 2. Share Product Link & "Report Wrong Data"
- **Data Model:** New MongoDB collection `product_reports` (`{ code, field, reason, details, reportedBy, status: "open"|"resolved", createdAt }`).
- **Backend (`server/routes/products.js` & `server/routes/admin.js`):**
  - `POST /api/products/:code/report` (IP rate-limited, validates barcode, reason enum, and `details` ≤ 500 chars).
  - `GET /api/admin/reports` and `PATCH /api/admin/reports/:id` (admin-only).
- **Client (`client/src/pages/ProductPage.jsx`, `AdminPage.jsx`):**
  - `"Share"` button using `navigator.share` with `navigator.clipboard.writeText` fallback.
  - `"Report wrong data"` modal posting to `/api/products/:code/report`.
- **Tests:** API test in `tests/api/products.test.js` for validation, 404 on unknown barcode, and rate limit.

#### 3. Search History & Recently Viewed Products
- **Data Model:** Client-side `localStorage` (`nutrisearch_recent_searches` max 6 strings; `nutrisearch_recent_products` max 6 `{ code, name, brand, score, image }`).
- **Client Files:** Update `ResultsPage.jsx` (save query on successful search), `ProductPage.jsx` (record viewed product on load), and `HomePage.jsx` (render a compact `"Recently viewed"` strip + clear button).
- **Tests:** Unit test for deduplicating/capping recent items and Playwright check that visiting a product adds it to Home's recently viewed strip.

### "Do NOT Add" List

- **Full Hindi/multilingual translation right before submission:** Translating UI strings is easy, but backend deterministic summaries (`rating.js`, `personalization.js`, `recommendations.js`) and Open Food Facts `ingredients_text` are in English — partial translation looks unfinished in a viva.
- **Social features (comments, likes, user reviews):** Adds moderation, spam, and XSS risks without helping the core nutrition-label mission.
- **Collaborative filtering ML model:** Needs thousands of active user histories; the current content-based + rule-based engine in `server/services/recommend.js` and `recommendations.js` is transparent, explainable, and works on day one.
- **Native mobile wrapper (React Native / Capacitor):** Doubles build/deployment complexity when the responsive Vite web app already runs camera barcode scanning in mobile browsers over HTTPS.
