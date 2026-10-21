# Admin dashboard

Private store owner tools at `/admin` — products, orders, and revenue summary.

## Stack

- Storefront + admin UI: TanStack Start (root app, port **5173**)
- API: Express in `server/` (port **5000**)
- DB/Auth/Storage: Supabase (with **local JSON fallback** if Supabase env vars are empty)

## 1. Run the migration

1. Create a project at [supabase.com](https://supabase.com)
2. SQL Editor → paste and run `supabase/migrations/001_admin_store.sql`
3. Confirm Storage bucket `product-images` was created

## 2. Create the admin user

1. Supabase → **Authentication → Users → Add user** (email + password)
2. Copy the user’s UUID
3. SQL Editor:

```sql
insert into public.admins (user_id)
values ('YOUR-AUTH-USER-UUID');
```

Only rows in `admins` can call `/api/admin/*` or pass the dashboard guard.

## 3. Environment

**Root `.env`**

```env
VITE_RAZORPAY_KEY_ID=rzp_test_...
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

**`server/.env`**

```env
RAZORPAY_KEY_ID=...
RAZORPAY_KEY_SECRET=...
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...   # server only
PORT=5000
```

Copy from `.env.example` / `server/.env.example`.

## 4. Run locally

```bash
# terminal 1
cd server && npm run dev

# terminal 2 (repo root)
bun run dev
# or: npm run dev
```

- Store: http://localhost:5173  
- Admin: http://localhost:5173/admin/login  
- API health: http://localhost:5000/api/health  

## 5. Local admin without Supabase

If `SUPABASE_*` is empty, the API uses `server/data/*.json` and accepts:

- Login email: any (e.g. `admin@localhost`)
- Password: value of `VITE_ADMIN_DEV_TOKEN` / `ADMIN_DEV_TOKEN` (default in examples: `snacelace-dev-admin`)

## 6. Customer reviews (“On you”)

1. Run `supabase/migrations/002_reviews.sql` (after the products migration).
2. Local seed already ships 6 published reviews with real customer photos under `public/reviews/`.
3. Admin → **Reviews** (`/admin/reviews`):
   - Upload photo (or WhatsApp/Instagram screenshot)
   - Fill name, city, rating, text, optional product
   - Check **Customer gave permission** (required to publish)
   - Check **Published** to show on the homepage
4. Homepage **On you** section loads from `GET /api/reviews` and hides itself if there are zero published reviews.
5. On a **delivered** order in Admin → Orders, use **Request review (WhatsApp)** to message the customer.

## 7. Test checklist

1. Sign in at `/admin/login`
2. **Products** — add/edit a product, upload an image, toggle active
3. Shop page loads products from `/api/products` (not a hardcoded list)
4. Checkout with name/phone/email/address → Razorpay test card `4111 1111 1111 1111`
5. **Orders** — see the order, open detail drawer, change status, set tracking, export CSV
6. Dashboard cards update (total / paid / pending / revenue)
7. Homepage **On you** shows real review cards; click one for the lightbox
8. **Reviews** admin — add/edit/unpublish/delete

## Assumptions

1. Admin lives in the **root TanStack app**, not the minimal `client/` payment playground.
2. Prices are stored as **INR paise**; the storefront still shows multi-currency using a USD conversion for display.
3. Without Supabase, products/orders persist under `server/data/` (gitignored except the seed file).
4. Soft-delete: products referenced by `order_items` are set `active=false` instead of hard-deleted.
5. Razorpay `RAZORPAY_TEST_FLAT_PAISE=500` (if set) still forces a ₹5 charge for testing; remove it for real totals.
6. Service role key is used only on the Express server for checkout writes and admin uploads.
7. CORS allows `http://localhost:5173` only in development.

## Routes

| Path | Purpose |
|------|---------|
| `/admin/login` | Email + password (Supabase Auth) |
| `/admin` | Summary cards |
| `/admin/products` | CRUD + image upload |
| `/admin/orders` | List, filters, detail, status, CSV, request review |
| `/admin/reviews` | Customer gallery CRUD + publish |
