create extension if not exists pg_trgm;
create extension if not exists pgcrypto;

create table if not exists connector_instances (
  id uuid primary key default gen_random_uuid(),
  connector_key text not null unique,
  name text not null,
  source_type text not null default 'unknown',
  connector_kind text not null default 'json_feed',
  auth_mode text not null default 'public',
  config_json jsonb not null default '{}'::jsonb,
  status text not null default 'active',
  source_quality numeric(5, 4) not null default 0.7,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint connector_instances_source_type_check check (
    source_type in ('aggregator', 'ats', 'company_feed', 'manual', 'unknown')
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
  target_key text not null,
  target_type text not null,
  target_url text,
  enabled boolean not null default true,
  refresh_interval_minutes integer not null default 240,
  input_json jsonb not null default '{}'::jsonb,
  cursor_json jsonb not null default '{}'::jsonb,
  rate_limit_json jsonb not null default '{}'::jsonb,
  last_enqueued_at timestamptz,
  last_success_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crawl_targets_connector_target_key unique (connector_instance_id, target_key)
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
    trigger_mode in ('scheduled', 'manual', 'backfill')
  ),
  constraint crawl_runs_status_check check (
    status in ('queued', 'running', 'completed', 'failed', 'cancelled')
  )
);

create table if not exists crawl_tasks (
  id uuid primary key default gen_random_uuid(),
  crawl_run_id uuid not null references crawl_runs(id) on delete cascade,
  connector_instance_id uuid not null references connector_instances(id) on delete cascade,
  crawl_target_id uuid references crawl_targets(id) on delete set null,
  task_kind text not null default 'fetch_target',
  status text not null default 'queued',
  priority integer not null default 100,
  attempt_count integer not null default 0,
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  input_json jsonb not null default '{}'::jsonb,
  output_json jsonb not null default '{}'::jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crawl_tasks_status_check check (
    status in ('queued', 'running', 'completed', 'failed', 'retryable', 'skipped')
  )
);

create table if not exists global_jobs (
  id uuid primary key default gen_random_uuid(),
  canonical_key text not null unique,
  title text not null,
  company text not null,
  location text,
  workplace_type text,
  compensation_text text,
  description text not null default '',
  description_preview text,
  requirements text[] not null default '{}'::text[],
  seniority text,
  tags text[] not null default '{}'::text[],
  fit_score numeric(5, 2),
  apply_url text,
  source_url text,
  source_id uuid references connector_instances(id) on delete set null,
  source_quality numeric(5, 4) not null default 0.7,
  provenance_complete boolean not null default false,
  active boolean not null default true,
  posted_at timestamptz,
  fetched_at timestamptz not null default now(),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  search_document tsvector not null default ''::tsvector,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists job_provenance (
  id uuid primary key default gen_random_uuid(),
  global_job_id uuid not null references global_jobs(id) on delete cascade,
  connector_instance_id uuid references connector_instances(id) on delete set null,
  source_name text not null,
  connector_type text not null default 'unknown',
  source_url text not null default '',
  source_quality numeric(5, 4),
  failure_count integer not null default 0,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists source_metrics (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references connector_instances(id) on delete cascade,
  fetched_count integer not null default 0,
  accepted_count integer not null default 0,
  duplicate_count integer not null default 0,
  stale_count integer not null default 0,
  failure_count integer not null default 0,
  last_success_at timestamptz,
  quality numeric(5, 4) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint source_metrics_source_key unique (source_id)
);

create table if not exists user_job_state (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  global_job_id uuid not null references global_jobs(id) on delete cascade,
  state text not null default 'saved',
  application_id uuid,
  checklist jsonb not null default '{}'::jsonb,
  notes text,
  outcome text,
  saved_at timestamptz,
  dismissed_at timestamptz,
  apply_prep_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_job_state_state_check check (
    state in ('open', 'saved', 'dismissed', 'apply_prep', 'submitted', 'interview', 'offer', 'rejected', 'closed', 'withdrawn', 'no_response')
  ),
  constraint user_job_state_user_job_key unique (user_id, global_job_id)
);

create table if not exists resume_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  kind text not null default 'tailored',
  target_role text,
  target_company text,
  notes text,
  tex_source text not null,
  selected_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resume_versions_id_user_key unique (id, user_id),
  constraint resume_versions_kind_check check (kind in ('base', 'tailored', 'generated'))
);

create table if not exists latex_compile_artifacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resume_version_id uuid not null references resume_versions(id) on delete cascade,
  status text not null default 'queued',
  source_hash text not null default '',
  compiler_adapter text not null default 'careerctrl-worker',
  pdf_storage_bucket text,
  pdf_storage_path text,
  error_summary text,
  log_summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint latex_compile_artifacts_resume_owner_fk
    foreign key (resume_version_id, user_id) references resume_versions(id, user_id) on delete cascade,
  constraint latex_compile_artifacts_status_check check (
    status in ('queued', 'running', 'succeeded', 'failed', 'stale')
  )
);

