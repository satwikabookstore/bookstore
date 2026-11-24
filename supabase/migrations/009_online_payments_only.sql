-- Satwika Book Store accepts prepaid online orders only.
-- Historical COD order columns remain intact for reporting old orders.
insert into public.store_settings (key, value)
values ('cod_enabled', 'false'::jsonb)
on conflict (key) do update set value = excluded.value;

