alter table if exists connector_instances
add column if not exists metadata_json jsonb not null default '{}'::jsonb;
