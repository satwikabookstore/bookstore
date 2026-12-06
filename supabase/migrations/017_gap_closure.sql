-- Phase 9 gap closure: reusable business settings and notification/audit safeguards.
-- Apply manually after reviewing; never run automatically in production.
alter table public.admin_notifications add column if not exists event_ref text;
create unique index if not exists admin_notifications_event_ref_idx on public.admin_notifications(event_ref) where event_ref is not null;
alter table public.integration_logs add column if not exists duration_ms integer check (duration_ms is null or duration_ms >= 0);

insert into public.store_settings (key, value) values
  ('store_name', '"Satwika Book Store"'::jsonb),
  ('business_contact', '""'::jsonb),
  ('business_address', '""'::jsonb),
  ('business_timezone', '"Asia/Kolkata"'::jsonb),
  ('business_currency', '"INR"'::jsonb),
  ('default_low_stock_threshold', '5'::jsonb),
  ('abandoned_checkout_after_minutes', '60'::jsonb),
  ('notification_low_stock_enabled', 'true'::jsonb),
  ('notification_order_enabled', 'true'::jsonb),
  ('packaging_expense_paise', '0'::jsonb)
on conflict (key) do nothing;
