# Deploy NutriSearch on Vercel

This repository is organized with separate `server/` (Express REST API) and `client/` (React + Vite UI) directories, matching the two-project Vercel deployment workflow:

1. **API** — Root Directory `server` → e.g. `https://nutrisearch-api.vercel.app`
2. **UI** — Root Directory `client` → e.g. `https://nutrisearch-five.vercel.app`

Both connect to a **MongoDB Atlas** cloud database.

## 1. Prepare MongoDB Atlas

1. Create or choose an Atlas cluster in Mumbai (`ap-south-1`) if available near your Vercel function region (`bom1`).
2. Create a dedicated database user for this app with read/write access only to the `nutriscan` database. Do not use an Atlas administrator account.
3. In Atlas **Network Access**, add `0.0.0.0/0` so Vercel Functions can connect from changing outbound IP addresses. Protect this exposure with the dedicated, least-privilege database user and a strong password.
4. Copy the Atlas connection string. Replace its placeholders with the dedicated database username, password, and cluster address. Keep it private.
5. Ensure the `nutriscan.products` catalog is populated in Atlas. The local `data/` directory is excluded from deployment; Vercel's runtime filesystem is not a place to store the catalog.
6. Verify the database indexes in Atlas Data Explorer or `mongosh`:

   ```javascript
   use nutriscan
   db.products.createIndex({ code: 1 }, { unique: true })
   db.products.createIndex({ product_name: "text", brands: "text" })
   db.users.createIndex({ email: 1 }, { unique: true })
   db.users.createIndex({ googleId: 1 }, { unique: true, sparse: true })
   ```

## 2. Deploy the API from GitHub (Vercel project 1)

1. Ensure no real `.env` file or credentials are tracked in Git.
2. Push your branch to GitHub.
3. In Vercel Dashboard, click **Add New… → Project** and import your repository.
4. Set **Project Name** to something like `nutrisearch-api`.
5. Set **Root Directory** to `server`.
6. Framework Preset: **Express** / **Other**. Leave Build Command and Output Directory blank. Node.js is pinned to `24.x`.
7. Add these required Production environment variables:
   - `MONGODB_URI`: Atlas connection string for the dedicated database user.
   - `MONGODB_DB`: `nutriscan` (or `DB_NAME`: `nutriscan`).
   - `SESSION_SECRET`: a private random value of at least 32 characters (`openssl rand -hex 32`).
8. Optional environment variables:
   - `CORS_ORIGIN` / `CLIENT_URL`: your deployed UI URL (e.g. `https://nutrisearch.vercel.app`, no trailing slash). By default, `server/server.js` allows `*.vercel.app` and `localhost` origins with credentials.
   - `BASE_URL`: your UI origin (`https://nutrisearch.vercel.app`) for password reset links.
   - `GOOGLE_CLIENT_ID`: Google OAuth Web client ID for Google sign-in.
   - `GEMINI_API_KEY` and `GEMINI_MODEL`: enable AI-generated assessment explanations.
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`: password reset email delivery.
9. Click **Deploy** and verify the API root `/` returns JSON (`{"app":"NutriSearch API","status":"ok",...}`) and `/api/products/stats` responds cleanly. Copy the API URL (no trailing slash).

## 3. Deploy the UI from GitHub (Vercel project 2)

1. In Vercel Dashboard, click **Add New… → Project** and import the **same** GitHub repository again.
2. Set **Project Name** to something like `nutrisearch`.
3. Set **Root Directory** to `client`.
4. Framework Preset: **Vite** (`npm run build`, Output Directory `dist`).
5. Remove `VITE_API_BASE` from the UI project's environment variables. `client/vercel.json` proxies `/api/*` through the UI origin to `https://nutri-search.vercel.app`, which also keeps login cookies first-party in Safari.
6. Click **Deploy**. `client/vercel.json` proxies API calls and handles client-side route refreshes (`/results`, `/product`, `/login`, `/profile`, etc.).
7. After getting the UI URL:
   - Optionally set `CORS_ORIGIN`, `CLIENT_URL`, and `BASE_URL` on the **API** project to the UI URL and redeploy the API.
   - For Google sign-in, add the UI origin (`https://nutrisearch.vercel.app`) to **Authorized JavaScript origins** in Google Cloud Console.

## 4. Verify the public app

- Open the UI URL `/` and confirm the home page and styling load.
- Search for a product (e.g. `/results?q=maggi`) and refresh the page to verify `client/vercel.json` routing.
- Open `/api/auth/config` on the UI origin and confirm it returns JSON through the proxy.
- Sign up, log in, refresh, and check `Profile` / `Saved` to confirm the session persists in Safari and other browsers.
