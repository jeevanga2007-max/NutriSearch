# Deploy NutriSearch on Vercel

This repository runs its existing Express API and Vite-built frontend together.
Vercel serves files in `public/` as static assets and runs the root
`server.js` Express app as one Node.js Function. No separate API service or
rewrite is required. The checked-in `vercel.json` selects Mumbai (`bom1`) and
adds basic security headers. If Vercel rejects `bom1` for your account or plan,
remove the `regions` line from `vercel.json` and redeploy; the default region
will be used.

## 1. Prepare MongoDB Atlas

1. Create or choose an Atlas cluster in Mumbai if available near your Vercel
   function region.
2. Create a dedicated database user for this app with read/write access only to
   the `nutriscan` database. Do not use an Atlas administrator account.
3. In Atlas **Network Access**, add `0.0.0.0/0` so Vercel Functions can connect
   from changing outbound IP addresses. Protect this exposure with the
   dedicated, least-privilege database user and a strong password.
4. Copy the Atlas connection string. Replace its placeholders with the
   dedicated database username, password, and cluster address. Keep it private.
5. Ensure the `nutriscan.products` catalog is populated in Atlas. The local
   `data/` directory is intentionally excluded from deployments; Vercel's
   runtime filesystem is not a place to store the catalog.
6. Before launch, verify the database indexes in Atlas Data Explorer or
   mongosh. Create these only if they do not already exist and after confirming
   existing data has no duplicate product codes or user emails:

   ```javascript
   use nutriscan
   db.products.createIndex({ code: 1 }, { unique: true })
   db.products.createIndex({ product_name: "text", brands: "text" })
   db.users.createIndex({ email: 1 }, { unique: true })
   db.users.createIndex({ googleId: 1 }, { unique: true, sparse: true })
   ```

## 2. Push and import the project

1. Review your Git changes and ensure no real `.env` file or credentials are
   tracked. `.env.example` contains placeholders only.
2. Push the project branch you want to publish to GitHub.
3. Open [vercel.com/new](https://vercel.com/new), sign in, and import
   `jeevanga2007-max/NutriSearch` (or the connected repository containing these
   changes).
4. Keep the project root as the repository root. Select the Express preset if
   Vercel detects it; set the Build Command to `npm run build`. Leave Output
   Directory blank so Vercel can detect the root Express entrypoint and serve
   the built `public/` files. Node.js is pinned to 24.x to match the local
   runtime and current Vercel support.
5. Add these required Production environment variables in the Vercel project
   settings. Add them for Preview too only if you intend to test previews with
   real data.

   - `MONGODB_URI`: Atlas connection string for the dedicated database user.
   - `MONGODB_DB`: `nutriscan`.
   - `SESSION_SECRET`: a private random value of at least 32 characters. Generate
     one locally with `openssl rand -hex 32`; paste it directly into Vercel and
     do not put it in GitHub or chat.

6. Optional environment variables:

   - `GOOGLE_CLIENT_ID`: Google OAuth Web client ID for Google sign-in.
   - `GEMINI_API_KEY` and `GEMINI_MODEL`: enable AI-generated assessment
     explanations. Both are server-only.
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and
     optionally `SMTP_FROM`: configure password reset email. SMTP is not
     configured by default. If it remains unset, production responses do not
     expose reset links and users cannot complete password reset by email.
   - `BASE_URL`: set this after the first deployment to the canonical HTTPS
     origin, such as `https://your-project.vercel.app` (no trailing slash).
   - `PORT` and `NODE_ENV` are supplied by the platform; do not add them as
     custom Vercel variables.

7. Deploy. After Vercel assigns a URL, add that URL as `BASE_URL` in the
   Production environment settings and redeploy so password reset emails use
   the correct public origin.
8. For Google sign-in, open Google Cloud Console, edit the matching OAuth 2.0
   Web client, and add the Vercel origin (for example,
   `https://your-project.vercel.app`) to **Authorized JavaScript origins**.
   Save and wait for the setting to take effect.

## 3. Verify the public app

- Open `/` and confirm the home page and styling load.
- Open `/results.html?q=maggi` and confirm the results page loads.
- Open `/product.html?code=<real-barcode>` using a barcode that exists in the
  Atlas catalog.
- Check `GET /api/products/search?q=maggi`.
- Check `GET /api/products/<real-barcode>` for a catalog item.
- Send an invalid product submission to `POST /api/products` and confirm it
  returns a validation response.
- Create an account, log in, check `GET /api/auth/me`, then log out. Confirm the
  browser stores the `nutrisearch_session` cookie with `HttpOnly`, `Secure`, and
  `SameSite=Lax` attributes.
- Check forgot-password in production mode. Its response must not include
  `resetUrl`; with SMTP configured, verify that the email link uses `BASE_URL`.
- Test Google sign-in only after configuring its client ID and authorized origin.

## Runtime notes

- Vercel's Functions have a 250 MB bundle limit. `.vercelignore` excludes the
  local catalog, import scripts, tests, dependencies, and other non-runtime
  files. `public/` remains available for CDN delivery.
- Function instances may be created or recycled independently. MongoDB
  connections are cached per warm instance with a pool size of five; the
  product-add rate limiter and Google public-key cache are in memory and are
  therefore best-effort per instance, not global across deployments.
- Database indexes are not created during requests. The importer creates a
  unique product `code` index. Ensure the existing Atlas database also has the
  unique user `email` and sparse `googleId` indexes before launch; create or
  verify indexes during database setup, not in a request handler. Text search
  falls back to substring search if no text index exists.
- Password reset works in production only when SMTP delivery is configured.
  The production API gives a generic response and never returns a reset URL.

## Roll back

In Vercel, open the project's **Deployments** page, select the last known-good
deployment, and choose **Promote to Production**. This does not roll back
database changes; back up Atlas before making schema or data changes.

## Troubleshooting

- **Atlas connection errors:** verify `MONGODB_URI`, the database username and
  password, URL-encode special characters in credentials, and confirm Atlas
  Network Access includes `0.0.0.0/0`. Check the function logs without copying
  secrets into messages.
- **Cookies do not stick:** confirm the site is accessed over HTTPS, the
  `SESSION_SECRET` is set, and `app.set("trust proxy", 1)` remains enabled.
  Clear old cookies and try again.
- **A page URL returns 404:** use the generated `.html` page URLs (for example
  `/login.html` and `/results.html`). They are emitted into `public/` by the Vite
  build. Confirm the latest build completed and the aliases exist in the
  deployment output.
- **Function timeouts:** inspect Vercel Function logs and Atlas connectivity.
  MongoDB server selection times out after five seconds. Keep the function in
  the same region as Atlas where your plan permits.
- **The product catalog is empty:** the local `data/` import archive is excluded
  from deployment. Populate the Atlas `nutriscan.products` collection before
  testing search.
- **Password reset does not send:** configure the SMTP variables and check the
  email provider's credentials and sending restrictions. SMTP credentials are
  server-only and must never use a browser-prefixed environment variable.
