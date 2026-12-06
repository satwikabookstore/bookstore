-- Phase 9: seller-hub operational controls. Apply manually after reviewing in Supabase.
create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  event_type text not null,
  related_entity_type text,
  related_entity_id text,
  severity text not null default 'info' check (severity in ('info','success','warning','error')),
  link text,
  dedupe_key text unique,
  admin_user_id uuid references auth.users(id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_activity_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text,
  entity_id text,
  previous_value jsonb,
  updated_value jsonb,
  reason text,
  correlation_ref text,
  created_at timestamptz not null default now()
);

create table if not exists public.integration_logs (
  id uuid primary key default gen_random_uuid(),
  integration text not null check (integration in ('supabase','razorpay','shipmozo','email')),
  configured boolean not null default false,
  verified boolean not null default false,
  operation_type text not null,
  entity_type text,
  entity_id text,
  status text not null default 'unknown' check (status in ('success','failed','unknown')),
  sanitized_error text,
  correlation_ref text,
  created_at timestamptz not null default now()
);

create index if not exists admin_notifications_created_idx on public.admin_notifications(created_at desc);
create index if not exists admin_notifications_unread_idx on public.admin_notifications(read_at, created_at desc);
create index if not exists admin_activity_logs_created_idx on public.admin_activity_logs(created_at desc);
create index if not exists admin_activity_logs_entity_idx on public.admin_activity_logs(entity_type, entity_id, created_at desc);
create index if not exists integration_logs_created_idx on public.integration_logs(created_at desc);
create index if not exists integration_logs_lookup_idx on public.integration_logs(integration, operation_type, created_at desc);

alter table public.admin_notifications enable row level security;
alter table public.admin_activity_logs enable row level security;
alter table public.integration_logs enable row level security;

drop policy if exists admin_notifications_admin on public.admin_notifications;
create policy admin_notifications_admin on public.admin_notifications for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists admin_activity_logs_admin on public.admin_activity_logs;
create policy admin_activity_logs_admin on public.admin_activity_logs for select using (public.is_admin());
drop policy if exists integration_logs_admin on public.integration_logs;
create policy integration_logs_admin on public.integration_logs for select using (public.is_admin());

grant all on public.admin_notifications to service_role;
grant all on public.admin_activity_logs to service_role;
grant all on public.integration_logs to service_role;
