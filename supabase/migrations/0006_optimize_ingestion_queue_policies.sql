create index ingestion_tasks_result_job_id_idx on ingestion_tasks(result_job_id);
create index ingestion_tasks_result_draft_id_idx on ingestion_tasks(result_draft_id);

drop policy if exists "Users can manage own job sources" on job_sources;
create policy "Users can manage own job sources" on job_sources
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can manage own ingestion runs" on ingestion_runs;
create policy "Users can manage own ingestion runs" on ingestion_runs
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can manage own ingestion tasks" on ingestion_tasks;
create policy "Users can manage own ingestion tasks" on ingestion_tasks
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can manage own raw job documents" on raw_job_documents;
create policy "Users can manage own raw job documents" on raw_job_documents
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
