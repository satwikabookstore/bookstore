# Connect Satwika Book Store to Supabase

Supabase provides the production catalog, category storage, authentication, order data, and cover-image storage. Without Supabase, the API automatically uses local JSON data for development.

## 1. Configure keys

Add the public values to the root `.env`:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Add the server credentials to `server/.env`:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

Never place the service-role key in a browser variable.

## 2. Apply migrations

For a fresh database, run `000_run_all.sql`, then `003_shiprocket.sql` through `009_online_payments_only.sql` in numeric order. If the original store database already has migrations `001`–`006`, run migrations `007`, `008`, and `009` next.

The bookstore migration:

- creates `categories` with public read policies;
- adds author, publisher, ISBN, language, page, edition, format, MRP, and featured fields to products;
- seeds the default categories and book catalog;
- deactivates legacy jewelry rows while retaining historical order references.

Confirm these tables exist: `categories`, `products`, `orders`, `order_items`, `admins`, `reviews`, and `coupons`. Confirm the `product-images` and `review-images` storage buckets are available.

## 3. Create an admin

Create a Supabase Auth user, copy the UUID, and run:

```sql
insert into public.admins (user_id)
values ('YOUR-AUTH-USER-UUID');
```

## 4. Verify

Start the API and storefront, then check:

- `GET http://localhost:5000/health` reports Supabase enabled.
- `/api/categories` returns active categories.
- `/api/products` returns the book catalog.
- `/admin/categories` can create and update a category.
- `/admin/products` can create a book in that category.
- The customer account page can register and sign in through Supabase Auth.

After Supabase is enabled, local JSON is no longer the source of truth for categories, products, orders, or reviews.