alter table applications
  add column if not exists global_job_id uuid references global_jobs(id) on delete set null,
  add column if not exists application_phase text not null default 'saved',
  add column if not exists checklist jsonb not null default '{}'::jsonb,
  add column if not exists selected_resume_version_id uuid references resume_versions(id) on delete set null,
  add column if not exists submitted_at timestamptz,
  add column if not exists outcome text;

alter table applications alter column job_id drop not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'applications_id_user_key'
  ) then
    alter table applications add constraint applications_id_user_key unique (id, user_id);
  end if;
end;
$$;

create table if not exists application_resume_selections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references applications(id) on delete cascade,
  resume_version_id uuid not null references resume_versions(id) on delete cascade,
  selected_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint application_resume_selections_application_owner_fk
    foreign key (application_id, user_id) references applications(id, user_id) on delete cascade,
  constraint application_resume_selections_resume_owner_fk
    foreign key (resume_version_id, user_id) references resume_versions(id, user_id) on delete cascade,
  constraint application_resume_selections_application_key unique (application_id)
);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'resume_versions_id_user_key'
  ) then
    alter table resume_versions add constraint resume_versions_id_user_key unique (id, user_id);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'latex_compile_artifacts_resume_owner_fk'
  ) then
    alter table latex_compile_artifacts
      add constraint latex_compile_artifacts_resume_owner_fk
      foreign key (resume_version_id, user_id) references resume_versions(id, user_id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'application_resume_selections_application_owner_fk'
  ) then
    alter table application_resume_selections
      add constraint application_resume_selections_application_owner_fk
      foreign key (application_id, user_id) references applications(id, user_id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'application_resume_selections_resume_owner_fk'
  ) then
    alter table application_resume_selections
      add constraint application_resume_selections_resume_owner_fk
      foreign key (resume_version_id, user_id) references resume_versions(id, user_id) on delete cascade;
  end if;
end;
$$;

alter table user_job_state
  drop constraint if exists user_job_state_application_fk;

alter table user_job_state
  add constraint user_job_state_application_fk
  foreign key (application_id) references applications(id) on delete set null;

create or replace function global_jobs_search_document_update()
returns trigger
language plpgsql
as $$
begin
  new.search_document :=
    setweight(to_tsvector('english', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.company, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.location, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.description_preview, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.description, '')), 'C') ||
    setweight(to_tsvector('english', array_to_string(new.tags, ' ')), 'B');
  return new;
end;
$$;

drop trigger if exists global_jobs_search_document_trigger on global_jobs;
create trigger global_jobs_search_document_trigger
before insert or update of title, company, location, description_preview, description, tags
on global_jobs
for each row
execute function global_jobs_search_document_update();

