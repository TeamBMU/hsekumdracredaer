-- =====================================================================
-- 0001_create_cards_table.sql
--
-- What: the first tables for BMU Card Scanner. Industries, and the
--       business cards staff scan, each card in one industry.
-- Why:  until now the app showed sample cards only. These tables let the
--       Save button store real cards.
--
-- Creates:
--   1. public.set_updated_at()  shared trigger function for updated_at
--   2. public.industries        the industry list (59 rows, from
--                               src/constants/industries.ts)
--   3. public.cards             one row per scanned business card
--   4. indexes on cards         fast lists by industry, date and city
--   5. updated_at triggers      on industries and cards
--   6. security                 RLS on; only our server (service_role)
--                               can read and write; the browser gets nothing
--
-- Safe to run again: every statement checks before it creates.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Shared trigger function: keeps updated_at correct on every edit,
--    so the app code never has to remember to set it.
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
-- Empty search_path: the function can't be tricked into calling a
-- look-alike function from another schema.
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Only fires as a trigger; nobody should call it directly.
revoke execute on function public.set_updated_at() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 2. Industries
--    The slug is the key, because the app and URLs already use it
--    ("real-estate"). A slug must never change once cards use it.
-- ---------------------------------------------------------------------
create table if not exists public.industries (
  slug        text primary key
              check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name        text not null unique
              check (char_length(btrim(name)) between 1 and 80),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table  public.industries      is 'Industries a business card can belong to. Kept in step with src/constants/industries.ts.';
comment on column public.industries.slug is 'Stable key used by the app and URLs, e.g. real-estate. Never rename once cards use it.';

-- Seed the list. "do nothing" means a re-run never overwrites a name
-- someone changed later. New industries come in a new migration.
insert into public.industries (slug, name) values
  ('real-estate', 'Real Estate'),
  ('interior-design', 'Interior Design'),
  ('construction', 'Construction'),
  ('architecture', 'Architecture'),
  ('healthcare', 'Healthcare'),
  ('clinics', 'Clinics'),
  ('pharma', 'Pharma'),
  ('wellness', 'Wellness'),
  ('fitness', 'Fitness'),
  ('schools', 'Schools'),
  ('coaching-institutes', 'Coaching Institutes'),
  ('higher-education', 'Higher Education'),
  ('edtech', 'EdTech'),
  ('study-abroad', 'Study Abroad'),
  ('fashion', 'Fashion'),
  ('jewellery', 'Jewellery'),
  ('beauty', 'Beauty'),
  ('restaurants', 'Restaurants'),
  ('hospitality', 'Hospitality'),
  ('travel', 'Travel'),
  ('weddings-events', 'Weddings & Events'),
  ('automotive', 'Automotive'),
  ('electric-vehicles', 'Electric Vehicles (EV)'),
  ('it-services', 'IT Services'),
  ('saas-startups', 'SaaS & Startups'),
  ('e-commerce', 'E-commerce'),
  ('retail', 'Retail'),
  ('fmcg', 'FMCG'),
  ('banking-nbfc', 'Banking & NBFC'),
  ('fintech', 'Fintech'),
  ('insurance', 'Insurance'),
  ('ca-firms', 'CA Firms'),
  ('legal-services', 'Legal Services'),
  ('hr-recruitment', 'HR & Recruitment'),
  ('manufacturing', 'Manufacturing'),
  ('industrial-supplies', 'Industrial Supplies'),
  ('logistics', 'Logistics'),
  ('textile-garment', 'Textile & Garment'),
  ('agribusiness', 'Agribusiness'),
  ('solar', 'Solar'),
  ('home-services', 'Home Services'),
  ('furniture', 'Furniture'),
  ('electronics', 'Electronics'),
  ('isp', 'ISP'),
  ('media-entertainment', 'Media & Entertainment'),
  ('photography', 'Photography'),
  ('ngos', 'NGOs'),
  ('government-psus', 'Government & PSUs'),
  ('pet-care', 'Pet Care'),
  ('coworking', 'Coworking'),
  ('security-services', 'Security Services'),
  ('printing-packaging', 'Printing & Packaging'),
  ('gaming', 'Gaming'),
  ('sports-academies', 'Sports Academies'),
  ('spiritual-services', 'Spiritual Services'),
  ('aerospace', 'Aerospace'),
  ('biotechnology', 'Biotechnology'),
  ('chemical-industry', 'Chemical Industry'),
  ('other', 'Other')
on conflict (slug) do nothing;


-- ---------------------------------------------------------------------
-- 3. Cards
--    The id is created by our server before the photos are uploaded,
--    so the photo paths (cards/<id>/front.webp) are known at insert time.
--    Text limits are generous (cards can carry 2-3 phone numbers) but
--    stop junk, like a whole page of OCR text in the name field.
-- ---------------------------------------------------------------------
create table if not exists public.cards (
  id                uuid primary key default gen_random_uuid(),

  name              text not null
                    check (char_length(btrim(name)) between 1 and 120),
  designation       text check (char_length(designation) <= 120),
  company           text check (char_length(company) <= 160),
  phone             text check (char_length(phone) <= 200),
  email             text check (char_length(email) <= 320),
  website           text check (char_length(website) <= 255),
  address           text check (char_length(address) <= 500),
  city              text check (char_length(city) <= 80),

  industry_slug     text not null default 'other'
                    references public.industries (slug)
                    on update cascade
                    on delete restrict,

  notes             text check (char_length(notes) <= 2000),

  front_image_path  text not null
                    check (char_length(front_image_path) <= 300),
  back_image_path   text check (char_length(back_image_path) <= 300),

  raw_text          text check (char_length(raw_text) <= 20000),

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);

comment on table  public.cards                  is 'Business cards scanned by BMU staff. Contains personal contact data: server access only.';
comment on column public.cards.phone            is 'One or more numbers as printed, comma separated, e.g. "+91 98765 43210, +91 22 1234 5678".';
comment on column public.cards.email            is 'One or more emails, comma separated.';
comment on column public.cards.city             is 'City detected from the address on the card (or picked by staff). Used for the city filter.';
comment on column public.cards.industry_slug    is 'Industry of the card. Must exist in public.industries.';
comment on column public.cards.notes            is 'Free notes typed by staff (where they met, follow-up, etc.).';
comment on column public.cards.front_image_path is 'Path in the private card-images bucket, e.g. cards/<id>/front.webp. The thumbnail sits next to it as front-thumb.webp.';
comment on column public.cards.back_image_path  is 'Same as front_image_path for the back side. Null when only the front was scanned.';
comment on column public.cards.raw_text         is 'Full text read by OCR (front + back). Kept so search and re-parsing still work if the fields were edited.';
comment on column public.cards.deleted_at       is 'Soft delete: set when staff delete the card. Lists hide these rows; clearing it restores the card.';


-- ---------------------------------------------------------------------
-- 4. Indexes
--    "where deleted_at is null": the app only lists cards that aren't
--    deleted, so the indexes skip deleted rows and stay small.
-- ---------------------------------------------------------------------
-- Cards of one industry, newest first (the industry panel)
create index if not exists cards_industry_created_at_idx
  on public.cards (industry_slug, created_at desc)
  where deleted_at is null;

-- All cards, newest first (counts and "recent" sort)
create index if not exists cards_created_at_idx
  on public.cards (created_at desc)
  where deleted_at is null;

-- City filter
create index if not exists cards_city_idx
  on public.cards (city)
  where deleted_at is null;


-- ---------------------------------------------------------------------
-- 5. updated_at triggers
-- ---------------------------------------------------------------------
drop trigger if exists industries_set_updated_at on public.industries;
create trigger industries_set_updated_at
  before update on public.industries
  for each row execute function public.set_updated_at();

drop trigger if exists cards_set_updated_at on public.cards;
create trigger cards_set_updated_at
  before update on public.cards
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------
-- 6. Security
--    There's no login yet, so the browser must not read or write these
--    tables at all. RLS is on with NO policies (that blocks anon and
--    authenticated even if a grant slips in), and grants are removed.
--    Our Next.js server uses the secret key (service_role). It skips
--    RLS but still needs table grants, given here with the minimum.
--    No DELETE grant on cards: deleting is a soft delete (an UPDATE
--    that sets deleted_at), so the server can't erase a card by mistake.
-- ---------------------------------------------------------------------
alter table public.industries enable row level security;
alter table public.cards      enable row level security;

revoke all on table public.industries from anon, authenticated;
revoke all on table public.cards      from anon, authenticated;

grant usage on schema public to service_role;
grant select                 on table public.industries to service_role;
grant select, insert, update on table public.cards      to service_role;
