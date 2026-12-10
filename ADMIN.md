# Bookstore admin dashboard

The private owner dashboard lives at `/admin`. It provides category and book catalog management alongside the existing order, review, coupon, and settings tools..

## Setup

1. For a fresh database, apply `000_run_all.sql`, then migrations `003`–`008` in order. Existing installations that already have `001`–`006` must apply `007_bookstore_catalog.sql` and `008_satwika_brand.sql`.
2. Create a user under **Supabase → Authentication → Users**.
3. Add that user's UUID to the admin allowlist:.

```sql
insert into public.admins (user_id)
values ('YOUR-AUTH-USER-UUID');
```

4. Set the Supabase browser values in `.env` and the service-role credentials in `server/.env`.
5. Start the API and storefront, then sign in at http://localhost:5173/admin/login.

## Catalog workflow

1. Open **Categories** and create the customer-facing category first.
2. Set its display order and active status. Inactive categories are hidden from the storefront.
3. Open **Books** and add the title, author, ISBN, category, sale price, MRP, stock, metadata, description, and cover image.
4. Mark important titles as featured and publish them with the active toggle.
5. Confirm the new title appears under both **All books** and its assigned category.

A category currently used by books is safely hidden instead of being hard-deleted. Books referenced by historical orders are also deactivated rather than removed.

## Local mode without Supabase

If the Supabase variables are absent—or `DISABLE_SUPABASE=true` is set—the API uses JSON files under `server/data/`. The login accepts any email and the password from `VITE_ADMIN_DEV_TOKEN` / `ADMIN_DEV_TOKEN`.

## Routes

| Path | Purpose |
|---|---|
| `/admin/login` | Admin authentication |
| `/admin` | Book, category, prepaid-order, and revenue summary |
| `/admin/categories` | Category CRUD, ordering, and visibility |
| `/admin/products` | Book CRUD, cover upload, pricing, and inventory |
| `/admin/orders` | Orders, manual courier/tracking details, statuses, CSV export, review requests |
| `/admin/reviews` | Customer review moderation |
| `/admin/coupons` | Coupon management |
| `/admin/settings` | Store and checkout settings |

## Smoke test

1. Sign in at `/admin/login`.
2. Create a category and confirm it appears in the storefront filter/navigation.
3. Create a book in that category and confirm its cover, sale price, MRP, stock, and metadata.
4. Add the book to cart and complete a Razorpay test checkout.
5. Confirm the order appears in **Orders**, then update status and tracking.
6. Edit or hide the book and category and verify the storefront updates.

Prices are stored as INR paise. The service-role key must remain on the Express server and must never be placed in browser configuration.
