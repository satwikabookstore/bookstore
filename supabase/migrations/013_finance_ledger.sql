-- Phase 5 finance foundation. Additive only; do not run automatically in production.
alter table public.order_items add column if not exists purchase_cost_snapshot_paise integer;
alter table public.order_items add column if not exists discount_allocated_paise integer not null default 0;
alter table public.order_items add column if not exists tax_snapshot_paise integer not null default 0;
alter table public.order_items add column if not exists financial_snapshot_at timestamptz;

create table if not exists public.financial_transactions (
 id uuid primary key default gen_random_uuid(), transaction_ref text not null unique, order_id uuid references public.orders(id) on delete set null,
 transaction_type text not null check (transaction_type in ('order_revenue','payment_received','cod_collection','payment_gateway_fee','shipping_expense','packaging_expense','refund','rto_expense','settlement','financial_adjustment')),
 amount_paise bigint not null check (amount_paise >= 0), currency text not null default 'INR', entry_side text not null check (entry_side in ('debit','credit')),
 provider text, provider_reference text, status text not null default 'recorded', source text not null default 'internal', idempotency_ref text unique,
 reason text, admin_user_id uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create index if not exists financial_transactions_order_idx on public.financial_transactions(order_id, created_at desc);
create index if not exists financial_transactions_type_idx on public.financial_transactions(transaction_type, created_at desc);

create table if not exists public.financial_settlements (
 id uuid primary key default gen_random_uuid(), settlement_ref text not null unique, provider text not null, period_start date, period_end date,
 gross_amount_paise bigint not null default 0, deductions_paise bigint not null default 0, net_amount_paise bigint not null default 0,
 bank_reference text, settlement_date date, status text not null default 'unreconciled' check (status in ('awaiting_settlement','partially_settled','settled','unreconciled','disputed')),
 notes text not null default '', admin_user_id uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);

create table if not exists public.financial_refunds (
 id uuid primary key default gen_random_uuid(), refund_ref text not null unique, order_id uuid references public.orders(id) on delete set null,
 payment_reference text, amount_paise bigint not null check (amount_paise > 0), reason text not null, status text not null default 'recorded', provider text not null default 'razorpay',
 requested_at timestamptz not null default now(), completed_at timestamptz, idempotency_ref text unique, admin_user_id uuid references auth.users(id) on delete set null
);
create index if not exists financial_refunds_order_idx on public.financial_refunds(order_id);
grant all on public.financial_transactions, public.financial_settlements, public.financial_refunds to service_role;
