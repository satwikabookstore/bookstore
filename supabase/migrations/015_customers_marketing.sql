-- Phase 7: additive customer and marketing administration data. Do not run automatically.
alter table public.coupons add column if not exists starts_at timestamptz;
alter table public.coupons add column if not exists max_discount_value numeric check (max_discount_value is null or max_discount_value >= 0);
alter table public.coupons add column if not exists total_usage_limit integer check (total_usage_limit is null or total_usage_limit >= 0);
alter table public.coupons add column if not exists per_customer_usage_limit integer check (per_customer_usage_limit is null or per_customer_usage_limit >= 0);
alter table public.coupons add column if not exists product_ids uuid[] not null default '{}';
alter table public.coupons add column if not exists category_ids uuid[] not null default '{}';

create table if not exists public.customer_admin_notes (
 id uuid primary key default gen_random_uuid(), customer_key text not null, note text not null check (length(trim(note)) > 0), admin_user_id uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create index if not exists customer_admin_notes_key_idx on public.customer_admin_notes(customer_key, created_at desc);

create table if not exists public.customer_segment_config (
 id boolean primary key default true, repeat_order_threshold integer not null default 2 check (repeat_order_threshold >= 2), high_value_paise bigint not null default 1000000 check (high_value_paise >= 0), inactive_days integer not null default 180 check (inactive_days > 0), abandoned_after_minutes integer not null default 60 check (abandoned_after_minutes > 0), updated_by uuid references auth.users(id) on delete set null, updated_at timestamptz not null default now()
);
insert into public.customer_segment_config(id) values (true) on conflict (id) do nothing;

create table if not exists public.marketing_campaigns (
 id uuid primary key default gen_random_uuid(), name text not null, description text not null default '', campaign_type text not null default 'promotion', coupon_id uuid references public.coupons(id) on delete set null, target_segment text, starts_at timestamptz, ends_at timestamptz, status text not null default 'draft' check (status in ('draft','scheduled','active','paused','completed','cancelled')), notes text not null default '', created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), constraint campaign_dates_valid check (ends_at is null or starts_at is null or ends_at >= starts_at)
);
create index if not exists marketing_campaigns_status_idx on public.marketing_campaigns(status, starts_at desc);

create table if not exists public.campaign_attributions (
 id uuid primary key default gen_random_uuid(), campaign_id uuid not null references public.marketing_campaigns(id) on delete cascade, order_id uuid not null references public.orders(id) on delete cascade, customer_key text, revenue_paise bigint not null default 0 check (revenue_paise >= 0), discount_paise bigint not null default 0 check (discount_paise >= 0), attributed_at timestamptz not null default now(), unique(campaign_id, order_id)
);
create index if not exists campaign_attributions_campaign_idx on public.campaign_attributions(campaign_id, attributed_at desc);

create table if not exists public.coupon_usage (
 id uuid primary key default gen_random_uuid(), coupon_id uuid not null references public.coupons(id) on delete cascade, order_id uuid not null unique references public.orders(id) on delete cascade, customer_key text, discount_paise bigint not null default 0 check (discount_paise >= 0), used_at timestamptz not null default now(), unique(coupon_id, customer_key, order_id)
);
create index if not exists coupon_usage_coupon_idx on public.coupon_usage(coupon_id, used_at desc);

create table if not exists public.review_moderation_history (
 id uuid primary key default gen_random_uuid(), review_id uuid not null references public.reviews(id) on delete cascade, from_published boolean, to_published boolean not null, reason text not null default '', admin_user_id uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create index if not exists review_moderation_history_review_idx on public.review_moderation_history(review_id, created_at desc);

alter table public.customer_admin_notes enable row level security;
alter table public.customer_segment_config enable row level security;
alter table public.marketing_campaigns enable row level security;
alter table public.campaign_attributions enable row level security;
alter table public.coupon_usage enable row level security;
alter table public.review_moderation_history enable row level security;
create policy customer_admin_notes_admin_policy on public.customer_admin_notes for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy customer_segment_config_admin_policy on public.customer_segment_config for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy marketing_campaigns_admin_policy on public.marketing_campaigns for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy campaign_attributions_admin_policy on public.campaign_attributions for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy coupon_usage_admin_policy on public.coupon_usage for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy review_moderation_history_admin_policy on public.review_moderation_history for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant all on public.customer_admin_notes, public.customer_segment_config, public.marketing_campaigns, public.campaign_attributions, public.coupon_usage, public.review_moderation_history to service_role;
