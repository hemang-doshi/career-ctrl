create table if not exists tailored_resume_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references applications(id) on delete cascade,
  source_resume_id uuid references resumes(id) on delete set null,
  status text not null default 'drafting',
  is_selected boolean not null default false,
  generated_text text not null default '',
  generation_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tailored_resume_versions_status_check
    check (status in ('drafting', 'ready', 'failed', 'archived'))
);

alter table tailored_resume_versions enable row level security;

drop policy if exists "Users can manage own tailored resume versions" on tailored_resume_versions;
create policy "Users can manage own tailored resume versions" on tailored_resume_versions
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists tailored_resume_versions_user_application_created_idx
  on tailored_resume_versions(user_id, application_id, created_at desc);
create index if not exists tailored_resume_versions_selected_lookup_idx
  on tailored_resume_versions(user_id, application_id, is_selected)
  where is_selected = true;
create unique index if not exists tailored_resume_versions_user_application_selected_key
  on tailored_resume_versions(user_id, application_id)
  where is_selected = true;

create table if not exists auto_apply_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references applications(id) on delete cascade,
  tailored_resume_version_id uuid references tailored_resume_versions(id) on delete set null,
  status text not null default 'drafting',
  error text,
  run_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint auto_apply_runs_status_check
    check (status in ('drafting', 'awaiting_approval', 'approved_to_submit', 'submitted', 'failed', 'cancelled'))
);

alter table auto_apply_runs enable row level security;

drop policy if exists "Users can manage own auto apply runs" on auto_apply_runs;
create policy "Users can manage own auto apply runs" on auto_apply_runs
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists auto_apply_runs_user_application_created_idx
  on auto_apply_runs(user_id, application_id, created_at desc);
create index if not exists auto_apply_runs_user_status_created_idx
  on auto_apply_runs(user_id, status, created_at desc);
