create or replace function jobs_claim_crawl_tasks(
  p_limit integer default 1,
  p_locked_at timestamptz default now()
)
returns setof crawl_tasks
language plpgsql
as $$
begin
  return query
  with picked as (
    select id
    from crawl_tasks
    where status in ('queued', 'retryable')
      and available_at <= p_locked_at
    order by priority desc, available_at asc, created_at asc
    for update skip locked
    limit greatest(coalesce(p_limit, 1), 1)
  )
  update crawl_tasks as task
  set status = 'running',
      attempt_count = task.attempt_count + 1,
      locked_at = p_locked_at,
      updated_at = p_locked_at
  from picked
  where task.id = picked.id
  returning task.*;
end;
$$;

create or replace function jobs_refresh_crawl_run_state(
  p_crawl_run_id uuid,
  p_now timestamptz default now()
)
returns crawl_runs
language plpgsql
as $$
declare
  v_counts record;
  v_status text;
  v_run crawl_runs%rowtype;
begin
  select
    count(*) filter (where status = 'queued') as queued_count,
    count(*) filter (where status = 'running') as running_count,
    count(*) filter (where status = 'retryable') as retryable_count,
    count(*) filter (where status = 'completed') as completed_count,
    count(*) filter (where status = 'failed') as failed_count,
    count(*) filter (where status = 'skipped') as skipped_count,
    count(*) as total_count
  into v_counts
  from crawl_tasks
  where crawl_run_id = p_crawl_run_id;

  if coalesce(v_counts.failed_count, 0) > 0 then
    v_status := 'failed';
  elsif coalesce(v_counts.queued_count, 0) > 0
    or coalesce(v_counts.running_count, 0) > 0
    or coalesce(v_counts.retryable_count, 0) > 0 then
    v_status := 'running';
  else
    v_status := 'completed';
  end if;

  update crawl_runs
  set status = v_status,
      started_at = coalesce(started_at, p_now),
      completed_at = case when v_status in ('completed', 'failed', 'cancelled') then p_now else null end,
      stats_json = jsonb_build_object(
        'queued', coalesce(v_counts.queued_count, 0),
        'running', coalesce(v_counts.running_count, 0),
        'retryable', coalesce(v_counts.retryable_count, 0),
        'completed', coalesce(v_counts.completed_count, 0),
        'failed', coalesce(v_counts.failed_count, 0),
        'skipped', coalesce(v_counts.skipped_count, 0),
        'total', coalesce(v_counts.total_count, 0)
      ),
      updated_at = p_now
  where id = p_crawl_run_id
  returning * into v_run;

  return v_run;
end;
$$;

