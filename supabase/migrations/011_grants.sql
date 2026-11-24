-- Newer Supabase projects do not auto-grant Data API access on public tables.
-- Row level security (policies in earlier migrations) still decides what each role can see.

grant usage on schema public to anon, authenticated, service_role;

-- Server (service role) needs full access to everything.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;

-- Logged-in users: RLS limits them to their own rows / admin policies.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Anonymous visitors: read-only public catalog (already limited by RLS policies).
grant select on public.products, public.categories, public.reviews to anon;

-- Same defaults for tables created later.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
