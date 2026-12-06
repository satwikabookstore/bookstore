-- Phase 6: returns, refunds, NDR/RTO and cancellation history. Additive only.
create table if not exists public.return_requests (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict,
 customer_id uuid references auth.users(id) on delete set null, status text not null default 'requested' check (status in ('requested','approved','rejected','received','inspected','refund_pending','refunded','closed')),
 reason text not null, notes text not null default '', idempotency_ref text unique, requested_at timestamptz not null default now(), approved_at timestamptz,
 resolved_at timestamptz, admin_user_id uuid references auth.users(id) on delete set null
);
create index if not exists return_requests_order_idx on public.return_requests(order_id, requested_at desc);
create index if not exists return_requests_status_idx on public.return_requests(status, requested_at desc);
create table if not exists public.return_items (
 id uuid primary key default gen_random_uuid(), return_id uuid not null references public.return_requests(id) on delete cascade,
 order_item_id uuid references public.order_items(id) on delete restrict, product_id uuid references public.products(id) on delete restrict,
 requested_quantity integer not null check (requested_quantity > 0), approved_quantity integer not null default 0 check (approved_quantity >= 0),
 inspected_quantity integer not null default 0 check (inspected_quantity >= 0), classification text check (classification in ('resellable','damaged','missing','incorrect')),
 inspection_notes text not null default '', evidence jsonb not null default '[]'::jsonb
);
create unique index if not exists return_items_order_item_unique_idx on public.return_items(return_id, order_item_id);
create table if not exists public.return_status_history (
 id uuid primary key default gen_random_uuid(), return_id uuid not null references public.return_requests(id) on delete cascade,
 from_status text, to_status text not null, note text not null default '', admin_user_id uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.delivery_exceptions (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict, type text not null check (type in ('ndr','rto')),
 provider_status text, reason text not null, status text not null default 'open' check (status in ('open','contacted','reattempt_requested','resolved','received','inspected')),
 customer_contacted_at timestamptz, resolution_note text not null default '', provider_reference text, idempotency_ref text unique, created_at timestamptz not null default now(), resolved_at timestamptz, admin_user_id uuid references auth.users(id) on delete set null
);
create index if not exists delivery_exceptions_order_idx on public.delivery_exceptions(order_id, created_at desc);
create index if not exists delivery_exceptions_type_status_idx on public.delivery_exceptions(type, status, created_at desc);
create table if not exists public.cancellation_history (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict, from_status text, reason text not null,
 refund_eligible boolean not null default false, inventory_restored boolean not null default false, admin_user_id uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(), idempotency_ref text unique
);

create table if not exists public.refund_status_history (
 id uuid primary key default gen_random_uuid(), refund_id uuid not null references public.financial_refunds(id) on delete cascade,
 from_status text, to_status text not null, note text not null default '', admin_user_id uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create index if not exists refund_status_history_refund_idx on public.refund_status_history(refund_id, created_at desc);

alter table public.return_requests enable row level security;
alter table public.return_items enable row level security;
alter table public.return_status_history enable row level security;
alter table public.delivery_exceptions enable row level security;
alter table public.cancellation_history enable row level security;
alter table public.refund_status_history enable row level security;

create policy return_requests_admin_policy on public.return_requests for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy return_items_admin_policy on public.return_items for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy return_status_history_admin_policy on public.return_status_history for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy delivery_exceptions_admin_policy on public.delivery_exceptions for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cancellation_history_admin_policy on public.cancellation_history for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy refund_status_history_admin_policy on public.refund_status_history for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.complete_return_inspection(p_return_id uuid, p_admin_user_id uuid, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.return_requests%rowtype; item jsonb; ri public.return_items%rowtype; qty integer; restock integer;
begin
 select * into r from public.return_requests where id=p_return_id for update;
 if not found then raise exception 'return request not found'; end if;
 if r.status in ('refunded','closed') then return jsonb_build_object('duplicate', true); end if;
 for item in select * from jsonb_array_elements(coalesce(p_items,'[]'::jsonb)) loop
  select * into ri from public.return_items where id=(item->>'id')::uuid and return_id=p_return_id for update;
  if not found then raise exception 'return item not found'; end if;
  qty := greatest(0, (item->>'inspected_quantity')::integer);
  if qty > ri.approved_quantity then raise exception 'inspected quantity exceeds approved quantity'; end if;
  if item->>'classification' not in ('resellable','damaged','missing','incorrect') then raise exception 'invalid inspection classification'; end if;
  update public.return_items set inspected_quantity=qty, classification=item->>'classification', inspection_notes=coalesce(item->>'inspection_notes',''), evidence=coalesce(item->'evidence','[]'::jsonb) where id=ri.id;
  if item->>'classification'='resellable' and qty > 0 then
    perform public.adjust_inventory(ri.product_id, qty, 'return', 'Resellable return inspection', r.order_id, 'return-restock-'||r.id||'-'||ri.id, p_admin_user_id);
  elsif item->>'classification'='damaged' and qty > 0 then
    update public.products set damaged_stock=damaged_stock+qty where id=ri.product_id;
  end if;
 end loop;
 update public.return_requests set status='inspected', resolved_at=now(), admin_user_id=p_admin_user_id where id=p_return_id;
 insert into public.return_status_history(return_id,from_status,to_status,note,admin_user_id) values(p_return_id,r.status,'inspected','Physical inspection completed',p_admin_user_id);
 return jsonb_build_object('duplicate',false,'return_id',p_return_id);
end; $$;
grant all on public.return_requests, public.return_items, public.return_status_history, public.delivery_exceptions, public.cancellation_history, public.refund_status_history to service_role;
grant execute on function public.complete_return_inspection(uuid,uuid,jsonb) to service_role;
