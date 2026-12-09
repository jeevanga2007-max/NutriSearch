# NutriSearch

**Know what's really in your food — search packaged food labels, check Nutri-Score & ingredient warnings, and get personalized food guidance.**

---

## Problem & UN SDG Alignment

Packaged food labels often hide high sugar, salt, saturated fat, and ultra-processed additives behind tiny nutrition tables and chemical codes (like `E102` or `E211`). NutriSearch turns raw product data into plain-language highlights, deterministic dietary checks, and healthier catalog alternatives.

- **SDG 3 — Good Health and Well-being:** Helps shoppers spot high sugar, salt, fat, allergens, and ultra-processed ingredients before buying, and estimates personal daily reference targets.
- **SDG 12 — Responsible Consumption and Production:** Encourages informed, transparent food choices and community-contributed product label accuracy.

---

## Features

For full technical breakdowns, rules, thresholds, and sequence diagrams, see [FEATURES.md](FEATURES.md).

- **Product Search & Barcode Lookup:** Full-text MongoDB search with partial-word fallback and direct 8–14 digit barcode lookup ([server/services/productDb.js](server/services/productDb.js)).
- **Camera & Image Barcode Scanner:** Live camera scanning using the browser `BarcodeDetector` API with `@zxing/browser` fallback, image upload decoding, and manual entry ([client/src/components/BarcodeScannerModal.jsx](client/src/components/BarcodeScannerModal.jsx)).
- **Nutri-Score, Traffic-Light Highlights & NOVA Tags:** Plain-language summaries, allergen/additive flags (`WATCH_ADDITIVES`), and FSA-style Nutri-Score estimation for user-submitted products ([server/services/rating.js](server/services/rating.js), [server/services/nutriscore.js](server/services/nutriscore.js)).
- **Smart Product Label Scanner (AI OCR):** Multi-step camera/upload capture of Front Pack, Ingredients, and Nutrition tables extracted into structured fields via Google Gemini ([client/src/components/SmartProductScannerModal.jsx](client/src/components/SmartProductScannerModal.jsx), [server/services/labelExtractor.js](server/services/labelExtractor.js)).
- **Accounts, Google Sign-In & Saved Products:** Password auth (`scrypt`), HMAC-SHA256 signed `HttpOnly` session cookies, Google Identity Services sign-in, email password reset, and server-stored saved products ([server/routes/auth.js](server/routes/auth.js), [server/services/auth.js](server/services/auth.js)).
- **Personalized Profile & Daily Targets:** Optional age/sex/height/weight/activity/goal/diet/focus/allergy preferences with client-side Mifflin-St Jeor reference targets ([client/src/pages/ProfilePage.jsx](client/src/pages/ProfilePage.jsx)).
- **Personalized Food Assessment & Recommendations:** Deterministic allergen/diet/nutrient checks on product pages, content-based Home recommendations (`Popular` + `Recommended For You` tabs), and grounded Gemini AI commentary ([server/services/personalization.js](server/services/personalization.js), [server/services/recommend.js](server/services/recommend.js), [server/services/recommendations.js](server/services/recommendations.js), [server/services/aiAssessment.js](server/services/aiAssessment.js)).
- **Admin Moderation & Inventory Management:** Review queue for user-submitted products, live catalog search/edit/delete, grade statistics, and user admin management ([server/routes/admin.js](server/routes/admin.js)).
- **Light/Dark Theme & Reduced-Motion UI:** Persistent theme toggle and Framer Motion animations that respect `prefers-reduced-motion` ([client/src/context/ThemeContext.jsx](client/src/context/ThemeContext.jsx), [client/src/components/MotionPrimitives.jsx](client/src/components/MotionPrimitives.jsx)).

---

## Tech Stack

| Layer | Choice | Why |
| --- | --- | --- |
| **Frontend** | React 18 + Vite 6 + React Router 6 | Fast component-based SPA with clean routing and dev proxy. |
| **Motion & Styling** | CSS custom properties + Framer Motion + Lenis | Themeable light/dark tokens with accessible reduced-motion support. |
| **Barcode Scanning** | Native `BarcodeDetector` + `@zxing/browser` | Hardware-accelerated scanning where supported, universal fallback everywhere else. |
| **Backend** | Node.js 24 + Express 5 | Lightweight REST API that runs both locally and as a Vercel serverless function. |
| **Database** | MongoDB Atlas (`mongodb` driver v7) | Flexible document model for varied Open Food Facts nutrition/tag fields and text search. |
| **GenAI (Optional)** | Google Gemini (`@google/genai`) | Structured JSON extraction for label OCR and strictly grounded assessment phrasing. |
| **Data Import** | Python (`pandas`, `pymongo`, `python-dotenv`) | Streams and filters large Open Food Facts `.csv.gz` dumps into MongoDB. |
| **Testing** | Node `node:test`, static `parse5` checker, Playwright | Zero-dependency unit/API tests with an in-memory DB plus browser E2E checks. |

