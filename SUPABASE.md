# Connect Snacelace → Supabase

Your project URL is already set in `.env` and `server/.env`:

`https://oalzrmdzlbejhaffyfsj.supabase.co`

## 1. Copy API keys

1. Supabase Dashboard → **Project Settings** (gear) → **API**
2. Copy:
   - **Project URL** (already filled)
   - **anon public** key
   - **service_role** key (secret — server only)

3. Paste into:

**Root `.env`**
```env
VITE_SUPABASE_URL=https://oalzrmdzlbejhaffyfsj.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...your-anon-key
```

**`server/.env`**
```env
SUPABASE_URL=https://oalzrmdzlbejhaffyfsj.supabase.co
SUPABASE_ANON_KEY=eyJ...your-anon-key
SUPABASE_SERVICE_ROLE_KEY=eyJ...your-service-role-key
```

Never put `service_role` in the Vite / browser env.

## 2. Run the SQL migrations

1. Dashboard → **SQL Editor** → **New query**
2. Open `supabase/migrations/000_run_all.sql` from this repo, paste all of it, click **Run**
   - Or run `001_admin_store.sql` then `002_reviews.sql` in that order
3. Confirm tables exist: **Table Editor** → `products`, `orders`, `order_items`, `admins`, `reviews`
4. Confirm Storage buckets: **Storage** → `product-images`, `review-images`

## 3. Create your admin login

1. **Authentication** → **Users** → **Add user**
   - Email + password (this is what you use on `/admin/login`)
2. Copy the user’s **UUID**
3. SQL Editor:

```sql
insert into public.admins (user_id)
values ('PASTE-USER-UUID-HERE');
```

## 4. Restart apps

```bash
# terminal 1
cd server && npm run dev

# terminal 2 (repo root)
bun run dev
```

Check `http://localhost:5000/api/health` — you should see `"supabase": true`.

## 5. Smoke test

1. `/admin/login` with the Auth user email/password (not the old `snacelace-dev-admin` token)
2. **Products** — list should come from Supabase (seeded by migration)
3. Checkout a test order → row appears in **Orders**
4. **Reviews** — publish a review → homepage **On you** updates

## Notes

- While keys are empty, the API still uses local JSON under `server/data/` so the store keeps working.
- After Supabase is connected, local JSON is no longer the source of truth for products/orders/reviews.
- Keep `RAZORPAY_TEST_FLAT_PAISE=500` only while testing payments at ₹5.
