-- ===== migrations/001_admin_store.sql =====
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

-- ===== migrations/002_reviews.sql =====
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

-- ===== migrations/003_shiprocket.sql =====
-- Shiprocket shipping fields + expanded order statuses
-- Run in Supabase SQL Editor after 000/001/002.

-- Products: parcel dimensions (cm) and weight (grams)
alter table public.products
  add column if not exists weight_grams integer not null default 200
    check (weight_grams > 0);

alter table public.products
  add column if not exists length numeric(8,2) not null default 10
    check (length > 0);

alter table public.products
  add column if not exists breadth numeric(8,2) not null default 10
    check (breadth > 0);

alter table public.products
  add column if not exists height numeric(8,2) not null default 5
    check (height > 0);

-- Orders: shipping / AWB
alter table public.orders
  add column if not exists awb text;

alter table public.orders
  add column if not exists tracking_url text;

alter table public.orders
  add column if not exists label_url text;

alter table public.orders
  add column if not exists shipping_charge integer not null default 0
    check (shipping_charge >= 0);

alter table public.orders
  add column if not exists weight_grams integer;

alter table public.orders
  add column if not exists shiprocket_order_id text;

alter table public.orders
  add column if not exists shiprocket_shipment_id text;

alter table public.orders add column if not exists shipmozo_order_id text;
alter table public.orders add column if not exists shipmozo_reference_id text;
alter table public.orders add column if not exists lr_number text;
alter table public.orders add column if not exists courier_id integer;
alter table public.orders add column if not exists courier_cost numeric(10,2);
alter table public.orders add column if not exists pickup_date date;
alter table public.orders add column if not exists accepted_at timestamptz;
alter table public.orders add column if not exists packed_at timestamptz;

create index if not exists orders_awb_idx on public.orders (awb);

-- Expand order_status for courier lifecycle (drop old check, add new)
alter table public.orders drop constraint if exists orders_order_status_check;
alter table public.orders
  add constraint orders_order_status_check
  check (order_status in (
    'pending',
    'new',
    'waiting_to_be_packed',
    'packed',
    'waiting_to_be_picked',
    'picked',
    'shipped',
    'in_transit',
    'out_for_delivery',
    'delivered',
    'rto',
    'cancelled'
  ));

-- ===== migrations/004_cod_advance.sql =====
-- Cash on Delivery with a Razorpay advance.
-- Run in the Supabase SQL editor after 003_shiprocket.sql.

alter table public.orders add column if not exists payment_mode text not null default 'prepaid';
alter table public.orders add column if not exists advance_paise integer not null default 0;
alter table public.orders add column if not exists balance_due_paise integer not null default 0;
alter table public.orders add column if not exists cod_amount_paise integer not null default 0;
alter table public.orders add column if not exists advance_refund_status text not null default 'not_required';
alter table public.orders add column if not exists cod_status text not null default 'none';
alter table public.orders add column if not exists cod_remitted_at timestamptz;
alter table public.orders add column if not exists idempotency_key text;

alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders
  add constraint orders_payment_status_check
  check (payment_status in (
    'pending',
    'paid',
    'failed',
    'advance_pending',
    'advance_paid',
    'cod_collected_pending_remittance',
    'cod_remitted',
    'expired'
  ));

alter table public.orders drop constraint if exists orders_payment_mode_check;
alter table public.orders
  add constraint orders_payment_mode_check
  check (payment_mode in ('prepaid', 'cod_advance'));

alter table public.orders drop constraint if exists orders_advance_paise_check;
alter table public.orders
  add constraint orders_advance_paise_check check (advance_paise >= 0);

alter table public.orders drop constraint if exists orders_balance_due_paise_check;
alter table public.orders
  add constraint orders_balance_due_paise_check check (balance_due_paise >= 0);

alter table public.orders drop constraint if exists orders_cod_amount_paise_check;
alter table public.orders
  add constraint orders_cod_amount_paise_check check (cod_amount_paise >= 0);

alter table public.orders drop constraint if exists orders_advance_refund_status_check;
alter table public.orders
  add constraint orders_advance_refund_status_check
  check (advance_refund_status in ('not_required', 'refundable', 'non_refundable', 'refunded'));

