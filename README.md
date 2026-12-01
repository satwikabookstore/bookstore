## Satwika Book Store

A full-stack book e-commerce application for Satwika Book Store. Customers can search and filter the catalog by category, save books to a wishlist, manage a cart, check out, track orders, and access an account. Store administrators can manage categories, books, orders, reviews, coupons, and store settings.

## Highlights

- Dynamic **All books** and category views backed by the API/database
- Search by title, author, publisher, ISBN, or language
- Featured, price, rating, and alphabetical sorting
- Book detail pages with metadata, availability, related titles, and quantity controls
- Persistent cart and wishlist
- Razorpay-only online checkout, Shipmozo shipment automation with manual fallback, order confirmation, and tracking
- Customer sign-in/sign-up through Supabase Auth
- Admin CRUD for categories and books, including cover uploads and stock control
- Responsive customer and admin layouts

## Stack

- TanStack Start, React 19, Vite, Tailwind CSS
- Express API in `server/`
- Supabase database, authentication, and storage
- Local JSON catalog fallback for development
- Razorpay payments and Shipmozo/manual shipping workflows

## Local development

Install dependencies:

```sh
npm install
npm install --prefix server
```

Copy `.env.example` to `.env` and `server/.env.example` to `server/.env`, then start both applications:

```sh
# terminal 1
npm start --prefix server

# terminal 2
npm run dev
```

- Storefront: http://localhost:5173
- Admin: http://localhost:5173/admin/login
- API health: http://localhost:5000/health

Leave `VITE_API_URL` empty to use `http://localhost:5000` during local development, or set it explicitly when the API runs elsewhere.

## Database setup

For a fresh database, run `000_run_all.sql` (the combined base schema), followed by `003_shiprocket.sql` through `009_online_payments_only.sql` in numeric order. For an existing legacy database that already has migrations `001`–`006`, apply:

```text
supabase/migrations/007_bookstore_catalog.sql
supabase/migrations/008_satwika_brand.sql
supabase/migrations/009_online_payments_only.sql
```

Migration `007` adds the categories table and book metadata, seeds the initial bookstore catalog, and deactivates the legacy jewelry catalog without breaking historical order references. Migration `008` applies the Satwika publisher and editorial branding to an existing seed catalog. Migration `009` disables Cash on Delivery while preserving historical order records.

Create an admin user in Supabase Authentication and add its UUID to `public.admins`:

```sql
insert into public.admins (user_id)
values ('YOUR-AUTH-USER-UUID');
```

## Environment variables

Browser-safe variables belong in the root `.env`:

```env
VITE_API_URL=http://localhost:5000
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_RAZORPAY_KEY_ID=rzp_test_...
```

Server secrets belong only in `server/.env`:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
SHIPMOZO_BASE_URL=https://shipping-api.com/app/api/v1
SHIPMOZO_PUBLIC_KEY=...
SHIPMOZO_PRIVATE_KEY=...
SHIPMOZO_WAREHOUSE_ID=...
SHIPMOZO_PICKUP_PINCODE=...
SHIPMOZO_SYNC_SECRET=...
ALLOWED_ORIGINS=http://localhost:5173
```

Do not expose the service-role, Razorpay secret, webhook secret, or shipping token through a `VITE_` variable.

## Validation

```sh
npm test
npm run build
node --test server/*.test.js
```

## Production checklist

- Apply migrations `007`, `008`, and `009` before deploying the new UI.
- Confirm `/api/products` returns books and `/api/categories` returns active categories.
- Set `VITE_API_URL` to the deployed Express API and include the storefront origin in `ALLOWED_ORIGINS`.
- Keep all secret keys on the API host only.
- Configure the Razorpay webhook at `/api/razorpay/webhook`.
- Apply the shipping migration and configure Shipmozo credentials plus warehouse ID.
- Verify an order pushes to Shipmozo after successful payment; retry from `/admin/orders` if needed.
- Schedule `GET /api/shipping/sync` with `x-shipping-sync-secret: <SHIPMOZO_SYNC_SECRET>` every few minutes to import picked, shipped, and delivered statuses.
- Verify category creation, book creation, cart, checkout, and order tracking in production.
  ok
