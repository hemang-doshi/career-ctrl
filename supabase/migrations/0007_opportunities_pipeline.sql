drop policy if exists "Users can manage own job sources" on job_sources;
alter table job_sources
  drop constraint if exists job_sources_type_check;
alter table job_sources
  add constraint job_sources_type_check
  check (type in ('manual', 'url', 'saved_search', 'ats_company', 'public_api', 'remote_feed', 'career_page'));
create policy "Users can manage own job sources" on job_sources
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create table if not exists opportunities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_id uuid references job_sources(id) on delete set null,
  provider text not null,
  provider_job_id text,
  canonical_url text,
  source_url text not null,
  source_name text,
  attribution_url text,
  title text not null,
  company text not null,
  location_text text,
  remote_scope text not null default 'unknown',
  india_eligible boolean not null default false,
  description text,
  tags text[] not null default '{}'::text[],
  salary_min numeric,
  salary_max numeric,
  salary_currency text,
  published_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  confidence_json jsonb not null default '{}'::jsonb,
  fit_json jsonb not null default '{}'::jsonb,
  status text not null default 'active',
  saved_job_id uuid references jobs(id) on delete set null,
  saved_application_id uuid references applications(id) on delete set null,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint opportunities_provider_check check (provider in ('adzuna', 'remotive', 'jobicy', 'greenhouse', 'lever', 'career_page')),
  constraint opportunities_scope_check check (remote_scope in ('india', 'india_remote', 'apac_remote', 'global_remote', 'unknown')),
  constraint opportunities_status_check check (status in ('active', 'review', 'saved', 'dismissed', 'expired'))
);

alter table opportunities enable row level security;
drop policy if exists "Users can manage own opportunities" on opportunities;
create policy "Users can manage own opportunities" on opportunities
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists opportunities_user_id_idx on opportunities(user_id);
create index if not exists opportunities_source_id_idx on opportunities(source_id);
create index if not exists opportunities_user_status_last_seen_idx on opportunities(user_id, status, last_seen_at desc);
create index if not exists opportunities_user_fit_last_seen_idx on opportunities(user_id, (coalesce((fit_json ->> 'score')::numeric, 0)) desc, last_seen_at desc);
create index if not exists opportunities_user_provider_job_id_idx on opportunities(user_id, provider, provider_job_id);
create index if not exists opportunities_user_canonical_url_idx on opportunities(user_id, canonical_url);
create unique index if not exists opportunities_user_provider_job_id_key on opportunities(user_id, provider, provider_job_id)
  where provider_job_id is not null;
create unique index if not exists opportunities_user_canonical_url_key on opportunities(user_id, canonical_url)
  where canonical_url is not null;

alter table jobs
  add column if not exists opportunity_id uuid references opportunities(id) on delete set null;
create index if not exists jobs_opportunity_id_idx on jobs(opportunity_id);

alter table raw_job_documents
  add column if not exists opportunity_id uuid references opportunities(id) on delete set null;
create index if not exists raw_job_documents_opportunity_id_idx on raw_job_documents(opportunity_id);
