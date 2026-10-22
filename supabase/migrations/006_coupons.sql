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