---

## Architecture

```mermaid
flowchart LR
    Browser["Browser (React + Vite UI<br/>client/)"] -->|"/api/* (Vite proxy locally /<br/>Vercel rewrite in prod)"| Express["Express 5 REST API<br/>(server/server.js)"]
    Express -->|"products, users,<br/>product_suggestions"| Atlas[("MongoDB Atlas<br/>(nutriscan)")]
    Express -->|"Optional grounded<br/>assessment & label OCR"| Gemini["Google Gemini API"]
    Express -->|"Verify OAuth JWT /<br/>Reset emails"| GoogleSMTP["Google Certs & SMTP"]
    Importer["Python Importer<br/>(scripts/import_products.py)"] -->|"Bulk load en:india<br/>from data/*.csv.gz"| Atlas
```

---

## Folder Structure

```text
FSD/
├── client/                     # React + Vite frontend (Vercel Project 2)
│   ├── src/
│   │   ├── components/         # Navbar, Footer, BarcodeScannerModal, SmartProductScannerModal, RecommendedForYou, etc.
│   │   ├── context/            # AuthContext.jsx, ThemeContext.jsx
│   │   ├── lib/                # api.js (fetch helpers, nutrition visual rules), barcode.js
│   │   ├── pages/              # Home, Results, Product, Profile, Saved, AddProduct, AuthPages, Admin, Inventory
│   │   └── styles/index.css    # Global styles, light/dark themes, responsive rules
│   ├── index.html
│   ├── package.json
│   ├── vercel.json             # /api/* proxy rewrite + SPA fallback + camera Permissions-Policy
│   └── vite.config.js          # Builds to client/dist with .html route aliases
├── server/                     # Express REST API (Vercel Project 1)
│   ├── config/popularBrands.js # Curated Indian-market brand list for cold-start suggestions
│   ├── routes/                 # products.js, auth.js, admin.js
│   ├── services/               # productDb, helpers, rating, nutriscore, auth, personalization, recommend, recommendations, aiAssessment, labelExtractor, mongo
│   ├── package.json
│   ├── server.js               # Express entry point, CORS, cookie parser, error handler
│   └── vercel.json             # bom1 region + security headers
├── scripts/import_products.py  # Streams Open Food Facts CSV.gz (India filter) into MongoDB
├── data/                       # Local Open Food Facts archive (gitignored / excluded from Vercel)
├── tests/                      # check.js, unit/*.test.js, api/*.test.js, e2e/, support/fakeDatabase.js
├── docs/readiness-and-ideas.md # Phase 2 readiness scorecard & Phase 3 feature roadmap
├── DEPLOY.md                   # Two-project Vercel + MongoDB Atlas deployment guide
├── FEATURES.md                 # Deep-dive feature documentation + Viva cheat sheet
└── package.json                # npm workspaces root scripts
```

---

## Prerequisites

- **Node.js 24.x** and **npm**
- **MongoDB Atlas** cluster (or local MongoDB instance)
- **Python 3.10+** (only if running `scripts/import_products.py` to seed the catalog)

---

## Setup & Local Run

1. **Clone and install dependencies:**
   ```bash
   git clone https://github.com/jeevanga2007-max/NutriSearch.git
   cd NutriSearch
   npm install
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example server/.env
   ```
   Edit `server/.env` and set `MONGODB_URI`, `MONGODB_DB=nutriscan`, and a 32+ character `SESSION_SECRET` (`openssl rand -hex 32`). Never commit `.env` or `server/.env`.

3. **Import product data (optional if your Atlas DB is already populated):**
   > **Warning:** `scripts/import_products.py` drops the existing `products` collection before loading. Back up existing data first.
   ```bash
   pip install pandas pymongo python-dotenv
   # Ensure data/en.openfoodfacts.org.products.csv.gz exists and .env is at repo root
   python scripts/import_products.py
   ```

4. **Start the backend and frontend (two terminals):**
   ```bash
   # Terminal 1 — Express API on http://localhost:3000
   npm start

   # Terminal 2 — Vite React UI on http://localhost:5173 (proxies /api to :3000)
   npm run dev:client
   ```
   Open **http://localhost:5173**.

---

## Environment Variables

