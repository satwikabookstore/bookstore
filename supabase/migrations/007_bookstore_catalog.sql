-- Convert the catalog from jewelry to an admin-managed bookstore.
-- Run after the existing migrations. Existing order/product ids remain valid.

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text not null default '',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists categories_active_sort_idx on public.categories (active, sort_order, name);

alter table public.products add column if not exists mrp_paise integer;
alter table public.products add column if not exists author text not null default '';
alter table public.products add column if not exists publisher text not null default '';
alter table public.products add column if not exists isbn text not null default '';
alter table public.products add column if not exists language text not null default 'English';
alter table public.products add column if not exists pages integer not null default 0;
alter table public.products add column if not exists edition text not null default '';
alter table public.products add column if not exists format text not null default 'Paperback';
alter table public.products add column if not exists featured boolean not null default false;

update public.products set mrp_paise = price_paise where mrp_paise is null;
alter table public.products alter column mrp_paise set not null;

drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

alter table public.categories enable row level security;
grant select on table public.categories to anon, authenticated;

drop policy if exists "Public read active categories" on public.categories;
create policy "Public read active categories"
  on public.categories for select
  to anon, authenticated
  using (active = true or public.is_admin());

drop policy if exists "Admins manage categories" on public.categories;
create policy "Admins manage categories"
  on public.categories for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

insert into public.categories (slug, name, description, active, sort_order)
values
  ('current-affairs', 'Current Affairs', 'Daily updates, annual reviews and competitive-exam current affairs.', true, 1),
  ('history', 'History', 'Indian, world and Maharashtra history for readers and aspirants.', true, 2),
  ('polity', 'Polity', 'Constitution, governance and public administration.', true, 3),
  ('economics', 'Economics', 'Indian economy, finance and development.', true, 4),
  ('geography', 'Geography', 'Physical, human and Indian geography with maps.', true, 5),
  ('competitive-exams', 'Competitive Exams', 'Practice, strategy and reference books for major exams.', true, 6)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  active = true,
  sort_order = excluded.sort_order;

-- Preserve legacy rows for past order references but remove them from the public store.
update public.products
set active = false
where slug in (
  'snakelace',
  'serpentine-pendant',
  'herringbone-silver',
  'twin-coil-layered',
  'cobra-choker',
  'ouroboros-medallion',
  'serpent-lariat'
);

insert into public.products (
  slug, name, tagline, description, price_paise, mrp_paise, stock, category,
  author, publisher, isbn, language, pages, edition, format, featured,
  finishes, styles, lengths, weight_grams, length, breadth, height, active
)
values
  (
    'current-affairs-yearbook-2027', 'Current Affairs Yearbook 2027', 'One year. Every important event.',
    'A structured month-by-month review of national and international events, government schemes, awards, sports, science and the economy, with quick-revision tables and practice questions.',
    29900, 49900, 38, 'current-affairs', 'Satwika Editorial Board', 'Satwika Publications', '9788198500101', 'English', 512, '2027 Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 720, 24, 18, 3, true
  ),
  (
    'daily-current-affairs-mcqs', 'Daily Current Affairs MCQs', 'Revise faster with 2,000 practice questions.',
    'Topic-wise current affairs questions with concise explanations, monthly revision tests and previous-exam style practice for major competitive exams.',
    23500, 39000, 25, 'current-affairs', 'Pavan Kulkarni', 'Drushtant Publications', '9788198500102', 'English', 368, '4th Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 540, 24, 18, 2.4, true
  ),
  (
    'modern-india-and-maharashtra', 'Modern India & Maharashtra', 'History, reform and movements in one volume.',
    'A clear chronological guide to modern Indian and Maharashtra history, including social reformers, freedom movements, key legislation and exam-focused summaries.',
    55500, 94000, 14, 'history', 'Samadhan Mahajan', 'SM Publications', '9788198500103', 'English', 784, '11th Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 1100, 24, 18, 4.5, true
  ),
  (
    'history-practice-question-bank', 'History Practice Question Bank', 'Practice the patterns that exams repeat.',
    'Chapter-wise objective questions covering ancient, medieval and modern India, with answer explanations and mixed mock tests.',
    24000, 40000, 31, 'history', 'Samadhan Mahajan', 'SM Publications', '9788198500104', 'English', 392, '2027 Edition', 'Paperback', false,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 590, 24, 18, 2.5, true
  ),
  (
    'indian-polity-simplified', 'Indian Polity Simplified', 'The Constitution explained without the clutter.',
    'An accessible guide to the Constitution, Parliament, judiciary, federalism, local government and constitutional bodies, supported by diagrams and chapter tests.',
    34900, 57500, 42, 'polity', 'Ananya Deshpande', 'Civic Learning House', '9788198500105', 'English', 624, '6th Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 820, 24, 18, 3.3, true
  ),
  (
    'maharashtra-polity-governance', 'Maharashtra Polity & Governance', 'State administration for MPSC aspirants.',
    'Covers Maharashtra administration, local bodies, state finance, public policy and governance with exam-oriented tables and recent updates.',
    28500, 45000, 19, 'polity', 'Rohit Patil', 'Lokseva Publications', '9788198500106', 'English', 432, '2027 Revised Edition', 'Paperback', false,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 620, 24, 18, 2.7, true
  ),
  (
    'indian-economy-essentials', 'Indian Economy Essentials', 'Concepts, data and policy—connected.',
    'Understand growth, inflation, banking, public finance, agriculture, industry and the external sector with current examples and quick revision notes.',
    32600, 54000, 22, 'economics', 'Meera Joshi', 'Insight Academic', '9788198500107', 'English', 496, '5th Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 690, 24, 18, 3, true
  ),
  (
    'geography-through-maps', 'Geography Through Maps', 'See the concept. Remember the answer.',
    'Physical and Indian geography taught through annotated maps, diagrams, climate charts and location-based practice exercises.',
    31000, 50000, 18, 'geography', 'Nikhil More', 'Atlas Study Press', '9788198500108', 'English', 448, '3rd Edition', 'Paperback', false,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 710, 28, 21, 2.4, true
  ),
  (
    'mpsc-prelims-master-guide', 'MPSC Prelims Master Guide', 'One plan, every General Studies paper.',
    'An integrated preparation guide with syllabus mapping, subject summaries, previous-year trends and ten full-length mock tests.',
    59900, 99900, 12, 'competitive-exams', 'Satwika Exam Team', 'Satwika Publications', '9788198500109', 'English', 960, '2027 Edition', 'Paperback', true,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 1400, 26, 20, 5, true
  ),
  (
    'general-studies-rapid-revision', 'General Studies Rapid Revision', 'The final 30-day revision companion.',
    'High-yield facts, one-page concept maps and mixed practice sets for the final phase before state and central competitive exams.',
    19900, 33000, 46, 'competitive-exams', 'Exam Ready Collective', 'Kailash Academic', '9788198500110', 'English', 320, '2nd Edition', 'Paperback', false,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 480, 24, 18, 2, true
  )
on conflict (slug) do nothing;
