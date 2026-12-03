# NutriSearch

NutriSearch searches its MongoDB `nutriscan.products` catalog and displays
product ingredients, nutrition facts, and highlights.

## Run the app

1. Install Node.js 24.x.
2. Install dependencies with `npm install` at the repository root (or inside `server/` and `client/`).
3. Copy `.env.example` to `server/.env` (or `.env`) and set `MONGODB_URI` and a private `SESSION_SECRET` (generate one with `openssl rand -hex 32`). Set `GOOGLE_CLIENT_ID` to enable Google sign-in. To enable AI-assisted assessment selection, set `GEMINI_API_KEY` and `GEMINI_MODEL` to an available model that supports Interactions structured output; both are server-only and optional.
4. Start the API server with `npm start` (port 3000) and the Vite frontend with `npm run dev:client` (port 5173), then open http://localhost:5173.

## Accounts and Google sign-in

Signup and login use the MongoDB `users` collection in `MONGODB_DB`. Passwords are stored as salted scrypt hashes, never as plain text. Successful login sets a signed, HTTP-only, same-site cookie that expires after seven days. Google sign-in verifies the credential signature and claims against Google's published keys; create an OAuth 2.0 Web client ID in Google Cloud Console and authorize the app's origin (for local development, `http://localhost:3000`), then put the client ID in `.env` as `GOOGLE_CLIENT_ID`.

MongoDB must be running and reachable before signup or login. Keep `.env` private; do not commit real secrets or OAuth credentials.

Product search and details use MongoDB through `services/productDb.js`; the
Open Food Facts service is not the active product route. The optional importer
in `scripts/import_products.py` loads the dataset in `data/` into MongoDB and
requires `MONGODB_URI` plus Python packages `pandas`, `pymongo`, and
`python-dotenv`. The importer drops the existing products collection before
loading, so do not run it without an intentional catalog replacement and
backup.

## Personalization and assessment

The authenticated `GET /api/auth/me` response includes only the signed-in
account's public details and saved profile. `PATCH /api/auth/me` accepts a
`profile` object with optional `age`, `sex`, `height`, `weight`,
`activityLevel`, `goal`, `diet`, `focusOn`, `allergies`, `restrictions`, and
`foodPreferences` fields. The server
validates and stores it on the account selected by the existing signed session
cookie; the browser cannot select another account.

`POST /api/products/:code/assessment` requires a signed-in account with a saved
at least one product-matching preference. The server loads the selected
product and related catalog products, applies deterministic nutrient,
diet-label, ingredient, allergen and trace checks, and returns factual reasons
plus alternatives. AI uses Google's Interactions API to generate a short
explanation grounded in selected verified reason IDs, prioritize those
reasons, and choose among server-screened product IDs. Unsupported
vocabulary/measurements, unknown reason IDs, and unsafe or medical wording
invalidate the AI output. The model cannot add product facts, change allergy
cautions, or select a conflicting/withheld product. If AI configuration or
the provider is unavailable, the deterministic assessment and alternatives
still work.

The Gemini request contains only server-generated assessment reasons and
screened candidate IDs/reasons, and uses `store: false`; it does not include
account identifiers or unnecessary profile fields. Select `GEMINI_MODEL` from
the models currently available to your Gemini API key.

Nutrition comparisons use per-100-g values when present: low sugar is at most
5 g, low fat at most 3 g, high protein at least 10 g, and low sodium at most
0.12 g sodium (or at most 0.3 g salt when sodium is absent). Values and units
are shown in the assessment. These thresholds are comparison rules, not a
medical recommendation. Missing information is treated as unknown; a possible
avoid-list match is a prominent caution, and absence of a text match is never
described as proof of safety.

Profile age, sex, height and weight are retained only for the profile form and
are not used for product matching or calorie/medical advice. Product data can
be incomplete and this feature provides general food information, not medical
advice. Existing MongoDB catalog documents will not gain category, diet-label,
allergen-tag or trace fields automatically; alternatives and assessments are
limited by the coverage of the loaded catalog.

## How recommendations work

The home page uses **content-based filtering**: it compares catalog nutrition
and product details with the signed-in user's saved food preferences. A
**rule-based recommendation** score applies the per-100-g thresholds for sugar,
salt, protein, fat, fibre, and energy, along with Nutri-Score, image, and NOVA
points. Responses include product details and short match reasons, never the
saved profile itself.

Allergy, ingredient-avoid, and compatible-diet checks are **hard filters**:
products that conflict with available catalog evidence are left out. Nutrition
matches are **soft scoring**: stronger matches add more points and make a
product more likely to appear, without making a health claim. Incomplete
ingredient information is treated conservatively when avoid-list preferences
are set.

Guests and signed-in users without usable product preferences use a **cold-start
fallback** built from Indian-market brands with a sufficiently large eligible
catalog pool. The server uses **weighted random sampling** so higher-scoring
matches are more likely while results still vary. A **diversity re-ranking**
step keeps at most one product per first-listed brand. A **novelty filter**
excludes recently shown barcodes; the shuffle control asks for a fresh set.

Future work: collaborative filtering and a hybrid recommender once saved lists exist.

## Project files

- `client/` contains the React + Vite frontend (`client/src/`, `client/index.html`, `client/vite.config.js`, `client/vercel.json`, `client/package.json`).
- `server/` contains the Express REST API (`server/server.js`, `server/routes/`, `server/services/`, `server/vercel.json`, `server/package.json`).
- `server/routes/products.js` defines product search and detail API endpoints.
- `server/services/productDb.js` queries MongoDB product records and creates normalized summaries.
- `server/services/personalization.js` contains deterministic product checks and alternative screening.
- `server/services/aiAssessment.js` calls the optional Google Gemini Interactions API and validates ID selections.
- `scripts/import_products.py` imports products from the local dataset in `data/`.
- `tests/` contains the unit, API, static-check, and Playwright E2E test suites.

Run the tests with `npm test` (and `npm run test:all` for static checks, unit/API tests, and E2E browser tests).

## Deploy on Vercel

NutriSearch is organized into separate `server/` (Express API) and `client/` (React + Vite UI) directories so you can deploy two Vercel projects from the same GitHub repository (API first with Root Directory `server`, then UI with Root Directory `client`). The UI Vercel rewrite proxies `/api/*` through the frontend origin, so leave `VITE_API_BASE` unset. Follow [DEPLOY.md](DEPLOY.md) to configure MongoDB Atlas, both Vercel projects, and optional Google sign-in, AI explanations, and reset email delivery.
