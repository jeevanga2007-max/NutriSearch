# NutriSearch — Feature & Architecture Guide

## Table of Contents

1. [Glossary](#glossary)
2. [Product Search & Barcode Lookup](#1-product-search--barcode-lookup)
3. [Camera & Image Barcode Scanner](#2-camera--image-barcode-scanner)
4. [Product Detail, Traffic-Light Highlights & Estimated Nutri-Score](#3-product-detail-traffic-light-highlights--estimated-nutri-score)
5. [Add a Product & Smart Label Scanner (AI OCR)](#4-add-a-product--smart-label-scanner-ai-ocr)
6. [Accounts, Google Sign-In & Password Reset](#5-accounts-google-sign-in--password-reset)
7. [Profile Preferences & Daily Reference Targets](#6-profile-preferences--daily-reference-targets)
8. [Saved Products](#7-saved-products)
9. [Personalized Product Assessment & Alternatives](#8-personalized-product-assessment--alternatives)
10. [Home Recommendations & "Recommended For You"](#9-home-recommendations--recommended-for-you)
11. [Admin Moderation & Inventory Management](#10-admin-moderation--inventory-management)
12. [Light/Dark Theme & Reduced-Motion Animations](#11-lightdark-theme--reduced-motion-animations)
13. [Data Import Script & Automated Tests](#12-data-import-script--automated-tests)
14. [Key Sequence Diagrams](#key-sequence-diagrams)
15. [Viva Cheat Sheet (12 Examiner Questions)](#viva-cheat-sheet-12-examiner-questions)

---

## Glossary

- **Nutri-Score (A–E):** A five-letter front-of-pack nutrition grade where **A** is most nutritionally favourable and **E** is least favourable, based on energy, sugars, saturated fat, sodium/salt, fibre, and protein per 100 g/ml.
- **NOVA Group (1–4):** Food processing classification where **1** means unprocessed/minimally processed and **4** means ultra-processed food.
- **Text Index:** A MongoDB index (`product_name` and `brands`) that lets `$text` searches match whole words quickly and rank results by `textScore`.
- **HMAC-Signed Session Cookie:** NutriSearch does **not** use client-stored JWTs; instead, the server signs `{ sub: userId, exp }` using `HMAC-SHA256` (`SESSION_SECRET`) and stores it in an `HttpOnly` cookie (`nutrisearch_session`) so browser JavaScript cannot read or forge it.
- **JWT (JSON Web Token):** A signed token format used by **Google Identity Services** when sending the user's Google login credential (`credential`) to `POST /api/auth/google` for RSA-SHA256 verification.
- **Scrypt:** A memory-hard password hashing function (`node:crypto` `scrypt`) combined with a random 16-byte salt per user so raw passwords are never stored.
- **Content-Based Filtering:** Recommending products by matching product attributes (nutrients, ingredients, labels) directly against the user's saved profile preferences, without needing other users' history.
- **Efraimidis–Spirakis Weighted Sampling:** A randomized selection algorithm (`Math.pow(random, 1 / weight)`) that picks higher-scoring products more often while keeping results fresh across page loads and shuffles.
- **ODbL (Open Database License):** The open data license under which Open Food Facts publishes its food catalog.

---

## 1. Product Search & Barcode Lookup

- **Purpose:** Lets users search packaged foods by name, brand, or 8–14 digit barcode and filter results by Nutri-Score grade.
- **Status:** Complete
- **What the user sees:** A search bar on Home (`HomePage.jsx`) and Results (`ResultsPage.jsx`), suggestion chips, a skeleton loader while fetching, Nutri-Score filter chips (`All`, `Score A`–`Score E`, `Not Graded`), and product cards linking to the detail page.
- **How it works:**
  1. `HomePage.handleSubmit` (`client/src/pages/HomePage.jsx`) or `ResultsPage.handleSearch` (`client/src/pages/ResultsPage.jsx`) calls `extractBarcodeFromQuery(query)` (`client/src/lib/barcode.js`). If it matches `/^\d{8,14}$/`, it navigates straight to `/product.html?code=...`; otherwise it opens `/results.html?q=...`.
  2. `ResultsPage` calls `getFromServer("/api/products/search?q=...")` (`client/src/lib/api.js`).
  3. `GET /api/products/search` (`server/routes/products.js`) validates `q.length` (`2`–`60` chars) and calls `searchProducts(query)` (`server/services/productDb.js`).
  4. `searchProducts` first queries `products.find({ $text: { $search: query } }).sort({ score: { $meta: "textScore" } }).limit(24)`. If MongoDB returns error code `27` (missing text index) or `0` results, it falls back to a case-insensitive regex on `product_name` and `brands` (`limit(24)`).
  5. Results are shaped by `toSummary(doc)`, filtered client-side by `scoreFilter`, and rendered as cards that speculatively preload detail images on hover/focus (`toDetailImageCandidate` + `preloadImage`).
- **Data:** Reads `products` collection (`code`, `product_name`, `brands`, `quantity`, `nutriscore_grade`, `image_small_url`, `categories_en`, `categories_tags`, `ingredients_text`, `allergens*`, `traces*`, `labels_tags`, `ingredients_analysis_tags`, `sugars_100g`, `salt_100g`, `sodium_100g`, `proteins_100g`, `fat_100g`).
- **Edge cases and limits:** Queries `< 2` or `> 60` chars return `400`; products with empty `product_name` are filtered out; max 24 results per search.
- **Try it:**
  - UI: Open `/` → type `maggi` → press **Search** → click **Score D** chip.
  - CLI: `curl -s "http://localhost:3000/api/products/search?q=maggi"`
- **Tests:** `tests/api/products.test.js`, `tests/unit/barcode.test.js`, `tests/e2e/nutrisearch.spec.js`.

---

## 2. Camera & Image Barcode Scanner

- **Purpose:** Lets users scan a physical product barcode using their device camera, an uploaded photo, or manual typing.
- **Status:** Complete
- **What the user sees:** A **Scan** button in the search bar (Home, Results), on the Product page, and on Add Product. Clicking it opens `BarcodeScannerModal` with a live camera reticle, **Upload barcode image** button, and manual 8–14 digit input.
- **How it works:**
  1. `BarcodeScannerModal` (`client/src/components/BarcodeScannerModal.jsx`) checks `window.isSecureContext` and `navigator.mediaDevices.getUserMedia`.
  2. If `"BarcodeDetector" in window` supports any of `["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"]`, `startNativeDetector()` scans video frames via `requestAnimationFrame`.
  3. Otherwise, `startZxingFallback()` runs `@zxing/browser`'s `BrowserMultiFormatReader.decodeFromConstraints`.
  4. Image uploads call `decodeImageFile(file)` (native `BarcodeDetector` first, then `BrowserMultiFormatReader.decodeFromImageUrl`).
  5. Every detected code is validated with `normalizeBarcode()` (`client/src/lib/barcode.js`). On `ProductPage.jsx`, scanning fetches `/api/products/:code` inline inside the modal before navigating.
- **Data:** Client-side only; detected barcodes query `GET /api/products/:code` or fill `AddProductPage` form `code`.
- **Edge cases and limits:** Requires HTTPS or `localhost`; camera permission/hardware errors fall back gracefully to image upload and manual input; `Escape` key or backdrop click cleans up `MediaStream` tracks.
- **Try it:** Click **Scan** in the Home search bar → click **Upload barcode image** or enter `8901058000290` in the manual input.
- **Tests:** `tests/unit/barcode.test.js`.

---

## 3. Product Detail, Traffic-Light Highlights & Estimated Nutri-Score

- **Purpose:** Displays full ingredients, per-100-g nutrition bars, UK traffic-light tags, allergen/additive/NOVA warnings, and a plain-language summary.
- **Status:** Complete *(minor gap: `toSummary()` and `toDetail()` in `server/services/productDb.js` do not yet return `estimated: true` for FSA-graded products, whereas `recommend.js` does).*
- **What the user sees:** Product photo, brand, title, Nutri-Score A–E badge, **Quick highlights** box (`tag-good` / `tag-warn` pills + plain-language summary + `"Not medical advice"` note), per-100-g nutrition progress bars, and ingredient chips.
- **How it works:**
  1. `ProductPage.jsx` loads `GET /api/products/:code` -> `getProduct(code)` -> `toDetail(doc)` (`server/services/productDb.js`).
  2. `splitIngredients()` (`server/services/helpers.js`) splits on `,` and `;` outside brackets (`(...)`, `[...]`), strips `_`, and caps at `30` items.
  3. `buildNutrition()` (`server/services/helpers.js`) formats 8 per-100-g fields (`Energy`, `Fat`, `Saturated fat`, `Carbohydrates`, `Sugars`, `Fibre`, `Protein`, `Salt`) rounded to 1 decimal.
  4. `buildHighlights()` (`server/services/helpers.js`) applies UK per-100-g thresholds:
     - **Fat:** `<= 3.0 g` → `Low fat`, `> 17.5 g` → `High fat`
     - **Saturated fat:** `<= 1.5 g` → `Low saturated fat`, `> 5.0 g` → `High saturated fat`
     - **Sugars:** `<= 5.0 g` → `Low sugar`, `> 22.5 g` → `High sugar`
     - **Salt:** `<= 0.3 g` → `Low salt`, `> 1.5 g` → `High salt`
  5. `analyse()` (`server/services/rating.js`) adds allergen tags (`Contains ...`), flags any of the **10** `WATCH_ADDITIVES` (`e102`, `e104`, `e110`, `e122`, `e124`, `e129`, `e211`, `e250`, `e621`, `e951`), warns if total additives `>= 5`, tags `nova_group === 4` (`Ultra-processed`) or `1` (`Minimally processed`), and joins sentences into `summary`.
  6. For ungraded user-submitted products (or batch grading), `computeNutriScore(doc)` (`server/services/nutriscore.js`) requires `energy-kcal_100g`, `saturated-fat_100g`, `sugars_100g`, and either `salt_100g` or `sodium_100g`:
     - Converts `kcal * 4.184` to `kJ`, `salt / 2.5 * 1000` (or `sodium * 1000`) to `sodiumMg`.
     - Computes **negative points (0–40)** across energy, sugars, sat-fat, and sodium (using stricter beverage thresholds when `isLiquidProduct(doc)` is true), and **positive points** from fibre (`0–5`) + protein (`0–5`, omitted if `negativePoints >= 11`).
     - Maps `score = negativePoints - positivePoints` to grades: Solids (`<= -1` A, `<= 2` B, `<= 10` C, `<= 18` D, `> 18` E); Beverages (`water` with `0 kcal` & `0 sugar` → A, `<= 1` B, `<= 5` C, `<= 9` D, `> 9` E).
- **Data:** Reads `products` collection.
- **Edge cases and limits:** Invalid barcodes return `400`; missing products return `404` with a direct **Add this product** link; HTTP image URLs are upgraded to `https://` via `safeImage()`.
- **Try it:** `curl -s http://localhost:3000/api/products/8901058000290`
- **Tests:** `tests/unit/helpers.test.js`, `tests/unit/rating.test.js`, `tests/unit/nutriscore.test.js`, `tests/api/products.test.js`.

---

## 4. Add a Product & Smart Label Scanner (AI OCR)

- **Purpose:** Lets users submit missing products into a moderation queue, optionally autofilling fields from photos of the packaging using Gemini Vision.
- **Status:** Complete
- **What the user sees:** Form on `/add-product.html` (`AddProductPage.jsx`) with barcode scanner button, **Smart Label Scan** button (`SmartProductScannerModal.jsx`), nutrition basis selector, and per-field confidence badges (`Verified extraction`, `Needs review`, `Missing information`) after scanning.
- **How it works:**
  1. **Smart Label Scanner:** User captures or uploads up to 3 images (`front`, `ingredients`, `nutrition`), compressed to JPEG (max `1600px`, quality `0.86`) via `resizeCanvasToJpeg()`.
  2. `POST /api/products/extract-label` (`server/routes/products.js`, `12mb` JSON limit, IP rate limit `30` per `15 min`) calls `extractProductLabels()` (`server/services/labelExtractor.js`).
  3. `parseDataUrl()` validates `image/jpeg`, `image/png`, or `image/webp` up to `5 MB` each; Gemini (`gemini-2.5-flash` by default) returns structured JSON matching `EXTRACTION_SCHEMA`; `normalizeExtractedResult()` rejects blurry/wrong/incomplete images, separates `sodium_mg` from `salt_g` (deriving `salt_g = (sodium_mg / 1000) * 2.5` only when `salt_g` is absent), and returns per-field confidence (`high`, `medium`, `low`, `missing`).
  4. **Submit Product:** `POST /api/products` (IP rate limit `10` per hour) calls `suggestProduct(req.body, submittedBy)` (`server/services/productDb.js`), which runs `buildProductDoc()` + `computeNutriScore()` and inserts into `product_suggestions` with `status: "pending"`.
- **Data:** Writes to `product_suggestions` collection (checks `products` and pending `product_suggestions` for duplicate barcodes).
- **Edge cases and limits:** Duplicate barcode returns `409`; exceeding 10 adds/hr or 30 scans/15m returns `429`; missing `GEMINI_API_KEY` returns `503` for label OCR while manual submission still works.
- **Try it:** Open `/add-product.html` → fill barcode + name → **Submit**, then review in `/admin.html`.
- **Tests:** `tests/unit/labelExtractor.test.js`, `tests/api/products.test.js`, `tests/e2e/nutrisearch.spec.js`.

---

## 5. Accounts, Google Sign-In & Password Reset

- **Purpose:** Provides user registration, login, Google One-Tap/button sign-in, and token-based password reset.
- **Status:** Complete
- **What the user sees:** Split-screen auth pages (`/login.html`, `/signup.html`, `/forgot-password.html`, `/reset-password.html` in `client/src/pages/AuthPages.jsx`) with password visibility toggles and a dynamic **Continue with Google** button when `GOOGLE_CLIENT_ID` is configured.
- **How it works:**
  1. `POST /api/auth/signup` and `POST /api/auth/login` (`server/routes/auth.js`) hash/verify passwords with `hashPassword()` and `verifyPassword()` (`crypto.scrypt` with 16-byte random salt + `crypto.timingSafeEqual`, `server/services/auth.js`).
  2. `setSession(res, userId)` signs `{ sub, exp }` (7-day expiry) with `HMAC-SHA256` (`SESSION_SECRET`) and sets cookie `nutrisearch_session` (`httpOnly: true`, `sameSite: "none"` on cross-site/Vercel prod or `"lax"` otherwise, `secure: true` in prod).
  3. `POST /api/auth/google` calls `verifyGoogleCredential(token)` (`server/services/auth.js`), fetching Google's RSA public certs (`https://www.googleapis.com/oauth2/v3/certs`, cached 1 hour) and verifying `RS256` signature, `iss`, `aud === GOOGLE_CLIENT_ID`, `exp`, and `email_verified`.
  4. `POST /api/auth/forgot-password` stores `sha256(token)` + 15-minute expiry on the user doc and sends email via `nodemailer` (`sendPasswordResetEmail`). In `NODE_ENV === "production"`, it always returns a generic message and never exposes `resetUrl`.
- **Data:** Reads/writes `users` collection (`name`, `email`, `passwordHash`, `googleId`, `authProviders`, `resetTokenHash`, `resetTokenExpiresAt`, `isAdmin`, `createdAt`).
- **Edge cases and limits:** Duplicate email returns `409`; Google-only accounts trying password login receive a prompt to use Google sign-in; expired/reused reset tokens return `400`.
- **Try it:** Open `/signup.html` → create an account → open `/profile.html` → refresh to verify session cookie persistence.
- **Tests:** `tests/api/auth.test.js`, `tests/e2e/nutrisearch.spec.js`.

---

## 6. Profile Preferences & Daily Reference Targets

- **Purpose:** Lets signed-in users store optional dietary, allergy, and nutrition preferences and view estimated daily reference targets.
- **Status:** Complete
- **What the user sees:** Four animated SVG target rings (`Calories`, `Protein`, `Sugar`, `Sodium`), personal measurement inputs (`age`, `sex`, `height`, `weight`), single-select chips (`activityLevel`, `goal`, `diet`), multi-select chips (`focusOn`, `restrictions`, `allergies`, `foodPreferences`), and account update fields.
- **How it works:**
  1. `ProfilePage.jsx` fetches `GET /api/auth/me` and computes daily targets client-side in `computeTargets(p)`:
     - Defaults when age/weight/height are missing: `2000 kcal`, `50 g` protein, `30 g` sugar, `2.3 g` sodium.
     - **BMR (Mifflin-St Jeor):** `10 * weight + 6.25 * height - 5 * age + (sex === "Male" ? 5 : -161)`.
     - **Activity multiplier:** `Very active: 1.725`, `Moderately active: 1.55`, `Lightly active: 1.375`, default `1.2`.
     - **Goal adjustment:** `Lose weight` → `max(1200, calories - 400)`; `Build muscle` → `calories + 250`.
     - **Protein:** `round(weight * (Build muscle ? 1.6 : 1.0))` g; **Sugar:** `round((calories * 0.05) / 4)` g; **Sodium:** `1.5 g` if `"Low sodium"` selected, else `2.3 g`.
  2. Submitting saves via `PATCH /api/auth/me` → `sanitizeProfile()` (`server/routes/auth.js`), which validates enums, ranges, and list caps (`focusOn` ≤ 5, `allergies` ≤ 20, `restrictions` ≤ 10, `foodPreferences` ≤ 15).
- **Data:** Updates `users.profile` in MongoDB. Note: `age`, `sex`, `height`, `weight` are used only for client-side target rings and are **not** sent to Gemini or used in product matching.
- **Edge cases and limits:** Unauthenticated visits redirect to `/login.html`; invalid ranges or unknown profile fields return `400`.
- **Try it:** Log in → `/profile.html` → select `Low sugar` and `Peanuts` → click **Save preferences**.
- **Tests:** `tests/api/auth.test.js`, `tests/e2e/nutrisearch.spec.js`.

---

## 7. Saved Products

- **Purpose:** Lets signed-in users bookmark products to revisit later on `/saved.html` and `/profile.html`.
- **Status:** Complete
- **What the user sees:** **Save Product** / **Saved ✓** button on `ProductPage.jsx`, a **Saved** link in `Navbar.jsx`, and a grid of saved product cards with **Remove** buttons on `SavedPage.jsx` and `ProfilePage.jsx`.
- **How it works:**
  1. `AuthContext.jsx` loads `GET /api/auth/saved` on login/session restore.
  2. Clicking **Save Product** calls `saveProduct(code)` → `POST /api/auth/saved` (`server/routes/auth.js`), which verifies the product exists in `products`, prepends `code` (deduplicated, capped at `100` codes) to `users.savedCodes`, and returns resolved product summaries (`resolveSavedProducts`).
  3. Clicking **Remove** calls `removeSavedProduct(code)` → `DELETE /api/auth/saved/:code`.
- **Data:** Reads/writes `users.savedCodes` (array of barcode strings) and reads `products`.
- **Edge cases and limits:** Guests clicking **Save Product** see `"Please log in to save products."` with a login link; max `100` saved barcodes per user.
- **Try it:** Log in → open any product → click **Save Product** → open `/saved.html`.
- **Tests:** `tests/e2e/nutrisearch.spec.js`.

---

## 8. Personalized Product Assessment & Alternatives

- **Purpose:** Evaluates a product against the signed-in user's allergies, diet, and nutrition focus areas, explains matches/conflicts, and suggests safer category alternatives.
- **Status:** Complete
- **What the user sees:** **Your Personalized Food Assessment** card on `ProductPage.jsx` showing an overall compatibility badge (`Good Match`, `Partial Match`, `Poor Match`, `Insufficient Information`), optional grounded AI note, per-preference comparison rows, key observations, recommendation text, and up to 3 **Similar options** cards.
- **How it works:**
  1. `ProductPage.jsx` calls `POST /api/products/:code/assessment`.
  2. `server/routes/products.js` loads `product` (`getProduct`), up to `40` category peers (`getSimilarProducts`), and runs `assessProduct(product, user.profile)` (`server/services/personalization.js`).
  3. **Deterministic rules (`personalization.js`):**
     - **Allergies:** Expands `ALIASES` (e.g., `peanut` → `groundnut`, `arachis`; `dairy` → `milk`, `casein`, `whey`, `lactose`, `butter`, `cream`, `cheese`, `ghee`) across `ingredientsText`, `allergens`, `allergenTags`, `traces`, `traceTags`. Missing fields trigger `allergy-data-incomplete`; no match still warns that absence of text does not prove safety.
     - **Focus thresholds (per 100 g):** `Low sugar` `<= 5 g`, `Low sodium` `<= 0.12 g` sodium (or `<= 0.3 g` salt proxy), `High protein` `>= 10 g`, `Low fat` `<= 3 g`.
     - **Alternatives (`rankAlternatives`):** Excludes any candidate with allergy/diet conflict or incomplete allergy/diet evidence when avoid/diet preferences are set.
  4. **Grounded AI (`aiAssessment.js`):** Sends only deterministic `reasons` and screened `candidates` (`store: false`, no user IDs) to `client.interactions.create()`. `validateExplanation()` rejects any digit, unsafe/medical word (`safe`, `healthy`, `cure`, `diagnos`, etc.), or word outside `NEUTRAL_WORDS` + supplied reason words, falling back cleanly if AI is disabled or fails.
  5. `buildPersonalizedView()` formats structured UI sections.
- **Data:** Reads `products` and `users.profile`.
- **Edge cases and limits:** `401` if logged out; `409` (`PROFILE_REQUIRED`) if no product-matching preferences are saved.
- **Try it:** Log in with saved preferences → open `/product.html?code=8901058000290`.
- **Tests:** `tests/api/personalization.test.js`, `tests/api/aiAssessment.test.js`, `tests/api/auth.test.js`.

---

## 9. Home Recommendations & "Recommended For You"

- **Purpose:** Surfaces varied popular or personalized product chips in the Home hero and a 4-tab explainable recommendation section below the fold.
- **Status:** Complete
- **What the user sees:**
  1. **Hero Suggestion Chips (`HomePage.jsx`):** 6 product chips (`Try:` for guests, `Recommended for you` when signed in with preferences) plus a **↻ Shuffle** button.
  2. **Recommended For You (`RecommendedForYou.jsx`):** Tabs for `Top Matches`, `Based on Your Goals`, `Ingredient-Friendly`, and `Better Alternatives` with `Suitability: XX/100` pills and explanations.
- **How it works:**
  1. **Hero Chips (`GET /api/products/recommended` → `server/services/recommend.js`):**
     - `buildCandidatePipeline()` samples up to `300` products with valid barcodes, images, energy/sugar/salt, hard-filtering out `allergies`/`restrictions` in MongoDB (`$nor`) and excluding recently shown codes (`localStorage` `nutrisearch_recent_suggestions`).
     - Guests / incomplete profiles use `POPULAR_BRANDS` (`server/config/popularBrands.js`, 33 Indian-market brands).
     - `baseScore()` awards Nutri-Score points (`a: +2, b: +1, c: 0, d: -1, e: -1`, halved if estimated), `+1` for image, `-1` for `nova_group === 4`; preference matches add `+2` (strong) or `+1` (weak).
     - `pickWeightedWithoutReplacement()` uses Efraimidis–Spirakis weighted sampling and enforces **at most 1 product per first-listed brand**.
  2. **Tabbed Section (`GET /api/products/recommendations` → `server/services/recommendations.js`):**
     - Queries up to `250` products with ingredients, runs Stage 1 hard filter (`filterEligibleProduct`), and computes weighted `suitabilityScore` (0–100): `0.30` nutritionalSuitability + `0.25` ingredientQuality + `0.20` fitnessGoalCompatibility + `0.15` dietaryCompatibility + `0.10` foodPreferencesCompatibility.
     - Optionally refines top 5 summaries via `maybeRefineWithAi()` (Gemini `generateContent`, `6s` timeout, medical-word filtered).
- **Data:** Reads `products` and `users.profile` (never returns profile fields in `/recommended`).
- **Edge cases and limits:** `/recommended` aborts after `4s` and falls back to static `SUGGESTIONS` chips (`Maggi`, `Amul`, `Oats`, `Parle-G`, `Kellogg's`); `limit` capped at `12`.
- **Try it:** `curl -s "http://localhost:3000/api/products/recommended?limit=6"`
- **Tests:** `tests/unit/recommend.test.js`, `tests/unit/recommendations.test.js`, `tests/api/recommend.test.js`.

---

## 10. Admin Moderation & Inventory Management

- **Purpose:** Lets admins approve/reject user-submitted products, edit/delete catalog products, view grade stats/database reports, and (for the owner admin) grant/revoke admin roles or delete users.
- **Status:** Complete
- **What the user sees:** An **Admin** link in the navbar (visible only when `user.isAdmin` is true) leading to `/admin.html` (`AdminPage.jsx`) for pending suggestions & user management, and `/inventory.html` (`InventoryPage.jsx`) for paginated catalog search, live Nutri-Score breakdown, and inline product editing.
- **How it works:**
  1. `requireAdmin` (`server/routes/admin.js`) checks `currentUser(req)` and `user.isAdmin` (`isDefaultAdmin` checks `jeevanmr1542001@gmail.com` or `user.isAdmin === true`).
  2. `POST /api/admin/suggestions/:id/approve` inserts the suggestion into `products` (recording `approvedBy`, `approvedAt`) and marks the suggestion `"approved"`.
  3. `/api/admin/products` supports search (`q`), pagination (`page`, `limit` ≤ 50), `PATCH` edits (`buildProductUpdate`), and `DELETE`.
  4. `requireOwnerAdmin` restricts `/api/admin/users*` to the default owner admin.
- **Data:** Reads/writes `product_suggestions`, `products`, `users`, and reads `database_reports` (`/api/admin/database-report`).
- **Edge cases and limits:** Non-admins receive `403`; owner admin cannot be demoted or deleted (`400`); duplicate barcode on approval returns `409`.
- **Try it:** Sign in as an admin → open `/admin.html` → approve a pending suggestion or open **Inventory**.
- **Tests:** `tests/api/auth.test.js`.

---

## 11. Light/Dark Theme & Reduced-Motion Animations

- **Purpose:** Provides instant light/dark theme switching without flash on load and smooth animations that respect accessibility preferences.
- **Status:** Complete
- **What the user sees:** `🌙 Dark` / `☀️ Light` toggle in `Navbar.jsx`, smooth page transitions, floating hero silhouettes, and animated progress rings.
- **How it works:**
  1. Inline script in `client/index.html` reads `localStorage.getItem("nutrisearch_theme")` (or `prefers-color-scheme`) and sets `document.documentElement.dataset.theme` before React mounts.
  2. `ThemeContext.jsx` syncs theme toggles to `localStorage` and `dataset.theme`.
  3. `MotionPrimitives.jsx` exposes `useReducedMotionPref()`, disabling parallax, barcode sweep, and spring transitions when `prefers-reduced-motion: reduce` is enabled (paired with CSS `@media (prefers-reduced-motion: reduce)` rules in `client/src/styles/index.css`).
- **Data:** `localStorage` key `nutrisearch_theme` (`"light"` | `"dark"`).
- **Edge cases and limits:** Falls back cleanly to `"light"` if `localStorage` is blocked.
- **Try it:** Click `🌙 Dark` in the navbar → reload the page → theme persists.
- **Tests:** `tests/e2e/nutrisearch.spec.js`.

---

## 12. Data Import Script & Automated Tests

- **Purpose:** Imports Open Food Facts product records for India into MongoDB and verifies static integrity, unit logic, and API routes.
- **Status:** Complete
- **What the user sees:** Developer CLI tools (`scripts/import_products.py`, `npm run check`, `npm test`, `npm run test:e2e`).
- **How it works:**
  1. `scripts/import_products.py` reads `data/en.openfoodfacts.org.products.csv.gz` in `100,000`-row chunks via `pandas`, filters `countries_tags` containing `"en:india"`, drops rows missing `code` or `product_name`, converts numeric nutrient columns, splits tag arrays, drops the existing `nutriscan.products` collection, creates a unique index on `code`, and bulk-inserts with `ordered=False`.
  2. `tests/check.js` runs `node --check` on JS files, parses HTML via `parse5` for duplicate IDs/broken local links, verifies CSS classes/assets, and scans for accidental credentials outside `.env`.
  3. `tests/support/fakeDatabase.js` provides an in-memory MongoDB mock injected via `setCollectionProvider()` (`NODE_ENV === "test"` only) so all 82 unit/API tests run offline in under 1 second.
- **Data:** `scripts/import_products.py` writes `nutriscan.products`; tests run purely in memory.
- **Edge cases and limits:** Importer is destructive (`col.drop()`). `npm run test:e2e` requires `npx playwright install chromium`.
- **Try it:** `npm run check && npm test`
- **Tests:** `tests/check.js`, `tests/unit/*.test.js`, `tests/api/*.test.js`, `tests/e2e/nutrisearch.spec.js`.

---

## Key Sequence Diagrams

### 1. Search to Product Page (with Personalized Assessment)

```mermaid
sequenceDiagram
    actor User
    participant UI as React UI (ResultsPage / ProductPage)
    participant API as Express API (/api/products)
    participant DB as MongoDB Atlas (products)
    participant AI as Gemini API (Optional)

    User->>UI: Enter "maggi" and submit
    UI->>API: GET /api/products/search?q=maggi
    API->>DB: $text search (fallback: regex on name/brands)
    DB-->>API: Up to 24 matching docs
    API-->>UI: Normalized summary list
    User->>UI: Click product card
    UI->>API: GET /api/products/:code
    API->>DB: findOne({ code })
    DB-->>API: Product document
    API-->>UI: Product detail + highlights + summary
    UI->>API: POST /api/products/:code/assessment
    API->>API: Deterministic check + rankAlternatives()
    opt GEMINI_API_KEY & GEMINI_MODEL set
        API->>AI: Grounded reason IDs + candidates (store: false)
        AI-->>API: Structured JSON (validated strictly)
    end
    API-->>UI: Assessment + compatibility + alternatives
```

### 2. Signup / Login Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as AuthPages (React)
    participant API as Express API (/api/auth)
    participant DB as MongoDB Atlas (users)

    User->>UI: Submit signup / login form
    UI->>API: POST /api/auth/signup or /login
    API->>DB: findOne({ email })
    API->>API: scrypt hash / verifyPassword()
    API->>API: Sign HMAC-SHA256 session payload
    API-->>UI: Set-Cookie: nutrisearch_session (HttpOnly) + { user }
    UI->>API: GET /api/auth/saved (with session cookie)
    API-->>UI: { savedProducts }
```

### 3. Add Product (Smart Label Scan + Admin Moderation)

```mermaid
sequenceDiagram
    actor User
    actor Admin
    participant UI as AddProductPage / SmartScanner
    participant API as Express API
    participant AI as Gemini Vision
    participant DB as MongoDB Atlas

    User->>UI: Capture Front, Ingredients, Nutrition photos
    UI->>API: POST /api/products/extract-label (compressed JPEG data URLs)
    API->>AI: generateContent (EXTRACTION_SCHEMA)
    AI-->>API: Extracted fields + confidence
    API-->>UI: Normalized fields + warnings
    User->>UI: Review fields & click Submit
    UI->>API: POST /api/products
    API->>DB: Insert into product_suggestions (status: "pending")
    API-->>UI: 201 { status: "pending" }
    Admin->>API: POST /api/admin/suggestions/:id/approve
    API->>DB: Insert into products + mark suggestion "approved"
    API-->>Admin: { ok: true, status: "approved" }
```

---

## Viva Cheat Sheet (12 Examiner Questions)

1. **Why did you choose MongoDB instead of a SQL database?**
   Open Food Facts product records are semi-structured: some products have 10+ nutrient fields, arrays of `allergens_tags`/`additives_tags`, and `ingredients_text`, while others only have a name and barcode. MongoDB's document model stores sparse fields cleanly without dozens of nullable SQL columns or join tables.

2. **Why use `HttpOnly` HMAC-signed cookies instead of storing a JWT in `localStorage`?**
   `HttpOnly` cookies cannot be read by browser JavaScript, which protects the session token from XSS attacks. Signing `{ sub, exp }` with `HMAC-SHA256` and `SESSION_SECRET` (`server/services/auth.js`) keeps session verification stateless on serverless functions while still checking the user record in MongoDB on each request.

3. **How do you prevent cross-origin cookie issues between your Vercel UI and API projects?**
   `client/vercel.json` rewrites `/api/:path*` to `https://nutri-search.vercel.app/api/:path*` so API requests are first-party on the UI domain (working even in Safari). Additionally, `server/services/auth.js` sets `SameSite=None; Secure` in Vercel production and `server/server.js` configures credentialed CORS.

4. **How are passwords stored securely?**
   `hashPassword()` in `server/services/auth.js` generates a random 16-byte salt per user and computes a 64-byte `crypto.scrypt` key, comparing hashes with `crypto.timingSafeEqual`.

5. **How does Google Sign-In work without a Google Client Secret?**
   The frontend uses Google Identity Services (`accounts.google.com/gsi/client`) to obtain a signed Google ID token (JWT), and `verifyGoogleCredential()` in `server/services/auth.js` verifies its `RS256` signature directly against Google's public JWK certs, checking `aud === GOOGLE_CLIENT_ID`, `iss`, `exp`, and `email_verified`.

6. **How does product search handle partial words or typos?**
   `searchProducts()` in `server/services/productDb.js` first tries a MongoDB `$text` search sorted by `textScore`. If the text index is missing (`error.code === 27`) or returns 0 hits, it falls back to a case-insensitive escaped regex across `product_name` and `brands`.

7. **How is the estimated Nutri-Score calculated when an official score is missing?**
   `computeNutriScore()` in `server/services/nutriscore.js` implements the FSA-style points model (`nutriscore-fsa-v1`): it sums negative points (0–40) from energy (kJ), sugars, saturated fat, and sodium (with stricter tables for liquids/beverages), subtracts positive points from fibre and protein (protein excluded if negative points ≥ 11), and maps the net score to A–E.

8. **How do you stop Gemini AI from hallucinating medical advice or wrong nutrition facts?**
   In `server/services/aiAssessment.js`, all nutrient, diet, and allergy checks are computed deterministically first. Gemini only receives verified reason IDs and pre-screened candidate IDs (`store: false`), and `validateExplanation()` rejects any response containing digits, medical/safety words (`safe`, `healthy`, `cure`, etc.), or words outside the supplied reasons.

9. **How does the Home recommendation engine work for guests vs signed-in users?**
   `server/services/recommend.js` uses content-based filtering + Efraimidis–Spirakis weighted sampling with brand diversity (max 1 item per first-listed brand) and `localStorage` novelty exclusion. Signed-in users with preferences get matched against nutrition/diet/allergy rules; guests fall back to 33 curated Indian-market `POPULAR_BRANDS`.

10. **What are the main limitations of NutriSearch right now?**
    Catalog completeness depends on Open Food Facts contributors (missing ingredients are treated conservatively as unknown, never "safe"); rate limiters are in-memory per serverless instance; and `toSummary()`/`toDetail()` in `productDb.js` do not yet expose the `estimated` Nutri-Score flag.

11. **How was the catalog data imported?**
    `scripts/import_products.py` streams `data/en.openfoodfacts.org.products.csv.gz` in 100,000-row chunks with `pandas`, keeps products tagged `en:india` with a barcode and name, drops/recreates `nutriscan.products` with a unique `code` index, and bulk-inserts with `pymongo`.

12. **What would you build next?**
    Top priorities are (1) side-by-side 2–3 product comparison, (2) a share button + "Report wrong data" queue for admins, and (3) search history & recently viewed products, followed by a daily intake tracker tied to the Profile target rings.
