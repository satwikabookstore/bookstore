-- Public catalog read for the storefront fallback.
-- The browser uses the Supabase anon key only. It may SELECT active products
-- and reviews that are published with customer permission. No other table is opened.

grant select on table public.products to anon, authenticated;
grant select on table public.reviews to anon, authenticated;

alter table public.products enable row level security;
alter table public.reviews enable row level security;

drop policy if exists "Public read active products" on public.products;
create policy "Public read active products"
  on public.products
  for select
  to anon, authenticated
  using (active = true);

drop policy if exists "Public read published reviews" on public.reviews;
create policy "Public read published reviews"
  on public.reviews
  for select
  to anon, authenticated
  using (published = true and permission = true);
