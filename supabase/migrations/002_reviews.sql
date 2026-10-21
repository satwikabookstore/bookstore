-- Customer review gallery ("On you")
-- Run in Supabase SQL Editor after 001_admin_store.sql

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  city text not null default '',
  rating integer not null check (rating >= 1 and rating <= 5),
  body text not null,
  image_url text not null,
  product_id uuid references public.products (id) on delete set null,
  source text not null default 'website'
    check (source in ('website', 'whatsapp', 'instagram')),
  verified boolean not null default false,
  permission boolean not null default false,
  published boolean not null default false,
  review_date date not null default (current_date),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reviews_published_idx
  on public.reviews (published, permission)
  where published = true and permission = true;

create index if not exists reviews_product_id_idx on public.reviews (product_id);

drop trigger if exists reviews_set_updated_at on public.reviews;
create trigger reviews_set_updated_at
  before update on public.reviews
  for each row execute function public.set_updated_at();

alter table public.reviews enable row level security;

-- Public may only see reviews that are published AND permission-granted
drop policy if exists "Public read published reviews" on public.reviews;
create policy "Public read published reviews"
  on public.reviews for select
  to anon, authenticated
  using (published = true and permission = true);

drop policy if exists "Admins manage reviews" on public.reviews;
create policy "Admins manage reviews"
  on public.reviews for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Storage: reuse product-images or dedicated reviews bucket
insert into storage.buckets (id, name, public)
values ('review-images', 'review-images', true)
on conflict (id) do nothing;

drop policy if exists "Public read review images" on storage.objects;
create policy "Public read review images"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'review-images');

drop policy if exists "Admins upload review images" on storage.objects;
create policy "Admins upload review images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'review-images' and public.is_admin());

drop policy if exists "Admins update review images" on storage.objects;
create policy "Admins update review images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'review-images' and public.is_admin());

drop policy if exists "Admins delete review images" on storage.objects;
create policy "Admins delete review images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'review-images' and public.is_admin());
