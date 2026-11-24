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