alter table public.orders drop constraint if exists orders_cod_status_check;
alter table public.orders
  add constraint orders_cod_status_check
  check (cod_status in ('none', 'to_collect', 'remittance_pending', 'remitted', 'rto'));

create unique index if not exists orders_idempotency_key_idx
  on public.orders (idempotency_key)
  where idempotency_key is not null;

create index if not exists orders_cod_status_idx on public.orders (payment_mode, payment_status);

-- Admin-managed settings. Public clients may read only the COD switch and the advance.
create table if not exists public.store_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

drop trigger if exists store_settings_set_updated_at on public.store_settings;
create trigger store_settings_set_updated_at
  before update on public.store_settings
  for each row execute function public.set_updated_at();

insert into public.store_settings (key, value) values
  ('cod_enabled', 'true'::jsonb),
  ('cod_advance_paise', '10000'::jsonb),
  ('cod_max_order_paise', 'null'::jsonb),
  ('free_shipping_threshold_paise', 'null'::jsonb),
  ('cod_terms', '"I agree the advance is non-refundable if I refuse delivery"'::jsonb),
  ('cod_refund_before_ship', 'true'::jsonb),
  ('cod_refund_on_rto', 'false'::jsonb)
on conflict (key) do nothing;

alter table public.store_settings enable row level security;

drop policy if exists "Public read COD offer" on public.store_settings;
create policy "Public read COD offer"
  on public.store_settings for select
  to anon, authenticated
  using (key in ('cod_enabled', 'cod_advance_paise'));

drop policy if exists "Admins manage settings" on public.store_settings;
create policy "Admins manage settings"
  on public.store_settings for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ===== migrations/005_public_catalog_read.sql =====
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

-- ===== migrations/006_coupons.sql =====
-- Coupon codes. Run in the Supabase SQL editor.
-- Flat amounts and minimums are rupees: discount_value 500 means ₹500 off.
-- Percentage amounts are percents: discount_value 10 means 10% off the merchandise subtotal.
-- Checkout converts both to paise. Shipping is added after the discount.

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  discount_type text not null check (discount_type in ('percentage', 'flat')),
  discount_value numeric not null check (discount_value > 0),
  min_order_value numeric check (min_order_value is null or min_order_value >= 0),
  is_active boolean not null default true,
  expires_at timestamptz,
  constraint coupons_discount_shape check (
    (discount_type = 'percentage' and discount_value <= 100)
    or discount_type = 'flat'
  )
);

create unique index if not exists coupons_code_upper_idx on public.coupons (upper(code));

alter table public.coupons enable row level security;

alter table public.orders add column if not exists coupon_code text;
alter table public.orders add column if not exists discount_paise integer not null default 0;

-- Example (leave commented until you want it live):
-- insert into public.coupons (code, discount_type, discount_value, min_order_value, is_active)
-- values ('WELCOME10', 'percentage', 10, 1000, true);

-- ===== migrations/007_bookstore_catalog.sql =====
-- Convert the catalog from jewelry to an admin-managed bookstore.
-- Run after the existing migrations. Existing order/product ids remain valid.

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text not null default '',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists categories_active_sort_idx on public.categories (active, sort_order, name);

alter table public.products add column if not exists mrp_paise integer;
alter table public.products add column if not exists author text not null default '';
alter table public.products add column if not exists publisher text not null default '';
alter table public.products add column if not exists isbn text not null default '';
alter table public.products add column if not exists language text not null default 'English';
alter table public.products add column if not exists pages integer not null default 0;
alter table public.products add column if not exists edition text not null default '';
alter table public.products add column if not exists format text not null default 'Paperback';
alter table public.products add column if not exists featured boolean not null default false;

update public.products set mrp_paise = price_paise where mrp_paise is null;
alter table public.products alter column mrp_paise set not null;

drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

alter table public.categories enable row level security;
grant select on table public.categories to anon, authenticated;

drop policy if exists "Public read active categories" on public.categories;
create policy "Public read active categories"
  on public.categories for select
  to anon, authenticated
  using (active = true or public.is_admin());

drop policy if exists "Admins manage categories" on public.categories;
create policy "Admins manage categories"
  on public.categories for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