| Variable | Purpose | Example Placeholder | Required |
| --- | --- | --- | --- |
| `MONGODB_URI` | MongoDB connection string | `mongodb+srv://<user>:<pass>@<cluster>/<db>` | **Yes** |
| `MONGODB_DB` (or `DB_NAME`) | Database name (`DB_NAME` checked first) | `nutriscan` | No (defaults to `nutriscan`) |
| `SESSION_SECRET` | HMAC-SHA256 key (≥ 32 chars) for signing session cookies | `<openssl-rand-hex-32>` | **Yes** (for auth) |
| `PORT` | Local Express server port | `3000` | No (defaults to `3000`) |
| `NODE_ENV` | `development`, `production`, or `test` | `development` | No |
| `BASE_URL` / `CLIENT_URL` | Public UI origin for password-reset links & CORS | `https://<client>.vercel.app` | No |
| `CORS_ORIGIN` | Comma-separated allowed CORS origins | `https://<client>.vercel.app` | No (allows `localhost` & `*.vercel.app` by default) |
| `COOKIE_SAMESITE` | Set `none` to force `SameSite=None` in production | `none` | No (auto-enabled on `VERCEL=1`) |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID | `<id>.apps.googleusercontent.com` | No |
| `GEMINI_API_KEY` | Google Gemini API key (server-only) | `<gemini-api-key>` | No |
| `GEMINI_MODEL` | Gemini model ID for AI assessment & recommendations | `gemini-2.5-flash` | No |
| `GEMINI_VISION_MODEL` | Optional override model for label OCR | `gemini-2.5-flash` | No |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Custom SMTP server settings for reset emails | `smtp.example.com`, `587`, `false` | No (defaults to Gmail service) |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | SMTP credentials and sender address | `<email>`, `<app-password>` | No |
| `VITE_API_BASE` | Optional UI build-time API origin (empty when using proxy) | `https://<api>.vercel.app` | No |

---

## API Reference

| Method | Path | Auth | Request | Response Summary | Error Codes |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/` | No | — | `{ app, status, endpoints }` JSON | — |
| `GET` | `/api/products/stats` | No | — | `{ totalProducts }` | `500` |
| `GET` | `/api/products/search?q=` | No | `q` (2–60 chars) | `{ query, count, products[] }` (max 24) | `400`, `500` |
| `GET` | `/api/products/recommended` | Optional | `limit` (1–12), `exclude` | `{ mode, reason, products[] }` | `400`, `500` |
| `GET` | `/api/products/recommendations` | Optional | Optional `q` | `{ authenticated, profileComplete, topMatches, goalMatches, ingredientFriendly, betterAlternatives }` | `500` |
| `GET` | `/api/products/:code` | No | 8–14 digit barcode | Product detail + `highlights`, `summary`, `nutrition` | `400`, `404`, `500` |
| `POST` | `/api/products/:code/assessment` | **Yes** | Saved preferences | `{ assessment, ai, alternatives, withheldAlternativeCount }` | `400`, `401`, `404`, `409` (`PROFILE_REQUIRED`) |
| `POST` | `/api/products` | Optional | `{ code, name, ... }` | `{ id, code, status: "pending", message }` (10/hr/IP limit) | `400`, `409`, `429` |
| `POST` | `/api/products/extract-label` | No | Base64 data URLs (`frontImage`, `ingredientsImage`, `nutritionImage`) | Structured OCR fields + confidence (30/15m/IP limit) | `400`, `413`, `422`, `429`, `503` |
| `GET` | `/api/auth/config` | No | — | `{ googleClientId }` | — |
| `POST` | `/api/auth/signup` | No | `{ name, email, password }` | `201` `{ user }` + session cookie | `400`, `409`, `500` |
| `POST` | `/api/auth/login` | No | `{ email, password }` | `{ user }` + session cookie | `401`, `500` |
| `POST` | `/api/auth/google` | No | `{ credential }` (Google JWT) | `{ user, isNewUser }` + session cookie | `401`, `409`, `500`, `503` |
| `GET` | `/api/auth/me` | **Yes** | — | `{ user }` (whitelisted fields + profile) | `401`, `500` |
| `PATCH` | `/api/auth/me` | **Yes** | `{ name?, email?, password?, profile? }` | `{ user }` | `400`, `401`, `409`, `500` |
| `POST` | `/api/auth/forgot-password` | No | `{ email }` | Reset status (`resetUrl` in non-prod only) | `400`, `404` (non-prod), `502` |
| `POST` | `/api/auth/reset-password` | No | `{ token, password }` | `{ message }` | `400`, `500` |
| `GET` | `/api/auth/saved` | **Yes** | — | `{ savedProducts[] }` | `401`, `500` |
| `POST` | `/api/auth/saved` | **Yes** | `{ code }` | `{ ok, saved: true, savedProducts[] }` | `400`, `401`, `404` |
| `DELETE` | `/api/auth/saved/:code` | **Yes** | 8–14 digit barcode | `{ ok, saved: false, savedProducts[] }` | `400`, `401` |
| `POST` | `/api/auth/logout` | No | — | `{ ok: true }` (clears cookie) | — |
| `GET` | `/api/admin/suggestions` | **Admin** | — | `{ suggestions[] }` (pending first) | `401`, `403` |
| `POST` | `/api/admin/suggestions/:id/approve` | **Admin** | Suggestion ObjectId | `{ ok: true, code, status: "approved" }` | `400`, `401`, `403`, `404`, `409` |
| `POST` | `/api/admin/suggestions/:id/reject` | **Admin** | Suggestion ObjectId | `{ ok: true, status: "rejected" }` | `400`, `401`, `403`, `404` |
| `GET` | `/api/admin/products/stats` | **Admin** | — | `{ total, gradeCounts }` | `401`, `403` |
| `GET` | `/api/admin/products` | **Admin** | `q`, `page`, `limit` | `{ products[], total, page, limit }` | `401`, `403` |
| `PATCH` | `/api/admin/products/:code` | **Admin** | Product update fields | `{ ok: true, product }` | `400`, `401`, `403`, `404` |
| `DELETE` | `/api/admin/products/:code` | **Admin** | Product barcode | `{ ok: true, deletedCode }` | `400`, `401`, `403`, `404` |
| `GET` | `/api/admin/database-report` | **Admin** | — | `{ report, live: { totalProducts, grades } }` | `401`, `403` |
| `GET` | `/api/admin/users` | **Owner** | — | `{ users[] }` | `401`, `403` |
| `PATCH` | `/api/admin/users/:id/admin` | **Owner** | `{ isAdmin: boolean }` | `{ user }` | `400`, `401`, `403`, `404` |
| `DELETE` | `/api/admin/users/:id` | **Owner** | User ObjectId | `{ ok: true, deletedId }` | `400`, `401`, `403`, `404` |

---

## Running Tests

```bash
# Static syntax, HTML id, CSS class, and secret scan
npm run check

