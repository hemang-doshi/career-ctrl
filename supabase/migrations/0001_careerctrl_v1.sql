create type application_status as enum ('wishlist', 'applied', 'interview', 'offer', 'rejected');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  company text not null,
  location text,
  source_url text,
  description text,
  confidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null references jobs(id) on delete cascade,
  status application_status not null default 'wishlist',
  applied_date date,
  notes text not null default '',
  contact text,
  interview_date timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table capture_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_url text not null,
  extracted_fields jsonb not null default '{}'::jsonb,
  confidence jsonb not null default '{}'::jsonb,
  review_status text not null default 'needs_review',
  created_at timestamptz not null default now()
);

create table resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_path text,
  original_filename text not null,
  extracted_text text not null default '',
  parsed_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table analysis_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resume_id uuid references resumes(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  score integer not null,
  feedback jsonb not null,
  provider_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index jobs_user_id_created_at_idx on jobs(user_id, created_at desc);
create index applications_user_id_status_idx on applications(user_id, status);
create index capture_drafts_user_id_review_status_idx on capture_drafts(user_id, review_status);
create index resumes_user_id_created_at_idx on resumes(user_id, created_at desc);
create index analysis_runs_user_id_created_at_idx on analysis_runs(user_id, created_at desc);

alter table profiles enable row level security;
alter table jobs enable row level security;
alter table applications enable row level security;
alter table capture_drafts enable row level security;
alter table resumes enable row level security;
alter table analysis_runs enable row level security;

create policy "Users can manage own profile" on profiles using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users can manage own jobs" on jobs using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can manage own applications" on applications using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can manage own capture drafts" on capture_drafts using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can manage own resumes" on resumes using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can manage own analysis runs" on analysis_runs using (auth.uid() = user_id) with check (auth.uid() = user_id);
