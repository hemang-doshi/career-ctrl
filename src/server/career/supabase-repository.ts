import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CareerServiceError,
  decodeCursor,
  defaultChecklist,
  type ApplyQueueRow,
  type ApplicationSubmissionReadinessRow,
  type CareerRepository,
  type CompileArtifactRow,
  type CorpusHealthRow,
  type OpportunityListInput,
  type OpportunityListResult,
  type OpportunityRow,
  type ResumeVersionRow,
  type ResumeVersionWriteInput,
  type SourceRow,
} from "./services";
import type { Checklist, OpportunityState, SourceMetric } from "@/features/career/shared/types";

type SupabaseErrorLike = {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
};

export class SupabaseCareerRepository implements CareerRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async listOpportunityRecords(
    input: OpportunityListInput & { limit: number },
  ): Promise<OpportunityListResult> {
    const offset = decodeCursor(input.cursor);
    const state = input.state ?? "open";
    const stateIds = state === "open" ? null : await this.getJobIdsForState(input.userId, state);

    if (stateIds && stateIds.length === 0) {
      return { rows: [], totalEstimate: 0, offset, hasNext: false };
    }

    let query = this.supabase
      .from("global_jobs")
      .select(
        `
          id,
          title,
          company,
          location,
          workplace_type,
          compensation_text,
          description,
          description_preview,
          tags,
          fit_score,
          posted_at,
          fetched_at,
          apply_url,
          source_quality,
          provenance_complete,
          source_id,
          user_job_state (
            state,
            application_id,
            checklist,
            notes,
            outcome,
            updated_at
          )
        `,
        { count: "estimated" },
      )
      .eq("active", true);

    if (stateIds) {
      query = query.in("id", stateIds);
    }

    if (input.source && input.source !== "all") {
      query = query.eq("source_id", input.source);
    }

    const fetchedAfter = freshnessCutoff(input.freshness);
    if (fetchedAfter) {
      query = query.gte("fetched_at", fetchedAfter);
    }

    const search = sanitizeSearch(input.search);
    if (search) {
      query = query.or(
        `title.ilike.%${search}%,company.ilike.%${search}%,location.ilike.%${search}%,description.ilike.%${search}%`,
      );
    }

    if (input.sort === "freshest") {
      query = query.order("fetched_at", { ascending: false }).order("id", { ascending: false });
    } else if (input.sort === "source_quality") {
      query = query.order("source_quality", { ascending: false }).order("fetched_at", {
        ascending: false,
      });
    } else {
      query = query.order("fit_score", { ascending: false }).order("fetched_at", {
        ascending: false,
      });
    }

    const { data, error, count } = await query.range(offset, offset + input.limit);
    if (error) throwSupabaseError("Opportunities could not be listed", error);

    const hydratedRows = await this.hydrateOpportunitySources((data ?? []) as OpportunityRow[]);
    const rows = hydratedRows.filter((row) => {
      const stateRows = normalizeArray(row.user_job_state);
      if (state === "open") return !stateRows.some((item) => item.state === "dismissed");
      return true;
    });

    return {
      rows: rows.slice(0, input.limit),
      totalEstimate: count ?? rows.length,
      offset,
      hasNext: rows.length > input.limit,
    };
  }

  async listSources(): Promise<SourceRow[]> {
    const { data, error } = await this.supabase
      .from("source_summaries")
      .select("id, name, source_type, source_quality, status, last_success_at, last_failure_at")
      .order("name", { ascending: true });

    if (error) throwSupabaseError("Opportunity sources could not be listed", error);
    return (data ?? []) as SourceRow[];
  }

  async getOpportunityRecord(id: string): Promise<OpportunityRow | null> {
    const { data, error } = await this.supabase
      .from("global_jobs")
      .select(
        `
          id,
          title,
          company,
          location,
          workplace_type,
          compensation_text,
          description,
          description_preview,
          requirements,
          seniority,
          tags,
          fit_score,
          posted_at,
          fetched_at,
          apply_url,
          source_quality,
          provenance_complete,
          source_id,
          user_job_state (
            state,
            application_id,
            checklist,
            notes,
            outcome,
            updated_at
          ),
          job_provenance (
            source_name,
            connector_type,
            fetched_at,
            source_quality,
            failure_count
          )
        `,
      )
      .eq("id", id)
      .maybeSingle();

    if (error) throwSupabaseError("Opportunity detail could not be loaded", error);
    const rows = await this.hydrateOpportunitySources(data ? [data as OpportunityRow] : []);
    return rows[0] ?? null;
  }

  async upsertUserJobState(input: {
    userId: string;
    globalJobId: string;
    state: OpportunityState;
    applicationId?: string | null;
    checklist?: Checklist;
    now: string;
  }): Promise<void> {
    const payload = {
      user_id: input.userId,
      global_job_id: input.globalJobId,
      state: input.state,
      application_id: input.applicationId ?? null,
      checklist: input.checklist ?? undefined,
      saved_at: input.state === "saved" ? input.now : undefined,
      dismissed_at: input.state === "dismissed" ? input.now : null,
      apply_prep_at: input.state === "apply_prep" ? input.now : undefined,
      submitted_at: input.state === "submitted" ? input.now : undefined,
      updated_at: input.now,
    };

    const { error } = await this.supabase
      .from("user_job_state")
      .upsert(payload, { onConflict: "user_id,global_job_id" });

    if (error) throwSupabaseError("Opportunity state could not be updated", error);
  }

  async ensureApplication(input: {
    userId: string;
    globalJobId: string;
    now: string;
  }): Promise<{ id: string }> {
    const { data: existing, error: existingError } = await this.supabase
      .from("applications")
      .select("id")
      .eq("user_id", input.userId)
      .eq("global_job_id", input.globalJobId)
      .maybeSingle();

    if (existingError) throwSupabaseError("Application prep could not be loaded", existingError);
    if (existing?.id) return { id: String(existing.id) };

    const { data, error } = await this.supabase
      .from("applications")
      .insert({
        user_id: input.userId,
        global_job_id: input.globalJobId,
        application_phase: "apply_prep",
        status: "wishlist",
        checklist: defaultChecklist(),
        notes: "",
        created_at: input.now,
        updated_at: input.now,
      })
      .select("id")
      .single();

    if (error || !data) {
      throwSupabaseError("Application prep could not be created", error);
    }

    return { id: String(data.id) };
  }

  async listApplyQueueRows(userId: string): Promise<ApplyQueueRow[]> {
    const { data: states, error } = await this.supabase
      .from("user_job_state")
      .select("id, global_job_id, state, application_id, checklist, notes, outcome, updated_at")
      .eq("user_id", userId)
      .in("state", [
        "saved",
        "apply_prep",
        "submitted",
        "interview",
        "offer",
        "rejected",
        "closed",
        "withdrawn",
        "no_response",
      ])
      .order("updated_at", { ascending: false });

    if (error) throwSupabaseError("Apply queue state could not be listed", error);

    const stateRows = (states ?? []) as Array<Record<string, unknown>>;
    const jobIds = stateRows.map((row) => String(row.global_job_id)).filter(Boolean);
    if (jobIds.length === 0) return [];

    const [jobs, applications] = await Promise.all([
      this.listJobsByIds(jobIds),
      this.listApplicationsByJobIds(userId, jobIds),
    ]);
    const resumeVersionIds = applications
      .map((item) => item.selected_resume_version_id)
      .filter((value): value is string => typeof value === "string" && value.length > 0);
    const resumes = await this.listResumeRowsByIds(userId, resumeVersionIds);

    return stateRows.flatMap((stateRow) => {
      const globalJobId = String(stateRow.global_job_id);
      const job = jobs.get(globalJobId);
      if (!job) return [];

      const application =
        applications.find((item) => item.id === stateRow.application_id) ??
        applications.find((item) => item.global_job_id === globalJobId);
      const selectedResumeVersionId =
        typeof application?.selected_resume_version_id === "string"
          ? application.selected_resume_version_id
          : null;
      const selectedResume = selectedResumeVersionId ? resumes.get(selectedResumeVersionId) : null;
      const compileRows = normalizeArray(selectedResume?.latex_compile_artifacts);
      const latestCompile = compileRows[0] ?? null;

      return [
        {
          applicationId: application?.id ? String(application.id) : String(stateRow.id),
          opportunity: job,
          state: normalizeOpportunityState(stateRow.state),
          selectedResumeVersionId,
          selectedResumeVersionName: selectedResume?.name ?? null,
          selectedResumeCompileStatus: normalizeCompileStatus(latestCompile?.status),
          checklist: objectValue(application?.checklist ?? stateRow.checklist),
          updatedAt: stringOrNull(application?.updated_at ?? stateRow.updated_at),
          outcome: normalizeOpportunityState(application?.outcome ?? stateRow.outcome),
          notes: stringOrNull(application?.notes ?? stateRow.notes),
        },
      ];
    });
  }

  async updateApplication(input: {
    userId: string;
    applicationId: string;
    selectedResumeVersionId?: string | null;
    checklist?: Partial<Checklist>;
    state?: OpportunityState;
    submittedAt?: string | null;
    outcome?: OpportunityState | null;
    now?: string;
  }): Promise<void> {
    const now = input.now ?? new Date().toISOString();
    const { data: application, error: loadError } = await this.supabase
      .from("applications")
      .select("id, global_job_id, checklist")
      .eq("id", input.applicationId)
      .eq("user_id", input.userId)
      .maybeSingle();

    if (loadError) throwSupabaseError("Application could not be loaded", loadError);
    if (!application) {
      throw new CareerServiceError("Application was not found.", {
        code: "application_not_found",
        status: 404,
      });
    }

    const nextChecklist = {
      ...defaultChecklist(),
      ...objectValue(application.checklist),
      ...(input.checklist ?? {}),
    };
    const patch: Record<string, unknown> = {
      updated_at: now,
      checklist: nextChecklist,
    };

    if (input.selectedResumeVersionId !== undefined) {
      patch.selected_resume_version_id = input.selectedResumeVersionId;
      patch.checklist = {
        ...nextChecklist,
        resumeSelected: Boolean(input.selectedResumeVersionId),
        compiledPdfReady: Boolean(input.selectedResumeVersionId),
      };
    }
    if (input.state) patch.application_phase = input.state;
    if (input.submittedAt) {
      patch.application_phase = "submitted";
      patch.status = "applied";
      patch.submitted_at = input.submittedAt;
      patch.applied_date = input.submittedAt.slice(0, 10);
    }
    if (input.outcome) {
      patch.outcome = input.outcome;
      patch.application_phase = input.outcome;
    }

    const { error } = await this.supabase
      .from("applications")
      .update(patch)
      .eq("id", input.applicationId)
      .eq("user_id", input.userId);

    if (error) throwSupabaseError("Application could not be updated", error);

    if (input.selectedResumeVersionId !== undefined) {
      const { error: selectionError } = await this.supabase
        .from("application_resume_selections")
        .upsert(
          {
            user_id: input.userId,
            application_id: input.applicationId,
            resume_version_id: input.selectedResumeVersionId,
            selected_at: now,
          },
          { onConflict: "application_id" },
        );
      if (selectionError) throwSupabaseError("Resume selection could not be saved", selectionError);
    }

    const globalJobId = stringOrNull(application.global_job_id);
    if (globalJobId && (input.state || input.submittedAt || input.outcome || input.checklist)) {
      await this.upsertUserJobState({
        userId: input.userId,
        globalJobId,
        state: input.submittedAt ? "submitted" : (input.outcome ?? input.state ?? "apply_prep"),
        applicationId: input.applicationId,
        checklist: objectValue(patch.checklist) as Checklist,
        now,
      });
    }
  }

  async listResumeVersionRows(userId: string): Promise<ResumeVersionRow[]> {
    const { data, error } = await this.supabase
      .from("resume_versions")
      .select(
        `
          id,
          name,
          kind,
          target_role,
          target_company,
          notes,
          tex_source,
          selected_default,
          updated_at,
          latex_compile_artifacts:latex_compile_artifacts!latex_compile_artifacts_resume_version_id_fkey (
            id,
            status,
            pdf_storage_path,
            error_summary,
            created_at,
            updated_at
          )
        `,
      )
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .order("created_at", {
        referencedTable: "latex_compile_artifacts",
        ascending: false,
      });

    if (error) throwSupabaseError("Resume versions could not be listed", error);
    return (data ?? []) as ResumeVersionRow[];
  }

  async getResumeVersionRow(userId: string, resumeVersionId: string): Promise<ResumeVersionRow | null> {
    const { data, error } = await this.supabase
      .from("resume_versions")
      .select(
        "id, name, kind, target_role, target_company, notes, tex_source, selected_default, updated_at",
      )
      .eq("id", resumeVersionId)
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throwSupabaseError("Resume version could not be loaded", error);
    return (data as ResumeVersionRow | null) ?? null;
  }

  async createResumeVersion(
    input: ResumeVersionWriteInput & { userId: string; now: string },
  ): Promise<ResumeVersionRow> {
    const { data, error } = await this.supabase
      .from("resume_versions")
      .insert({
        user_id: input.userId,
        name: input.name.trim(),
        kind: input.kind,
        target_role: input.targetRole ?? null,
        target_company: input.targetCompany ?? null,
        notes: input.notes ?? null,
        tex_source: input.texSource,
        selected_default: input.selectedDefault ?? false,
        created_at: input.now,
        updated_at: input.now,
      })
      .select(
        "id, name, kind, target_role, target_company, notes, tex_source, selected_default, updated_at",
      )
      .single();

    if (error || !data) throwSupabaseError("Resume version could not be created", error);
    return data as ResumeVersionRow;
  }

  async updateResumeVersion(
    input: Partial<ResumeVersionWriteInput> & {
      userId: string;
      resumeVersionId: string;
      now: string;
    },
  ): Promise<ResumeVersionRow> {
    const patch: Record<string, unknown> = {
      updated_at: input.now,
    };
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.kind !== undefined) patch.kind = input.kind;
    if (input.targetRole !== undefined) patch.target_role = input.targetRole;
    if (input.targetCompany !== undefined) patch.target_company = input.targetCompany;
    if (input.notes !== undefined) patch.notes = input.notes;
    if (input.texSource !== undefined) patch.tex_source = input.texSource;
    if (input.selectedDefault !== undefined) patch.selected_default = input.selectedDefault;

    const { data, error } = await this.supabase
      .from("resume_versions")
      .update(patch)
      .eq("id", input.resumeVersionId)
      .eq("user_id", input.userId)
      .select(
        "id, name, kind, target_role, target_company, notes, tex_source, selected_default, updated_at",
      )
      .single();

    if (error || !data) throwSupabaseError("Resume version could not be updated", error);
    return data as ResumeVersionRow;
  }

  async insertCompileArtifact(input: {
    userId: string;
    resumeVersionId: string;
    sourceHash: string;
    now: string;
  }): Promise<CompileArtifactRow> {
    const { data, error } = await this.supabase
      .from("latex_compile_artifacts")
      .insert({
        user_id: input.userId,
        resume_version_id: input.resumeVersionId,
        status: "queued",
        source_hash: input.sourceHash,
        compiler_adapter: "careerctrl-worker",
        created_at: input.now,
        updated_at: input.now,
      })
      .select("id, status, pdf_storage_path, error_summary, created_at, updated_at")
      .single();

    if (error || !data) throwSupabaseError("Compile request could not be created", error);
    return data as CompileArtifactRow;
  }

  async getCompileArtifact(input: {
    userId: string;
    resumeVersionId: string;
    compileId: string;
  }): Promise<CompileArtifactRow | null> {
    const { data, error } = await this.supabase
      .from("latex_compile_artifacts")
      .select("id, status, pdf_storage_path, error_summary, created_at, updated_at")
      .eq("id", input.compileId)
      .eq("resume_version_id", input.resumeVersionId)
      .eq("user_id", input.userId)
      .maybeSingle();

    if (error) throwSupabaseError("Compile status could not be loaded", error);
    return (data as CompileArtifactRow | null) ?? null;
  }

  async getApplicationSubmissionReadiness(input: {
    userId: string;
    applicationId: string;
  }): Promise<ApplicationSubmissionReadinessRow | null> {
    const { data: application, error } = await this.supabase
      .from("applications")
      .select("id, checklist, selected_resume_version_id")
      .eq("id", input.applicationId)
      .eq("user_id", input.userId)
      .maybeSingle();

    if (error) throwSupabaseError("Application readiness could not be loaded", error);
    if (!application) return null;

    const selectedResumeVersionId = stringOrNull(application.selected_resume_version_id);
    let selectedResumeUserId: string | null = null;
    let latestSuccessfulCompile: CompileArtifactRow | null = null;

    if (selectedResumeVersionId) {
      const { data: resume, error: resumeError } = await this.supabase
        .from("resume_versions")
        .select("id, user_id")
        .eq("id", selectedResumeVersionId)
        .maybeSingle();

      if (resumeError) throwSupabaseError("Selected resume ownership could not be loaded", resumeError);
      selectedResumeUserId = stringOrNull(resume?.user_id);

      if (selectedResumeUserId === input.userId) {
        latestSuccessfulCompile = await this.getLatestSuccessfulCompile(
          selectedResumeVersionId,
          input.userId,
        );
      }
    }

    return {
      applicationId: String(application.id),
      checklist: objectValue(application.checklist) as Partial<Checklist>,
      selectedResumeVersionId,
      selectedResumeUserId,
      latestSuccessfulCompile,
    };
  }

  async getLatestSuccessfulCompile(
    resumeVersionId: string,
    userId: string,
  ): Promise<CompileArtifactRow | null> {
    const { data, error } = await this.supabase
      .from("latex_compile_artifacts")
      .select("id, status, pdf_storage_path, error_summary, created_at, updated_at")
      .eq("resume_version_id", resumeVersionId)
      .eq("user_id", userId)
      .eq("status", "succeeded")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throwSupabaseError("Compile artifact could not be loaded", error);
    return (data as CompileArtifactRow | null) ?? null;
  }

  async updateSourceMetric(input: {
    sourceId: string;
    fetchedCount: number;
    acceptedCount: number;
    duplicateCount: number;
    staleCount: number;
    failureCount: number;
    lastSuccessAt?: string | null;
    quality: number;
  }): Promise<void> {
    const { data: existing, error: existingError } = await this.supabase
      .from("source_metrics")
      .select("fetched_count, accepted_count, duplicate_count, stale_count, failure_count")
      .eq("source_id", input.sourceId)
      .maybeSingle();

    if (existingError) throwSupabaseError("Source metrics could not be loaded", existingError);

    const current = objectValue(existing);
    const { error } = await this.supabase.from("source_metrics").upsert(
      {
        source_id: input.sourceId,
        fetched_count: numberValue(current.fetched_count) + input.fetchedCount,
        accepted_count: numberValue(current.accepted_count) + input.acceptedCount,
        duplicate_count: numberValue(current.duplicate_count) + input.duplicateCount,
        stale_count: numberValue(current.stale_count) + input.staleCount,
        failure_count: numberValue(current.failure_count) + input.failureCount,
        last_success_at: input.lastSuccessAt,
        quality: input.quality,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "source_id" },
    );

    if (error) throwSupabaseError("Source metrics could not be updated", error);
  }

  async getCorpusHealth(): Promise<CorpusHealthRow> {
    const now = Date.now();
    const freshCutoff = new Date(now - 72 * 60 * 60 * 1000).toISOString();

    const [active, fresh, tasks, sources] = await Promise.all([
      this.supabase.from("global_jobs").select("id", { count: "estimated", head: true }).eq("active", true),
      this.supabase
        .from("global_jobs")
        .select("id", { count: "estimated", head: true })
        .eq("active", true)
        .gte("fetched_at", freshCutoff),
      this.supabase
        .from("crawl_tasks")
        .select("id", { count: "estimated", head: true })
        .in("status", ["queued", "retryable", "running"]),
      this.supabase
        .from("source_metrics")
        .select(
          `
            id,
            source_id,
            fetched_count,
            accepted_count,
            duplicate_count,
            stale_count,
            failure_count,
            last_success_at,
            quality
          `,
        )
        .order("updated_at", { ascending: false }),
    ]);

    if (active.error) throwSupabaseError("Corpus active count could not be loaded", active.error);
    if (fresh.error) throwSupabaseError("Corpus freshness count could not be loaded", fresh.error);
    if (tasks.error) throwSupabaseError("Worker queue depth could not be loaded", tasks.error);
    if (sources.error) throwSupabaseError("Source metrics could not be loaded", sources.error);

    const sourceSummaries = await this.sourceRowsByIds(
      ((sources.data ?? []) as Array<Record<string, unknown>>)
        .map((row) => stringOrNull(row.source_id))
        .filter((value): value is string => Boolean(value)),
    );
    const mappedSources = ((sources.data ?? []) as Array<Record<string, unknown>>).map((row) =>
      mapSourceMetric(row, sourceSummaries.get(String(row.source_id))),
    );
    const lastSuccessAt =
      mappedSources
        .map((source) => source.lastSuccessAt)
        .filter((value): value is string => Boolean(value))
        .sort()
        .at(-1) ?? null;

    return {
      activeOpportunities: active.count ?? 0,
      freshOpportunities: fresh.count ?? 0,
      failedSources: mappedSources.filter((source) => source.failureCount > 0).length,
      queueDepth: tasks.count ?? 0,
      lastSuccessAt,
      sources: mappedSources,
    };
  }

  async createSignedPdfUrl(input: {
    userId: string;
    resumeVersionId: string;
    artifactId: string;
  }): Promise<string> {
    const artifact = await this.getCompileArtifact({
      userId: input.userId,
      resumeVersionId: input.resumeVersionId,
      compileId: input.artifactId,
    });

    if (!artifact?.pdf_storage_path) {
      throw new CareerServiceError("Compiled PDF artifact is not available yet.", {
        code: "pdf_not_ready",
        status: 404,
      });
    }

    const bucket = process.env.SUPABASE_RESUME_ARTIFACTS_BUCKET || "resume-artifacts";
    const { data, error } = await this.supabase.storage
      .from(bucket)
      .createSignedUrl(artifact.pdf_storage_path, 60);

    if (error || !data?.signedUrl) throwSupabaseError("PDF artifact could not be signed", error);
    return data.signedUrl;
  }

  private async getJobIdsForState(userId: string, state: OpportunityState) {
    const { data, error } = await this.supabase
      .from("user_job_state")
      .select("global_job_id")
      .eq("user_id", userId)
      .eq("state", state);

    if (error) throwSupabaseError("Opportunity state filter could not be loaded", error);
    return (data ?? []).map((row) => String(row.global_job_id)).filter(Boolean);
  }

  private async sourceRowsByIds(ids: string[]) {
    const uniqueIds = [...new Set(ids)].filter(Boolean);
    if (uniqueIds.length === 0) return new Map<string, SourceRow>();

    const { data, error } = await this.supabase
      .from("source_summaries")
      .select("id, name, source_type, source_quality, status, last_success_at, last_failure_at")
      .in("id", uniqueIds);

    if (error) throwSupabaseError("Source summaries could not be loaded", error);
    return new Map(((data ?? []) as SourceRow[]).map((row) => [row.id, row]));
  }

  private async hydrateOpportunitySources(rows: OpportunityRow[]) {
    const sourceMap = await this.sourceRowsByIds(
      rows
        .map((row) => stringOrNull(row.source_id))
        .filter((value): value is string => Boolean(value)),
    );

    return rows.map((row) => ({
      ...row,
      connector_instances: row.source_id ? sourceMap.get(row.source_id) ?? null : null,
    }));
  }

  private async listJobsByIds(ids: string[]) {
    const { data, error } = await this.supabase
      .from("global_jobs")
      .select(
        `
          id,
          title,
          company,
          location,
          workplace_type,
          compensation_text,
          description,
          description_preview,
          tags,
          fit_score,
          posted_at,
          fetched_at,
          apply_url,
          source_quality,
          provenance_complete,
          source_id
        `,
      )
      .in("id", ids);

    if (error) throwSupabaseError("Apply queue jobs could not be loaded", error);
    const rows = await this.hydrateOpportunitySources((data ?? []) as OpportunityRow[]);
    return new Map(rows.map((row) => [row.id, row]));
  }

  private async listApplicationsByJobIds(userId: string, jobIds: string[]) {
    const { data, error } = await this.supabase
      .from("applications")
      .select(
        "id, global_job_id, application_phase, selected_resume_version_id, checklist, outcome, notes, updated_at",
      )
      .eq("user_id", userId)
      .in("global_job_id", jobIds);

    if (error) throwSupabaseError("Apply queue applications could not be loaded", error);
    return (data ?? []) as Array<Record<string, unknown>>;
  }

  private async listResumeRowsByIds(userId: string, ids: string[]) {
    if (ids.length === 0) return new Map<string, ResumeVersionRow>();
    const { data, error } = await this.supabase
      .from("resume_versions")
      .select(
        `
          id,
          name,
          kind,
          target_role,
          target_company,
          notes,
          tex_source,
          selected_default,
          updated_at,
          latex_compile_artifacts:latex_compile_artifacts!latex_compile_artifacts_resume_version_id_fkey (
            id,
            status,
            pdf_storage_path,
            error_summary,
            created_at,
            updated_at
          )
        `,
      )
      .eq("user_id", userId)
      .in("id", ids)
      .order("created_at", {
        referencedTable: "latex_compile_artifacts",
        ascending: false,
      });

    if (error) throwSupabaseError("Selected resume versions could not be loaded", error);
    return new Map(((data ?? []) as ResumeVersionRow[]).map((row) => [row.id, row]));
  }
}

