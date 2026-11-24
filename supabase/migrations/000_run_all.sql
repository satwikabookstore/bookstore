-- Satwika Book Store admin schema
-- Run in Supabase SQL Editor (or via CLI): supabase db push

-- Extensions
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text not null default '',
  tagline text not null default '',
  price_paise integer not null check (price_paise >= 0),
  stock integer not null default 0 check (stock >= 0),
  category text not null default 'pendants',
  image_url text,
  finishes jsonb not null default '["gold"]'::jsonb,
  styles jsonb not null default '["Classic"]'::jsonb,
  lengths jsonb not null default '["18\""]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_active_idx on public.products (active);
create index if not exists products_category_idx on public.products (category);

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  phone text not null,
  email text not null,
  address jsonb not null default '{}'::jsonb,
  total_paise integer not null check (total_paise >= 0),
  currency text not null default 'INR',
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'failed')),
  order_status text not null default 'new'
    check (order_status in ('new', 'packed', 'shipped', 'delivered', 'cancelled')),
  razorpay_order_id text unique,
  razorpay_payment_id text,
  payment_method text default 'razorpay',
  tracking_number text,
  courier text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_payment_status_idx on public.orders (payment_status);
create index if not exists orders_order_status_idx on public.orders (order_status);
create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_phone_idx on public.orders (phone);
create index if not exists orders_email_idx on public.orders (email);

-- ---------------------------------------------------------------------------
-- Order items (name/price snapshots so soft-deleted products keep working)
-- ---------------------------------------------------------------------------
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  name_snapshot text not null,
  price_paise_snapshot integer not null check (price_paise_snapshot >= 0),
  quantity integer not null check (quantity > 0)
);

create index if not exists order_items_order_id_idx on public.order_items (order_id);

-- ---------------------------------------------------------------------------
-- Admins (only these Auth users may use /admin)
-- ---------------------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Updated_at helper
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists orders_set_updated_at on public.orders;
create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Admin helper (SECURITY DEFINER so RLS can call it)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins a where a.user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated, anon, service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.admins enable row level security;

-- Products: public may SELECT active only
drop policy if exists "Public read active products" on public.products;
create policy "Public read active products"
  on public.products for select
  to anon, authenticated
  using (active = true);

drop policy if exists "Admins manage products" on public.products;
create policy "Admins manage products"
  on public.products for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Orders: customers never read others' orders; only admins (and service role) access
drop policy if exists "Admins read orders" on public.orders;
create policy "Admins read orders"
  on public.orders for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins update orders" on public.orders;
create policy "Admins update orders"
  on public.orders for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- No insert/delete for authenticated clients — server uses service role for checkout writes
drop policy if exists "Admins read order_items" on public.order_items;
create policy "Admins read order_items"
  on public.order_items for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins read admins" on public.admins;
create policy "Admins read admins"
  on public.admins for select
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Storage bucket for product images
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

drop policy if exists "Public read product images" on storage.objects;
create policy "Public read product images"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-images');

drop policy if exists "Admins upload product images" on storage.objects;
create policy "Admins upload product images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "Admins update product images" on storage.objects;
create policy "Admins update product images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "Admins delete product images" on storage.objects;
create policy "Admins delete product images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'product-images' and public.is_admin());

