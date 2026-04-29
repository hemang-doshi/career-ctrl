create table job_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  label text not null,
  config_json jsonb not null default '{}'::jsonb,
  enabled boolean not null default true,
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_sources_type_check check (type in ('manual', 'url', 'saved_search', 'ats_company'))
);

create table ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_id uuid references job_sources(id) on delete set null,
  status text not null default 'queued',
  started_at timestamptz,
  completed_at timestamptz,
  stats_json jsonb not null default '{}'::jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ingestion_runs_status_check check (status in ('queued', 'running', 'completed', 'failed', 'cancelled'))
);

create table ingestion_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  run_id uuid references ingestion_runs(id) on delete cascade,
  source_id uuid references job_sources(id) on delete set null,
  url text,
  status text not null default 'queued',
  attempts integer not null default 0,
  error text,
  locked_at timestamptz,
  result_job_id uuid references jobs(id) on delete set null,
  result_draft_id uuid references capture_drafts(id) on delete set null,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ingestion_tasks_status_check check (status in ('queued', 'running', 'completed', 'failed', 'skipped'))
);

create table raw_job_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references ingestion_tasks(id) on delete set null,
  source_url text,
  raw_text text,
  raw_html_storage_path text,
  content_hash text,
  fetched_at timestamptz not null default now(),
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index job_sources_user_id_idx on job_sources(user_id);
create index job_sources_user_id_enabled_idx on job_sources(user_id, enabled);
create index job_sources_user_id_type_idx on job_sources(user_id, type);

create index ingestion_runs_user_id_idx on ingestion_runs(user_id);
create index ingestion_runs_source_id_idx on ingestion_runs(source_id);
create index ingestion_runs_user_id_status_idx on ingestion_runs(user_id, status);
create index ingestion_runs_created_at_idx on ingestion_runs(created_at desc);

create index ingestion_tasks_user_id_idx on ingestion_tasks(user_id);
create index ingestion_tasks_run_id_idx on ingestion_tasks(run_id);
create index ingestion_tasks_source_id_idx on ingestion_tasks(source_id);
create index ingestion_tasks_status_idx on ingestion_tasks(status);
create index ingestion_tasks_created_at_idx on ingestion_tasks(created_at desc);

create index raw_job_documents_user_id_idx on raw_job_documents(user_id);
create index raw_job_documents_task_id_idx on raw_job_documents(task_id);
create index raw_job_documents_content_hash_idx on raw_job_documents(content_hash);
create index raw_job_documents_created_at_idx on raw_job_documents(created_at desc);

alter table job_sources enable row level security;
alter table ingestion_runs enable row level security;
alter table ingestion_tasks enable row level security;
alter table raw_job_documents enable row level security;

create policy "Users can manage own job sources" on job_sources
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can manage own ingestion runs" on ingestion_runs
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can manage own ingestion tasks" on ingestion_tasks
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can manage own raw job documents" on raw_job_documents
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
