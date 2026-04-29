create extension if not exists pg_trgm;

create table if not exists connector_instances (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete set null,
  connector_type text not null,
  auth_mode text not null default 'public',
  label text not null,
  config_json jsonb not null default '{}'::jsonb,
  status text not null default 'active',
  last_heartbeat_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint connector_instances_type_check check (
    connector_type in (
      'public_feed',
      'ats_company',
      'company_page',
      'saved_search',
      'import',
      'email_ingest',
      'browser_session',
      'authenticated_scrape'
    )
  ),
  constraint connector_instances_auth_mode_check check (
    auth_mode in ('public', 'api_key', 'session', 'import')
  ),
  constraint connector_instances_status_check check (
    status in ('active', 'paused', 'error')
  )
);

create table if not exists crawl_targets (
  id uuid primary key default gen_random_uuid(),
  connector_instance_id uuid not null references connector_instances(id) on delete cascade,
  owner_user_id uuid references auth.users(id) on delete set null,
  target_type text not null,
  target_key text not null,
  target_url text,
  enabled boolean not null default true,
  refresh_interval_minutes integer not null default 60,
  cursor_json jsonb not null default '{}'::jsonb,
  rate_limit_json jsonb not null default '{}'::jsonb,
  last_enqueued_at timestamptz,
  last_success_at timestamptz,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists crawl_runs (
  id uuid primary key default gen_random_uuid(),
  connector_instance_id uuid not null references connector_instances(id) on delete cascade,
  crawl_target_id uuid references crawl_targets(id) on delete set null,
  trigger_mode text not null default 'scheduled',
  status text not null default 'queued',
  stats_json jsonb not null default '{}'::jsonb,
  error text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crawl_runs_trigger_mode_check check (
    trigger_mode in ('scheduled', 'manual', 'backfill', 'shadow')
  ),
  constraint crawl_runs_status_check check (
    status in ('queued', 'running', 'completed', 'failed', 'cancelled')
  )
);

create table if not exists raw_artifacts (
  id uuid primary key default gen_random_uuid(),
  connector_instance_id uuid not null references connector_instances(id) on delete cascade,
  crawl_run_id uuid references crawl_runs(id) on delete set null,
  crawl_task_id uuid,
  artifact_kind text not null default 'posting',
  source_identifier text,
  source_url text,
  content_type text,
  storage_path text,
  raw_text text,
  content_hash text,
  fetched_at timestamptz not null default now(),
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists canonical_jobs (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  canonical_url text,
  title text not null,
  company_name text not null,
  location_text text,
  description_text text not null default '',
  summary_text text,
  remote_mode text not null default 'unknown',
  employment_type text not null default 'unknown',
  compensation_json jsonb not null default '{}'::jsonb,
  tags text[] not null default '{}'::text[],
  source_quality_score numeric(5, 4) not null default 0,
  active boolean not null default true,
  published_at timestamptz,
  expires_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  search_document tsvector not null default ''::tsvector,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint canonical_jobs_remote_mode_check check (
    remote_mode in ('remote', 'hybrid', 'onsite', 'unknown')
  ),
  constraint canonical_jobs_employment_type_check check (
    employment_type in ('full_time', 'part_time', 'contract', 'internship', 'temporary', 'unknown')
  )
);

create table if not exists job_candidates (
  id uuid primary key default gen_random_uuid(),
  raw_artifact_id uuid not null references raw_artifacts(id) on delete cascade,
  connector_instance_id uuid not null references connector_instances(id) on delete cascade,
  crawl_task_id uuid,
  provider text not null,
  provider_job_key text,
  source_url text not null,
  canonical_url text,
  title text not null,
  company_name text not null,
  location_text text,
  description_text text not null default '',
  remote_mode text not null default 'unknown',
  employment_type text not null default 'unknown',
  compensation_json jsonb not null default '{}'::jsonb,
  fingerprint text not null,
  parse_status text not null default 'parsed',
  parser_version text not null,
  posted_at timestamptz,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_candidates_remote_mode_check check (
    remote_mode in ('remote', 'hybrid', 'onsite', 'unknown')
  ),
  constraint job_candidates_employment_type_check check (
    employment_type in ('full_time', 'part_time', 'contract', 'internship', 'temporary', 'unknown')
  ),
  constraint job_candidates_parse_status_check check (
    parse_status in ('parsed', 'partial', 'failed')
  )
);

create table if not exists job_provenance_links (
  id uuid primary key default gen_random_uuid(),
  canonical_job_id uuid not null references canonical_jobs(id) on delete cascade,
  job_candidate_id uuid references job_candidates(id) on delete set null,
  raw_artifact_id uuid references raw_artifacts(id) on delete set null,
  connector_instance_id uuid references connector_instances(id) on delete set null,
  provider text not null,
  provider_job_key text,
  source_url text not null,
  canonical_url text,
  observed_at timestamptz not null default now(),
  is_primary boolean not null default false,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists user_job_state (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  canonical_job_id uuid not null references canonical_jobs(id) on delete cascade,
  shortlist boolean not null default false,
  dismissed boolean not null default false,
  saved boolean not null default false,
  applied_application_id uuid references applications(id) on delete set null,
  notes text,
  last_action text not null default 'none',
  shortlisted_at timestamptz,
  dismissed_at timestamptz,
  saved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_job_state_last_action_check check (
    last_action in ('shortlist', 'dismiss', 'save', 'apply', 'none')
  ),
  constraint user_job_state_user_job_key unique (user_id, canonical_job_id)
);

create table if not exists user_fit_overlays (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  canonical_job_id uuid not null references canonical_jobs(id) on delete cascade,
  fit_score numeric(5, 2) not null default 0,
  fit_band text not null default 'unknown',
  reasons text[] not null default '{}'::text[],
  profile_snapshot_json jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default now(),
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_fit_overlays_band_check check (
    fit_band in ('strong', 'medium', 'weak', 'unknown')
  ),
  constraint user_fit_overlays_user_job_key unique (user_id, canonical_job_id)
);

create table if not exists crawl_tasks (
  id uuid primary key default gen_random_uuid(),
  crawl_run_id uuid not null references crawl_runs(id) on delete cascade,
  connector_instance_id uuid not null references connector_instances(id) on delete cascade,
  crawl_target_id uuid references crawl_targets(id) on delete set null,
  task_kind text not null,
  status text not null default 'queued',
  priority integer not null default 100,
  attempt_count integer not null default 0,
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  raw_artifact_id uuid references raw_artifacts(id) on delete set null,
  job_candidate_id uuid references job_candidates(id) on delete set null,
  canonical_job_id uuid references canonical_jobs(id) on delete set null,
  input_json jsonb not null default '{}'::jsonb,
  output_json jsonb not null default '{}'::jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crawl_tasks_kind_check check (
    task_kind in ('fetch', 'parse', 'canonicalize')
  ),
  constraint crawl_tasks_status_check check (
    status in ('queued', 'running', 'completed', 'failed', 'retryable', 'skipped')
  )
);

create or replace function canonical_jobs_search_document_update()
returns trigger
language plpgsql
as $$
begin
  new.search_document :=
    setweight(to_tsvector('english', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.company_name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.location_text, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.summary_text, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.description_text, '')), 'C') ||
    setweight(to_tsvector('english', array_to_string(new.tags, ' ')), 'B');

  return new;
end;
$$;

drop trigger if exists canonical_jobs_search_document_trigger on canonical_jobs;
create trigger canonical_jobs_search_document_trigger
before insert or update of title, company_name, location_text, summary_text, description_text, tags
on canonical_jobs
for each row
execute function canonical_jobs_search_document_update();

alter table raw_artifacts
  add constraint raw_artifacts_crawl_task_fk
  foreign key (crawl_task_id) references crawl_tasks(id) on delete set null;

create unique index if not exists crawl_targets_connector_target_key_key
  on crawl_targets(connector_instance_id, target_key);
create index if not exists crawl_targets_enabled_refresh_idx
  on crawl_targets(enabled, refresh_interval_minutes, last_enqueued_at);

create index if not exists crawl_runs_connector_status_created_idx
  on crawl_runs(connector_instance_id, status, created_at desc);
create index if not exists crawl_runs_target_trigger_created_idx
  on crawl_runs(crawl_target_id, trigger_mode, created_at desc);

create index if not exists crawl_tasks_status_available_priority_idx
  on crawl_tasks(status, available_at, priority desc);
create index if not exists crawl_tasks_connector_status_idx
  on crawl_tasks(connector_instance_id, status, updated_at desc);
create index if not exists crawl_tasks_run_kind_idx
  on crawl_tasks(crawl_run_id, task_kind, created_at desc);

create index if not exists raw_artifacts_connector_fetched_idx
  on raw_artifacts(connector_instance_id, fetched_at desc);
create index if not exists raw_artifacts_content_hash_idx
  on raw_artifacts(content_hash);
create index if not exists raw_artifacts_source_identifier_idx
  on raw_artifacts(source_identifier);

create index if not exists job_candidates_fingerprint_idx
  on job_candidates(fingerprint);
create index if not exists job_candidates_provider_key_idx
  on job_candidates(provider, provider_job_key);
create index if not exists job_candidates_connector_status_idx
  on job_candidates(connector_instance_id, parse_status, updated_at desc);

create index if not exists canonical_jobs_search_document_idx
  on canonical_jobs using gin(search_document);
create index if not exists canonical_jobs_active_freshness_idx
  on canonical_jobs(active, last_seen_at desc, published_at desc);
create index if not exists canonical_jobs_title_company_trgm_idx
  on canonical_jobs using gin((coalesce(title, '') || ' ' || coalesce(company_name, '')) gin_trgm_ops);
create index if not exists canonical_jobs_canonical_url_idx
  on canonical_jobs(canonical_url);

create index if not exists job_provenance_links_canonical_idx
  on job_provenance_links(canonical_job_id, observed_at desc);
create index if not exists job_provenance_links_provider_key_idx
  on job_provenance_links(provider, provider_job_key);
create index if not exists job_provenance_links_candidate_idx
  on job_provenance_links(job_candidate_id);

create index if not exists user_job_state_user_action_idx
  on user_job_state(user_id, last_action, updated_at desc);
create index if not exists user_job_state_user_shortlist_idx
  on user_job_state(user_id, shortlist, updated_at desc);
create index if not exists user_job_state_user_saved_idx
  on user_job_state(user_id, saved, updated_at desc);
create index if not exists user_job_state_user_dismissed_idx
  on user_job_state(user_id, dismissed, updated_at desc);

create index if not exists user_fit_overlays_user_score_idx
  on user_fit_overlays(user_id, fit_score desc, computed_at desc);
create index if not exists user_fit_overlays_job_idx
  on user_fit_overlays(canonical_job_id);

alter table user_job_state enable row level security;
alter table user_fit_overlays enable row level security;

drop policy if exists "Users can manage own user job state" on user_job_state;
create policy "Users can manage own user job state" on user_job_state
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can manage own user fit overlays" on user_fit_overlays;
create policy "Users can manage own user fit overlays" on user_fit_overlays
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