-- ---------------------------------------------------------------------------
-- Seed catalog (INR paise). Replace image_url in Admin after upload.
-- ---------------------------------------------------------------------------
insert into public.products (slug, name, description, tagline, price_paise, stock, category, finishes, styles, lengths, active)
values
  (
    'snakelace',
    'Legacy necklace',
    'A sculptural omega snake necklace with a bronze-and-cream scale pattern and polished gold ends.',
    'Scale by scale, made to move with you',
    12900, 12, 'chokers',
    '["gold"]'::jsonb, '["Classic Scale"]'::jsonb, '["16\"","17\"","18\""]'::jsonb, true
  ),
  (
    'serpentine-pendant',
    'Serpentine Pendant',
    'A coiled serpent pendant on a fine chain — statement without the weight.',
    'Coiled power, quiet polish',
    8900, 20, 'pendants',
    '["gold","silver"]'::jsonb, '["Classic"]'::jsonb, '["18\""]'::jsonb, true
  ),
  (
    'herringbone-silver',
    'Herringbone Chain',
    'A fluid herringbone chain that catches light with every turn.',
    'Liquid silver light',
    6900, 25, 'chains',
    '["silver"]'::jsonb, '["Classic"]'::jsonb, '["16\"","18\""]'::jsonb, true
  ),
  (
    'twin-coil-layered',
    'Twin Coil Layered',
    'Two serpent coils layered for depth and movement.',
    'Double the coil',
    9900, 15, 'layered',
    '["gold"]'::jsonb, '["Classic"]'::jsonb, '["16–18\""]'::jsonb, true
  ),
  (
    'cobra-choker',
    'Cobra Choker',
    'A bold cobra silhouette that sits close to the collarbone.',
    'Close to the bone',
    11900, 10, 'chokers',
    '["gold"]'::jsonb, '["Classic"]'::jsonb, '["14\"","15\""]'::jsonb, true
  ),
  (
    'ouroboros-medallion',
    'Ouroboros Medallion',
    'The eternal serpent — a medallion that closes on itself.',
    'Endless form',
    10900, 14, 'pendants',
    '["gold","silver"]'::jsonb, '["Classic"]'::jsonb, '["20\""]'::jsonb, true
  ),
  (
    'serpent-lariat',
    'Serpent Lariat',
    'An adjustable Y-lariat finishing in a tiny serpent head.',
    'A whisper of a drop',
    7900, 30, 'layered',
    '["gold"]'::jsonb, '["Classic"]'::jsonb, '["Adjustable 16–20\""]'::jsonb, true
  )
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- AFTER creating your Auth user in Supabase Dashboard, run:
--   insert into public.admins (user_id)
--   values ('YOUR-AUTH-USER-UUID');
-- ---------------------------------------------------------------------------

-- Customer review gallery ("On you")
-- Run in Supabase SQL Editor after 001_admin_store.sql

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  city text not null default '',
  rating integer not null check (rating >= 1 and rating <= 5),
  body text not null,
  image_url text not null,
  product_id uuid references public.products (id) on delete set null,
  source text not null default 'website'
    check (source in ('website', 'whatsapp', 'instagram')),
  verified boolean not null default false,
  permission boolean not null default false,
  published boolean not null default false,
  review_date date not null default (current_date),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reviews_published_idx
  on public.reviews (published, permission)
  where published = true and permission = true;

create index if not exists reviews_product_id_idx on public.reviews (product_id);

drop trigger if exists reviews_set_updated_at on public.reviews;
create trigger reviews_set_updated_at
  before update on public.reviews
  for each row execute function public.set_updated_at();

alter table public.reviews enable row level security;

-- Public may only see reviews that are published AND permission-granted
drop policy if exists "Public read published reviews" on public.reviews;
create policy "Public read published reviews"
  on public.reviews for select
  to anon, authenticated
  using (published = true and permission = true);

drop policy if exists "Admins manage reviews" on public.reviews;
create policy "Admins manage reviews"
  on public.reviews for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Storage: reuse product-images or dedicated reviews bucket
insert into storage.buckets (id, name, public)
values ('review-images', 'review-images', true)
on conflict (id) do nothing;

drop policy if exists "Public read review images" on storage.objects;
create policy "Public read review images"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'review-images');

drop policy if exists "Admins upload review images" on storage.objects;
create policy "Admins upload review images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'review-images' and public.is_admin());

drop policy if exists "Admins update review images" on storage.objects;
create policy "Admins update review images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'review-images' and public.is_admin());

drop policy if exists "Admins delete review images" on storage.objects;
create policy "Admins delete review images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'review-images' and public.is_admin());