create or replace function jobs_get_global_page(
  p_user_id uuid,
  p_page integer default 1,
  p_page_size integer default 100,
  p_status text default 'open',
  p_sort text default 'latest',
  p_query text default null
)
returns table (
  id uuid,
  status text,
  source_url text,
  provider text,
  canonical_url text,
  title text,
  company_name text,
  location_text text,
  description_text text,
  summary_text text,
  remote_mode text,
  employment_type text,
  compensation_json jsonb,
  tags text[],
  source_quality_score numeric,
  active boolean,
  published_at timestamptz,
  first_seen_at timestamptz,
  last_seen_at timestamptz,
  overlay_saved boolean,
  overlay_dismissed boolean,
  overlay_last_action text,
  overlay_saved_at timestamptz,
  overlay_dismissed_at timestamptz,
  overlay_applied_application_id uuid,
  overlay_notes text,
  fit_score numeric,
  fit_band text,
  fit_reasons text[],
  fit_computed_at timestamptz,
  tracker_application_status text,
  total_count bigint
)
language sql
stable
as $$
  with base as (
    select
      job.id,
      state.saved as overlay_saved,
      state.dismissed as overlay_dismissed,
      state.last_action as overlay_last_action,
      state.saved_at as overlay_saved_at,
      state.dismissed_at as overlay_dismissed_at,
      state.applied_application_id as overlay_applied_application_id,
      state.notes as overlay_notes,
      fit.fit_score,
      fit.fit_band,
      fit.reasons as fit_reasons,
      fit.computed_at as fit_computed_at,
      application.status as tracker_application_status,
      provenance.source_url,
      provenance.provider,
      provenance.canonical_url as provenance_canonical_url,
      case
        when coalesce(state.dismissed, false) then 'dismissed'
        when state.applied_application_id is not null or (application.status is not null and application.status <> 'wishlist') then 'applied'
        when coalesce(state.saved, false) then 'saved'
        else 'open'
      end as derived_status,
      job.title,
      job.company_name,
      job.location_text,
      job.description_text,
      job.summary_text,
      job.remote_mode,
      job.employment_type,
      job.compensation_json,
      job.tags,
      job.source_quality_score,
      job.active,
      job.published_at,
      job.first_seen_at,
      job.last_seen_at,
      coalesce(job.canonical_url, provenance.canonical_url) as canonical_url
    from canonical_jobs as job
    left join user_job_state as state
      on state.canonical_job_id = job.id
      and state.user_id = p_user_id
    left join user_fit_overlays as fit
      on fit.canonical_job_id = job.id
      and fit.user_id = p_user_id
    left join applications as application
      on application.id = state.applied_application_id
    left join lateral (
      select link.provider, link.source_url, link.canonical_url
      from job_provenance_links as link
      where link.canonical_job_id = job.id
      order by link.is_primary desc, link.observed_at desc, link.created_at desc
      limit 1
    ) as provenance on true
    where (
      p_query is null
      or btrim(p_query) = ''
      or job.search_document @@ websearch_to_tsquery('english', p_query)
      or job.title ilike '%' || p_query || '%'
      or job.company_name ilike '%' || p_query || '%'
      or job.description_text ilike '%' || p_query || '%'
    )
  ),
  filtered as (
    select *
    from base
    where case
      when coalesce(p_status, 'open') = 'dismissed' then derived_status = 'dismissed'
      when coalesce(p_status, 'open') = 'applied' then derived_status = 'applied'
      when coalesce(p_status, 'open') = 'saved' then derived_status = 'saved'
      else active = true and coalesce(overlay_dismissed, false) = false and derived_status <> 'applied'
    end
  ),
  ranked as (
    select
      filtered.*,
      count(*) over() as total_count
    from filtered
    order by
      case when coalesce(p_sort, 'latest') = 'fit' then coalesce(fit_score, 0) end desc nulls last,
      case when coalesce(p_sort, 'latest') = 'source_quality' then coalesce(source_quality_score, 0) end desc nulls last,
      last_seen_at desc,
      id desc
    offset (greatest(coalesce(p_page, 1), 1) - 1) * greatest(coalesce(p_page_size, 100), 1)
    limit greatest(coalesce(p_page_size, 100), 1)
  )
  select
    id,
    derived_status as status,
    coalesce(source_url, canonical_url, '') as source_url,
    coalesce(provider, 'unknown') as provider,
    canonical_url,
    title,
    company_name,
    location_text,
    description_text,
    summary_text,
    remote_mode,
    employment_type,
    compensation_json,
    tags,
    source_quality_score,
    active,
    published_at,
    first_seen_at,
    last_seen_at,
    coalesce(overlay_saved, false) as overlay_saved,
    coalesce(overlay_dismissed, false) as overlay_dismissed,
    coalesce(overlay_last_action, 'none') as overlay_last_action,
    overlay_saved_at,
    overlay_dismissed_at,
    overlay_applied_application_id,
    overlay_notes,
    coalesce(fit_score, 0) as fit_score,
    coalesce(fit_band, 'unknown') as fit_band,
    coalesce(fit_reasons, '{}'::text[]) as fit_reasons,
    fit_computed_at,
    tracker_application_status,
    total_count
  from ranked;
$$;
