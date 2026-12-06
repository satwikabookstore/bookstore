-- Phase 3 inventory: additive only. Run in Supabase SQL editor before using Inventory.
alter table public.products add column if not exists sku text;
alter table public.products add column if not exists purchase_cost_paise integer check (purchase_cost_paise is null or purchase_cost_paise >= 0);
alter table public.products add column if not exists low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0);
alter table public.products add column if not exists reserved_stock integer not null default 0 check (reserved_stock >= 0);
alter table public.products add column if not exists damaged_stock integer not null default 0 check (damaged_stock >= 0);
create unique index if not exists products_sku_unique_idx on public.products (upper(sku)) where sku is not null and sku <> '';

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete restrict,
  previous_quantity integer not null, quantity_change integer not null, updated_quantity integer not null,
  movement_type text not null check (movement_type in ('opening_balance','sale','reservation','release','return','damage','adjustment_in','adjustment_out','restock')),
  order_id uuid references public.orders(id) on delete set null, reason text not null default '',
  admin_user_id uuid references auth.users(id) on delete set null, idempotency_key text, created_at timestamptz not null default now(),
  constraint inventory_movement_change_nonzero check (quantity_change <> 0)
);
create unique index if not exists inventory_movements_idempotency_idx on public.inventory_movements(idempotency_key) where idempotency_key is not null;
create index if not exists inventory_movements_product_created_idx on public.inventory_movements(product_id, created_at desc);
create index if not exists inventory_movements_order_idx on public.inventory_movements(order_id);

create or replace function public.adjust_inventory(
  p_product_id uuid, p_delta integer, p_movement_type text, p_reason text default '',
  p_order_id uuid default null, p_idempotency_key text default null, p_admin_user_id uuid default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.products%rowtype; m public.inventory_movements%rowtype;
begin
  if p_delta = 0 then raise exception 'quantity change cannot be zero'; end if;
  if p_idempotency_key is not null then
    select * into m from public.inventory_movements where idempotency_key = p_idempotency_key;
    if found then return jsonb_build_object('movement', to_jsonb(m), 'duplicate', true); end if;
  end if;
  select * into p from public.products where id = p_product_id for update;
  if not found then raise exception 'product not found'; end if;
  if p.stock + p_delta < 0 then raise exception 'stock cannot become negative'; end if;
  update public.products set stock = p.stock + p_delta where id = p_product_id;
  insert into public.inventory_movements(product_id, previous_quantity, quantity_change, updated_quantity, movement_type, order_id, reason, admin_user_id, idempotency_key)
  values (p_product_id, p.stock, p_delta, p.stock + p_delta, p_movement_type, p_order_id, coalesce(p_reason, ''), p_admin_user_id, p_idempotency_key)
  returning * into m;
  return jsonb_build_object('movement', to_jsonb(m), 'duplicate', false);
end; $$;
grant all on public.inventory_movements to service_role;
grant execute on function public.adjust_inventory(uuid, integer, text, text, uuid, text, uuid) to service_role;
