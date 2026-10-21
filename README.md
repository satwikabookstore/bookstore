# Snacelace

Jewelry storefront (Cloudflare Workers) and Express payments API (Render or Railway).

## Local development

```sh
npm install
npm install --prefix server
```

Copy `.env.example` to `.env` and `server/.env.example` to `server/.env`. Leave `VITE_API_URL` empty so the storefront calls `/api` and Vite proxies it to port 5000.

```sh
npm run dev
npm start --prefix server
```

Storefront: http://localhost:5173  
API health: http://localhost:5000/health

## Deploy the API

Use Render or Railway. Point the service at the `server` directory.

- Build command: `npm install`
- Start command: `npm start`
- Health check path: `/health`

Set these environment variables on the host. Do not commit `server/.env`.

| Variable | Purpose |
|---|---|
| `PORT` | Provided by Render/Railway. The server reads it. |
| `ALLOWED_ORIGINS` | Comma-separated browser origins. Include `https://screenshot-to-pixel.ankit-kumar-21d.workers.dev` and `http://localhost:5173`. |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only. Never put this on Cloudflare or in any `VITE_` variable. |
| `RAZORPAY_KEY_ID` | Live key when you are ready to charge real cards |
| `RAZORPAY_KEY_SECRET` | Server only |
| `RAZORPAY_WEBHOOK_SECRET` | Server only |
| `DELHIVERY_API_TOKEN` | Server only |
| `DELHIVERY_ENV` | `production` for live labels |
| `DELHIVERY_WEBHOOK_TOKEN` | Shared secret for `POST /api/shipping/webhook` |
| `DELHIVERY_PICKUP_NAME` | Exact warehouse name, case-sensitive |

After the service is live, open `https://<your-api-host>/health` and confirm `{ "ok": true }`.

## Cloudflare build variables

The workers.dev site calls `/api/products` on itself. A 404 there means this worker build has no API host and no public Supabase key, so it cannot load the catalog.

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` on the Cloudflare worker (runtime variables are enough for `/api/products` and `/api/reviews`). Set `VITE_API_URL` as well when the Express API is deployed. Vite also inlines `VITE_*` at build time for the browser fallback, so change them and redeploy. A dashboard save without a new deployment leaves the live site unchanged.

| Build variable | Value |
|---|---|
| `VITE_API_URL` | `https://<your-api-host>` with no trailing slash. Leave empty only for local dev. |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | The anon public key only |

`VITE_RAZORPAY_KEY_ID` is the public Razorpay key if checkout should open on the live site. Do not set `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, or `DELHIVERY_API_TOKEN` on Cloudflare.

## Server host variables

On Render or Railway, set `ALLOWED_ORIGINS` to a comma-separated list that includes `https://screenshot-to-pixel.ankit-kumar-21d.workers.dev` and `http://localhost:5173`. Keep the existing secrets there too: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, Razorpay keys, and the Delhivery token. `PORT` is provided by the host.

In the Supabase SQL editor, run `supabase/migrations/005_public_catalog_read.sql`. The anon key can then read active products and published reviews when the API is down. Orders, admin, and settings stay closed.

## Commands

```sh
npm install
npm install --prefix server
npm run dev
npm start --prefix server
```

Local health check:

```sh
curl http://localhost:5000/health
```

Expect `{"ok":true}`. Then open http://localhost:5173 and confirm Featured pieces lists the necklaces. The browser console should say `Products source: API`.

After the API host is up, set the Cloudflare build variables above and redeploy the worker. Open `https://<your-api-host>/health`, then open the workers.dev site and confirm Featured pieces shows the necklaces. If the API is down, the console says `Products source: Supabase` instead.

## Production checklist

- `GET /health` on the API host returns `{ "ok": true }`
- The live homepage Featured pieces shows the necklaces
- `ALLOWED_ORIGINS` includes the workers.dev origin and `http://localhost:5173`
- `005_public_catalog_read.sql` has been applied
- Razorpay webhook: `https://<your-api-host>/api/razorpay/webhook`
- Delhivery webhook: `https://<your-api-host>/api/shipping/webhook` with `DELHIVERY_WEBHOOK_TOKEN`
- Service role key exists only on the API host

## Assumptions

- The production storefront origin is `https://screenshot-to-pixel.ankit-kumar-21d.workers.dev`.
- An empty `VITE_API_URL` keeps requests on the same origin so the Vite dev proxy still serves `/api`.
- If `ALLOWED_ORIGINS` is set, it replaces the default list. If it is unset, the server allows localhost:5173, 127.0.0.1:5173, and the workers.dev origin above.
- Browser requests with no `Origin` header (platform health checks) are allowed.
- A published review is one with `published = true` and `permission = true`.
- The public product columns are the original products table. Missing photos fall back to the images bundled in the storefront.
- The Supabase fallback runs only after `/api/products` or `/api/reviews` fails. A successful empty API response is left empty.
- Checkout, Razorpay, Delhivery, and admin request bodies are unchanged. Those calls only prefix the same paths with `VITE_API_URL`.
