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