export function throwSupabaseError(prefix: string, error?: SupabaseErrorLike | null): never {
  const message = error?.message ?? "Unknown Supabase error.";
  const missingRelation =
    error?.code === "42P01" ||
    error?.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("does not exist");

  throw new CareerServiceError(
    missingRelation
      ? `${prefix}: required CareerCtrl schema is missing. Apply the latest Supabase migrations and retry.`
      : `${prefix}: ${message}`,
    {
      code: missingRelation ? "schema_migration_required" : "supabase_request_failed",
      status: missingRelation ? 503 : 500,
      details: {
        code: error?.code,
        details: error?.details,
        hint: error?.hint,
      },
    },
  );
}

function freshnessCutoff(value?: string) {
  const now = Date.now();
  if (value === "fresh" || !value) return new Date(now - 72 * 60 * 60 * 1000).toISOString();
  if (value === "7d") return new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  if (value === "30d") return new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
  return null;
}

function sanitizeSearch(value?: string) {
  return value?.trim().replace(/[%_,()]/g, " ").replace(/\s+/g, " ").slice(0, 120) || "";
}

function normalizeArray<T>(value: T[] | T | null | undefined): T[] {
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function numberValue(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function normalizeOpportunityState(value: unknown): OpportunityState {
  const state = stringOrNull(value);
  if (
    state === "saved" ||
    state === "dismissed" ||
    state === "apply_prep" ||
    state === "submitted" ||
    state === "interview" ||
    state === "offer" ||
    state === "rejected" ||
    state === "closed" ||
    state === "withdrawn" ||
    state === "no_response"
  ) {
    return state;
  }
  return "saved";
}

function normalizeCompileStatus(value: unknown) {
  const status = stringOrNull(value);
  if (
    status === "idle" ||
    status === "queued" ||
    status === "running" ||
    status === "succeeded" ||
    status === "failed" ||
    status === "stale"
  ) {
    return status;
  }
  return null;
}

function mapSourceMetric(row: Record<string, unknown>, source?: SourceRow): SourceMetric {
  const sourceType = stringOrNull(source?.source_type);

  return {
    id: String(row.source_id ?? row.id),
    name: source?.name ?? "Unknown source",
    type:
      sourceType === "aggregator" || sourceType === "ats" || sourceType === "company_feed"
        ? sourceType
        : "unknown",
    fetchedCount: numberValue(row.fetched_count),
    acceptedCount: numberValue(row.accepted_count),
    duplicateCount: numberValue(row.duplicate_count),
    staleCount: numberValue(row.stale_count),
    failureCount: numberValue(row.failure_count),
    lastSuccessAt: stringOrNull(row.last_success_at),
    quality: numberValue(row.quality),
  };
}