insert into public.categories (slug, name, description, active, sort_order)
values
  ('current-affairs', 'Current Affairs', 'Daily updates, annual reviews and competitive-exam current affairs.', true, 1),
  ('history', 'History', 'Indian, world and Maharashtra history for readers and aspirants.', true, 2),
  ('polity', 'Polity', 'Constitution, governance and public administration.', true, 3),
  ('economics', 'Economics', 'Indian economy, finance and development.', true, 4),
  ('geography', 'Geography', 'Physical, human and Indian geography with maps.', true, 5),
  ('competitive-exams', 'Competitive Exams', 'Practice, strategy and reference books for major exams.', true, 6)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  active = true,
  sort_order = excluded.sort_order;

-- Preserve legacy rows for past order references but remove them from the public store.
update public.products
set active = false
where slug in (
  'snakelace',
  'serpentine-pendant',
  'herringbone-silver',
  'twin-coil-layered',
  'cobra-choker',
  'ouroboros-medallion',
  'serpent-lariat'
);

insert into public.products (
  slug, name, tagline, description, price_paise, mrp_paise, stock, category,
  author, publisher, isbn, language, pages, edition, format, featured,
  finishes, styles, lengths, weight_grams, length, breadth, height, active
)
values
  (
    'current-affairs-yearbook-2027', 'Current Affairs Yearbook 2027', 'One year. Every important event.',
    'A structured month-by-month review of national and international events, government schemes, awards, sports, science and the economy, with quick-revision tables and practice questions.',
    29900, 49900, 38, 'current-affairs', 'Satwika Editorial Board', 'Satwika Publications', '9788198500101', 'English', 512, '2027 Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 720, 24, 18, 3, true
  ),
  (
    'daily-current-affairs-mcqs', 'Daily Current Affairs MCQs', 'Revise faster with 2,000 practice questions.',
    'Topic-wise current affairs questions with concise explanations, monthly revision tests and previous-exam style practice for major competitive exams.',
    23500, 39000, 25, 'current-affairs', 'Pavan Kulkarni', 'Drushtant Publications', '9788198500102', 'English', 368, '4th Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 540, 24, 18, 2.4, true
  ),
  (
    'modern-india-and-maharashtra', 'Modern India & Maharashtra', 'History, reform and movements in one volume.',
    'A clear chronological guide to modern Indian and Maharashtra history, including social reformers, freedom movements, key legislation and exam-focused summaries.',
    55500, 94000, 14, 'history', 'Samadhan Mahajan', 'SM Publications', '9788198500103', 'English', 784, '11th Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 1100, 24, 18, 4.5, true
  ),
  (
    'history-practice-question-bank', 'History Practice Question Bank', 'Practice the patterns that exams repeat.',
    'Chapter-wise objective questions covering ancient, medieval and modern India, with answer explanations and mixed mock tests.',
    24000, 40000, 31, 'history', 'Samadhan Mahajan', 'SM Publications', '9788198500104', 'English', 392, '2027 Edition', 'Paperback', false,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 590, 24, 18, 2.5, true
  ),
  (
    'indian-polity-simplified', 'Indian Polity Simplified', 'The Constitution explained without the clutter.',
    'An accessible guide to the Constitution, Parliament, judiciary, federalism, local government and constitutional bodies, supported by diagrams and chapter tests.',
    34900, 57500, 42, 'polity', 'Ananya Deshpande', 'Civic Learning House', '9788198500105', 'English', 624, '6th Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 820, 24, 18, 3.3, true
  ),
  (
    'maharashtra-polity-governance', 'Maharashtra Polity & Governance', 'State administration for MPSC aspirants.',
    'Covers Maharashtra administration, local bodies, state finance, public policy and governance with exam-oriented tables and recent updates.',
    28500, 45000, 19, 'polity', 'Rohit Patil', 'Lokseva Publications', '9788198500106', 'English', 432, '2027 Revised Edition', 'Paperback', false,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 620, 24, 18, 2.7, true
  ),
  (
    'indian-economy-essentials', 'Indian Economy Essentials', 'Concepts, data and policy—connected.',
    'Understand growth, inflation, banking, public finance, agriculture, industry and the external sector with current examples and quick revision notes.',
    32600, 54000, 22, 'economics', 'Meera Joshi', 'Insight Academic', '9788198500107', 'English', 496, '5th Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 690, 24, 18, 3, true
  ),
  (
    'geography-through-maps', 'Geography Through Maps', 'See the concept. Remember the answer.',
    'Physical and Indian geography taught through annotated maps, diagrams, climate charts and location-based practice exercises.',
    31000, 50000, 18, 'geography', 'Nikhil More', 'Atlas Study Press', '9788198500108', 'English', 448, '3rd Edition', 'Paperback', false,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 710, 28, 21, 2.4, true
  ),
  (
    'mpsc-prelims-master-guide', 'MPSC Prelims Master Guide', 'One plan, every General Studies paper.',
    'An integrated preparation guide with syllabus mapping, subject summaries, previous-year trends and ten full-length mock tests.',
    59900, 99900, 12, 'competitive-exams', 'Satwika Exam Team', 'Satwika Publications', '9788198500109', 'English', 960, '2027 Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 1400, 26, 20, 5, true
  ),
  (
    'general-studies-rapid-revision', 'General Studies Rapid Revision', 'The final 30-day revision companion.',
    'High-yield facts, one-page concept maps and mixed practice sets for the final phase before state and central competitive exams.',
    19900, 33000, 46, 'competitive-exams', 'Exam Ready Collective', 'Kailash Academic', '9788198500110', 'English', 320, '2nd Edition', 'Paperback', false,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 480, 24, 18, 2, true
  )