create index if not exists global_jobs_active_fetched_idx on global_jobs(active, fetched_at desc, id desc);
create index if not exists global_jobs_source_fetched_idx on global_jobs(source_id, fetched_at desc);
create index if not exists global_jobs_quality_fetched_idx on global_jobs(source_quality desc, fetched_at desc);
create index if not exists global_jobs_search_idx on global_jobs using gin(search_document);
create index if not exists global_jobs_title_trgm_idx on global_jobs using gin(title gin_trgm_ops);
create index if not exists global_jobs_company_trgm_idx on global_jobs using gin(company gin_trgm_ops);
create index if not exists crawl_tasks_status_available_idx on crawl_tasks(status, available_at, priority, created_at);
create index if not exists crawl_runs_target_status_idx on crawl_runs(crawl_target_id, status);
create index if not exists user_job_state_user_state_idx on user_job_state(user_id, state, updated_at desc);
create index if not exists applications_user_global_idx on applications(user_id, global_job_id);
create index if not exists resume_versions_user_updated_idx on resume_versions(user_id, updated_at desc);
create index if not exists latex_compile_artifacts_resume_created_idx on latex_compile_artifacts(resume_version_id, created_at desc);
create index if not exists job_provenance_job_idx on job_provenance(global_job_id, fetched_at desc);

alter table connector_instances enable row level security;
alter table crawl_targets enable row level security;
alter table crawl_runs enable row level security;
alter table crawl_tasks enable row level security;
alter table global_jobs enable row level security;
alter table job_provenance enable row level security;
alter table source_metrics enable row level security;
alter table user_job_state enable row level security;
alter table resume_versions enable row level security;
alter table latex_compile_artifacts enable row level security;
alter table application_resume_selections enable row level security;

create or replace view source_summaries as
select
  id,
  name,
  source_type,
  source_quality,
  status,
  last_success_at,
  last_failure_at
from connector_instances;

revoke select on connector_instances from authenticated;
revoke select on crawl_targets from authenticated;
grant select on source_summaries to authenticated;

drop policy if exists "Authenticated users can read connector summaries" on connector_instances;

drop policy if exists "Authenticated users can read global jobs" on global_jobs;
create policy "Authenticated users can read global jobs" on global_jobs
  for select to authenticated using (true);

drop policy if exists "Authenticated users can read job provenance" on job_provenance;
create policy "Authenticated users can read job provenance" on job_provenance
  for select to authenticated using (true);

drop policy if exists "Authenticated users can read source metrics" on source_metrics;
create policy "Authenticated users can read source metrics" on source_metrics
  for select to authenticated using (true);

drop policy if exists "Users can manage own job state" on user_job_state;
create policy "Users can manage own job state" on user_job_state
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can manage own resume versions" on resume_versions;
create policy "Users can manage own resume versions" on resume_versions
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can manage own compile artifacts" on latex_compile_artifacts;
create policy "Users can manage own compile artifacts" on latex_compile_artifacts
  using (
    auth.uid() = user_id
    and exists (
      select 1
      from resume_versions owned_resume
      where owned_resume.id = latex_compile_artifacts.resume_version_id
        and owned_resume.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from resume_versions owned_resume
      where owned_resume.id = latex_compile_artifacts.resume_version_id
        and owned_resume.user_id = auth.uid()
    )
  );

drop policy if exists "Users can manage own application resume selections" on application_resume_selections;
create policy "Users can manage own application resume selections" on application_resume_selections
  using (
    auth.uid() = user_id
    and exists (
      select 1
      from applications owned_application
      where owned_application.id = application_resume_selections.application_id
        and owned_application.user_id = auth.uid()
    )
    and exists (
      select 1
      from resume_versions owned_resume
      where owned_resume.id = application_resume_selections.resume_version_id
        and owned_resume.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from applications owned_application
      where owned_application.id = application_resume_selections.application_id
        and owned_application.user_id = auth.uid()
    )
    and exists (
      select 1
      from resume_versions owned_resume
      where owned_resume.id = application_resume_selections.resume_version_id
        and owned_resume.user_id = auth.uid()
    )
  );

insert into storage.buckets (id, name, public)
values ('resume-artifacts', 'resume-artifacts', false)
on conflict (id) do nothing;

drop policy if exists "Users can read own resume artifacts" on storage.objects;
create policy "Users can read own resume artifacts" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'resume-artifacts'
    and auth.uid()::text = split_part(name, '/', 1)
  );
