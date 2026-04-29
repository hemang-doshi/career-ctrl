alter table jobs
  add column if not exists source_type text not null default 'generic',
  add column if not exists source_excerpt text not null default '',
  add column if not exists extraction_metadata jsonb not null default '{}'::jsonb;

alter table capture_drafts
  add column if not exists source_excerpt text not null default '',
  add column if not exists extraction_metadata jsonb not null default '{}'::jsonb;
