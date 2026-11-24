# Razorpay online checkout

The customer checkout currently exposes Razorpay only, supporting cards, UPI, and net banking. Legacy PayPal integration notes below are retained for reference but PayPal is not offered in the storefront.

Sandbox/test-only payment stack:

- `server/` — Node.js + Express API on port **5000**
- `client/` — React + Vite checkout on port **5173** (proxies `/api` → `http://localhost:5000`)

> Assumption: this lives beside the main Satwika Book Store TanStack app. Run the **client** Vite app for this checkout (not the storefront) while testing payments, or stop the storefront if it also wants port 5173.

## Setup

```bash
# Server
cd server
cp .env.example .env
npm install
npm run dev

# Client (new terminal)
cd client
cp .env.example .env
npm install
npm run dev
```

Open **http://localhost:5173**

### Environment

**`server/.env`**

| Variable | Notes |
|----------|--------|
| `RAZORPAY_KEY_ID` | Test key id (`rzp_test_…`) |
| `RAZORPAY_KEY_SECRET` | Test key secret |
| `RAZORPAY_WEBHOOK_SECRET` | From Razorpay webhook settings |
| `PAYPAL_CLIENT_ID` | Sandbox app client id |
| `PAYPAL_CLIENT_SECRET` | Sandbox app secret |
| `PAYPAL_BASE` | `https://api-m.sandbox.paypal.com` |
| `PORT` | `5000` |

**`client/.env`**

| Variable | Notes |
|----------|--------|
| `VITE_RAZORPAY_KEY_ID` | Same as server test key id (public) |
| `VITE_PAYPAL_CLIENT_ID` | Same as server sandbox client id (public) |

Never commit `.env` files. Never put secrets in the client.

## Where to get test keys

### Razorpay (TEST mode)

1. Create an account at [https://razorpay.com](https://razorpay.com)
2. Dashboard → **Account & Settings → API Keys** → generate **Test** keys
3. Copy Key Id + Key Secret into `server/.env` and Key Id into `client/.env`

### PayPal (Sandbox)

1. [https://developer.paypal.com/dashboard](https://developer.paypal.com/dashboard)
2. **Apps & Credentials → Sandbox** → create/select an app
3. Copy Client ID + Secret into `server/.env`; Client ID into `client/.env`
4. Keep `PAYPAL_BASE=https://api-m.sandbox.paypal.com`

## Test cards / buyer accounts

### Razorpay test card

- Card: `4111 1111 1111 1111`
- Expiry: any future date  
- CVV: any 3 digits  
- OTP: use the value Razorpay shows in the test checkout (often `123456`)

More: [Razorpay test cards](https://razorpay.com/docs/payments/payments/test-card-upi-details/)

### PayPal sandbox buyer

1. Developer Dashboard → **Sandbox → Accounts**
2. Create/open a **Personal (Buyer)** account
3. In checkout, log in with that sandbox email/password when the PayPal popup appears
4. Complete payment; server only marks paid if capture `status === "COMPLETED"`

## How amounts work

- Client sends `{ cart: [{ productId, qty }] }` or `{ productId }`
- Server looks up prices in `server/products.js` and **ignores any client amount**
- Razorpay order amount = paise (`INR`)
- PayPal order amount = USD string with intent `CAPTURE`

Orders are stored in `server/data/orders.json` (JSON file module in `orders.js` — swap for Supabase later).

## Webhooks (Razorpay) locally

The webhook route is:

`POST /api/razorpay/webhook`

It verifies `x-razorpay-signature` with HMAC SHA256 using `RAZORPAY_WEBHOOK_SECRET`, and handles `payment.captured` **idempotently**.

### Expose localhost with cloudflared

```bash
cloudflared tunnel --url http://localhost:5000
```

### Or ngrok

```bash
ngrok http 5000
```

Then in Razorpay Dashboard → **Webhooks** (Test mode):

- URL: `https://<your-tunnel>/api/razorpay/webhook`
- Secret: paste into `RAZORPAY_WEBHOOK_SECRET`
- Event: `payment.captured`

## API map

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/health` | Health check |
| GET | `/api/products` | Catalog (display only) |
| POST | `/api/razorpay/order` | Create INR order (server amount) |
| POST | `/api/razorpay/verify` | Verify checkout signature |
| POST | `/api/razorpay/webhook` | Raw-body webhook |
| POST | `/api/paypal/order` | Create USD order |
| POST | `/api/paypal/capture/:orderId` | Capture; paid if COMPLETED |

## Admin dashboard

See **[ADMIN.md](./ADMIN.md)** for Supabase migration, admin user setup, product/order management, and `/admin` routes.

## Assumptions (noted)

1. Product catalog comes from Supabase (or local `server/data` fallback seed).
2. Checkout orders are stored in Supabase `orders` / `order_items` (JSON fallback when Supabase is unset).
3. CORS allows only `http://localhost:5173`.
4. PayPal uses REST Orders v2 via `axios` (not the deprecated checkout-server-sdk).
5. The `client/` app is a minimal payment playground; the main storefront + admin live in the root TanStack app.

## Go-live checklist

- [ ] Switch Razorpay to **Live** keys (`rzp_live_…`) in server + client
- [ ] Create live Razorpay webhook pointing at your production URL `/api/razorpay/webhook`
- [ ] Rotate `RAZORPAY_WEBHOOK_SECRET` for production
- [ ] Switch PayPal app to **Live** credentials
- [ ] Set `PAYPAL_BASE=https://api-m.paypal.com`
- [ ] Confirm production CORS origin (not localhost)
- [ ] Keep amount calculation server-side only
- [ ] Keep webhook + verify handlers **idempotent** (already keyed by payment id)
- [ ] Implement refunds via Razorpay/PayPal dashboards or their refund APIs
- [ ] Add persistent DB (e.g. Supabase) in place of `orders.js` JSON store
- [ ] Enable HTTPS only; never ship `KEY_SECRET` / `CLIENT_SECRET` to the browser
- [ ] Run a small real payment end-to-end before announcing checkout