# Unit and API tests (uses in-memory test DB; no MongoDB required)
npm test

# Browser E2E tests (requires: npx playwright install chromium)
npm run test:e2e

# All checks together
npm run test:all
```

---

## Deployment

See [DEPLOY.md](DEPLOY.md) for the complete two-project Vercel + MongoDB Atlas deployment guide (`server/` as the Express API project and `client/` as the Vite UI project with `/api/*` proxy rewrites).

---

## Screenshots

> **TODO:** Add screenshots under `docs/screenshots/` before final submission. Recommended captures (desktop + mobile, light + dark):
> - `docs/screenshots/home.png` — Home page with search bar, barcode scan button, and recommendations
> - `docs/screenshots/results.png` — Search results grid with Nutri-Score filter chips
> - `docs/screenshots/product.png` — Product detail page showing Nutri-Score, quick highlights, nutrition bars, and personalized assessment
> - `docs/screenshots/profile.png` — Profile page with daily target rings and dietary/allergy chips
> - `docs/screenshots/add-product.png` — Add Product form and Smart Label Scanner modal

---

## Data Source & License

Product catalog data is sourced from **[Open Food Facts](https://world.openfoodfacts.org/)** and made available under the **[Open Database License (ODbL v1.0)](https://opendatacommons.org/licenses/odbl/)**.

> *Product data © Open Food Facts contributors, available under the Open Database License (ODbL). Any rights in individual contents of the database are licensed under the Database Contents License.*

All nutrition highlights, Nutri-Score estimates, and personalized assessments in NutriSearch are general informational guidance based on rule-based thresholds and catalog data, **not medical advice**.

---

## Known Limitations

- Catalog coverage varies: many Open Food Facts products lack complete `ingredients_text`, `allergens`, `traces`, or `labels_tags`, so NutriSearch marks unverified fields as unknown rather than assuming safety.
- Estimated Nutri-Score (`nutriscore-fsa-v1`) is computed for user-submitted products when core nutrition fields exist, but `toSummary()` and `toDetail()` in `server/services/productDb.js` do not yet forward the `estimated` boolean flag to search results or product pages (only `/api/products/recommended` currently sends it).
- Rate limiters (`tooManyAdds`, `tooManyExtractions`) and the Google public-key cache live in process memory per serverless instance rather than a shared Redis store.
- `react-router` v6 currently triggers 2 `npm audit` advisories (1 moderate, 1 high; upstream fix is in `react-router-dom` v7).

---

## Future Work

See [docs/readiness-and-ideas.md](docs/readiness-and-ideas.md) for the full scored roadmap:
1. Side-by-side product comparison (2–3 items)
2. Shareable product links + "Report wrong data" moderation flow
3. Search history and recently viewed products
4. Daily intake tracker against Profile targets
5. Product photo upload in Add Product & Admin

---

## Team & Credits

- **[Team Member 1 Name]** — *[Role / USN]*
- **[Team Member 2 Name]** — *[Role / USN]*
- **[Team Member 3 Name]** — *[Role / USN]*
- Course: **Full Stack Development (BMSCE CSE, 3rd Semester)**