on conflict (slug) do nothing;

-- ===== migrations/008_satwika_brand.sql =====
-- Rebrand existing seeded catalog rows to Satwika Book Store.
-- Safe to run after 007_bookstore_catalog.sql and safe to run more than once.

update public.products
set author = 'Satwika Editorial Board',
    publisher = 'Satwika Publications'
where slug = 'current-affairs-yearbook-2027';

update public.products
set author = 'Satwika Exam Team',
    publisher = 'Satwika Publications'
where slug = 'mpsc-prelims-master-guide';

-- ===== migrations/009_online_payments_only.sql =====
-- Satwika Book Store accepts prepaid online orders only.
-- Historical COD order columns remain intact for reporting old orders.
insert into public.store_settings (key, value)
values ('cod_enabled', 'false'::jsonb)
on conflict (key) do update set value = excluded.value;


-- ===== migrations/010_customers.sql =====
-- Customer accounts (mobile OTP login), saved addresses, and order ownership.

create table if not exists public.customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text,
  name text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists customers_phone_idx on public.customers (phone) where phone is not null;

create table if not exists public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.customers (user_id) on delete cascade,
  label text,
  name text not null,
  phone text not null,
  address text not null,
  city text not null,
  state text,
  postal text not null,
  country text not null default 'India',
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists customer_addresses_user_idx on public.customer_addresses (user_id);

alter table public.orders add column if not exists customer_id uuid references auth.users (id) on delete set null;
create index if not exists orders_customer_id_idx on public.orders (customer_id);

-- Auto-create a customers row whenever someone signs up (phone OTP or otherwise).
create or replace function public.handle_new_customer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.customers (user_id, phone, email, name)
  values (new.id, nullif(new.phone, ''), nullif(new.email, ''), new.raw_user_meta_data ->> 'name')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_customer on auth.users;
create trigger on_auth_user_created_customer
  after insert on auth.users
  for each row execute function public.handle_new_customer();

-- Row level security: customers see and edit only their own data. Service role bypasses RLS.
alter table public.customers enable row level security;
alter table public.customer_addresses enable row level security;

drop policy if exists customers_select_own on public.customers;
create policy customers_select_own on public.customers for select using (auth.uid() = user_id);
drop policy if exists customers_update_own on public.customers;
create policy customers_update_own on public.customers for update using (auth.uid() = user_id);

drop policy if exists customer_addresses_all_own on public.customer_addresses;
create policy customer_addresses_all_own on public.customer_addresses
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists orders_select_own on public.orders;
create policy orders_select_own on public.orders for select using (auth.uid() = customer_id);

-- ===== migrations/011_grants.sql =====
-- Newer Supabase projects do not auto-grant Data API access on public tables.
-- Row level security (policies in earlier migrations) still decides what each role can see.

grant usage on schema public to anon, authenticated, service_role;

-- Server (service role) needs full access to everything.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;

-- Logged-in users: RLS limits them to their own rows / admin policies.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Anonymous visitors: read-only public catalog (already limited by RLS policies).
grant select on public.products, public.categories, public.reviews to anon;

-- Same defaults for tables created later.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
