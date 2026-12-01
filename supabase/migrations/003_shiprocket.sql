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
