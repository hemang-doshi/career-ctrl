create table user_onboarding_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade unique,
  target_roles text[] not null default '{}',
  seniority text not null default '',
  industries text[] not null default '{}',
  company_stages text[] not null default '{}',
  work_modes text[] not null default '{}',
  locations text[] not null default '{}',
  relocation_preference text not null default '',
  work_authorization text not null default '',
  sponsorship_requirement text not null default '',
  notice_period text not null default '',
  compensation_range text not null default '',
  dealbreakers text[] not null default '{}',
  schedule_constraints text[] not null default '{}',
  top_skills text[] not null default '{}',
  strongest_stories text[] not null default '{}',
  leadership_examples text[] not null default '{}',
  impact_examples text[] not null default '{}',
  default_answers jsonb not null default '{}'::jsonb,
  application_preferences jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index user_onboarding_profiles_user_id_idx on user_onboarding_profiles(user_id);

alter table user_onboarding_profiles enable row level security;

create policy "Users can manage own onboarding profile"
  on user_onboarding_profiles
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
