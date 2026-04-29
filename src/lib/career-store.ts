import type { SupabaseClient } from "@supabase/supabase-js";
import {
  mapAutoApplyRunSummary,
  mapTailoredResumeVersionSummary,
  type AutoApplyRunRow,
  type TailoredResumeVersionRow,
} from "./apply-prep-types";
import {
  type Application,
  type ApplicationRow,
  type ApplicationStatus,
  type CaptureDraft,
  type CaptureOutcome,
  type CaptureResult,
  type Job,
  type OnboardingProfile,
  type OnboardingProfileInput,
  type OnboardingProfileRow,
  type ResumeAnalysis,
  type ResumeProfile,
  buildCaptureResult,
  isOnboardingComplete,
  mapApplicationRow,
  mapCaptureDraftRow,
  mapOnboardingProfileRow,
  normalizeOnboardingProfile,
} from "./career-data";
import {
  type IngestionRun,
  type IngestionRunRow,
  type IngestionTask,
  type IngestionTaskRow,
  type JobSource,
  type JobSourceRow,
  type JobSourceType,
  mapIngestionRunRow,
  mapIngestionTaskRow,
  mapJobSourceRow,
} from "./ingestion-types";
import { createSupabaseBrowserClient } from "./supabase";

export type WorkspaceMode = "live";

export type WorkspaceState = {
  mode: WorkspaceMode;
  userEmail?: string;
  jobs: Job[];
  applications: Application[];
  drafts: CaptureDraft[];
  resumes: ResumeProfile[];
  onboardingProfile: OnboardingProfile;
  onboardingRequired: boolean;
  analysisRuns: Array<{
    id: string;
    resumeId?: string;
    jobId?: string;
    analysis: ResumeAnalysis;
    createdAt: string;
  }>;
  jobSources: JobSource[];
  ingestionRuns: IngestionRun[];
  ingestionTasks: IngestionTask[];
};

type ResumeRow = {
  id: string;
  original_filename: string;
  extracted_text: string | null;
  parsed_json: { skills?: unknown; experience?: unknown } | null;
  file_path: string | null;
  mime_type: string | null;
  created_at: string;
};

type QueryErrorLike = {
  code?: string | null;
  details?: string | null;
  hint?: string | null;
  message?: string | null;
};

export type CapturePersistenceResult = {
  outcome: CaptureOutcome;
  draft: CaptureDraft;
  message: string;
  duplicateJobId?: string;
  job?: Job;
  application?: Application;
};

export function serializeDraftFields(draft: CaptureDraft) {
  return {
    sourceType: draft.sourceType,
    title: draft.title,
    company: draft.company,
    location: draft.location,
    sourceExcerpt: draft.sourceExcerpt,
    description: draft.description,
    extractionMetadata: draft.extractionMetadata,
    reviewRequired: draft.reviewRequired,
  };
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function requireLabel(label: string) {
  const cleaned = label.trim();
  if (!cleaned) throw new Error("label is required");
  return cleaned;
}

async function createResumePreviewUrl(supabase: SupabaseClient, filePath?: string | null) {
  if (!filePath) return undefined;

  const { data, error } = await supabase.storage
    .from("resumes")
    .createSignedUrl(filePath, 60 * 60);

  if (error) return undefined;
  return data.signedUrl;
}

function isMissingTableError(
  error: QueryErrorLike | null | undefined,
  tableName: string,
) {
  if (!error) return false;

  const text = [error.message, error.details, error.hint]
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .join(" ")
    .toLowerCase();
  const code = typeof error.code === "string" ? error.code.toUpperCase() : "";

  const mentionsTable =
    text.includes(`public.${tableName}`) ||
    text.includes(`relation \"${tableName}\"`) ||
    text.includes(`table \"${tableName}\"`);
  if (!mentionsTable) return false;

  if (code === "PGRST205" || code === "42P01") return true;

  return (
    text.includes("could not find the table") ||
    text.includes("schema cache") ||
    text.includes("does not exist")
  );
}

export function isMissingOpportunitiesTableError(error: QueryErrorLike | null | undefined) {
  return isMissingTableError(error, "opportunities");
}

async function mapResumeRows(
  supabase: SupabaseClient,
  rows: ResumeRow[],
  hasAnalysis: boolean,
): Promise<ResumeProfile[]> {
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      name: row.original_filename,
      text: row.extracted_text ?? "",
      skills: stringList(row.parsed_json?.skills),
      experience: stringList(row.parsed_json?.experience),
      filePath: row.file_path ?? undefined,
      previewUrl: await createResumePreviewUrl(supabase, row.file_path),
      mimeType: row.mime_type ?? undefined,
      analysisStatus: hasAnalysis ? "ready" : "missing",
    })),
  );
}

async function getLiveClient(): Promise<{
  supabase: SupabaseClient;
  userId: string;
  email?: string;
}> {
  const supabase = createSupabaseBrowserClient();

  const { data, error } = await supabase.auth.getUser();
  if (error) throw new Error(`Supabase auth check failed: ${error.message}`);
  if (!data.user) {
    throw new Error("No Supabase user session found. Sign in through /login, then reload /app.");
  }

  return {
    supabase,
    userId: data.user.id,
    email: data.user.email ?? undefined,
  };
}

export async function loadWorkspace(): Promise<WorkspaceState> {
  const live = await getLiveClient();

  const [
    { data: applicationRows, error: applicationsError },
    { data: draftRows, error: draftsError },
    { data: resumeRows, error: resumesError },
    { data: analysisRows, error: analysisError },
    { data: onboardingRow, error: onboardingError },
    { data: sourceRows, error: sourcesError },
    { data: runRows, error: runsError },
    { data: taskRows, error: tasksError },
    { data: tailoredResumeSummaryRows, error: tailoredResumeSummaryError },
    { data: autoApplyRunSummaryRows, error: autoApplyRunSummaryError },
  ] = await Promise.all([
    live.supabase
      .from("applications")
      .select(
        "id, job_id, status, applied_date, notes, contact, interview_date, jobs(id, title, company, location, source_url, source_type, source_excerpt, description, confidence, extraction_metadata)",
      )
      .order("created_at", { ascending: false }),
    live.supabase
      .from("capture_drafts")
      .select("id, source_url, extracted_fields, confidence, source_excerpt, extraction_metadata, review_status, created_at")
      .in("review_status", ["needs_review", "duplicate"])
      .order("created_at", { ascending: false }),
    live.supabase
      .from("resumes")
      .select("id, original_filename, extracted_text, parsed_json, file_path, mime_type, created_at")
      .order("created_at", { ascending: false })
      .limit(1),
    live.supabase
      .from("analysis_runs")
      .select("id, resume_id, job_id, feedback, created_at")
      .order("created_at", { ascending: false })
      .limit(1),
    live.supabase
      .from("user_onboarding_profiles")
      .select(
        "id, user_id, target_roles, seniority, industries, company_stages, work_modes, locations, relocation_preference, work_authorization, sponsorship_requirement, notice_period, compensation_range, dealbreakers, schedule_constraints, top_skills, strongest_stories, leadership_examples, impact_examples, default_answers, application_preferences, completed_at, created_at, updated_at",
      )
      .eq("user_id", live.userId)
      .maybeSingle(),
    live.supabase
      .from("job_sources")
      .select("id, user_id, type, label, config_json, enabled, last_run_at, created_at, updated_at")
      .order("created_at", { ascending: false })
      .limit(5),
    live.supabase
      .from("ingestion_runs")
      .select("id, user_id, source_id, status, started_at, completed_at, stats_json, error, created_at, updated_at")
      .order("created_at", { ascending: false })
      .limit(5),
    live.supabase
      .from("ingestion_tasks")
      .select("id, user_id, run_id, source_id, url, status, attempts, error, locked_at, result_job_id, result_draft_id, metadata_json, created_at, updated_at")
      .order("created_at", { ascending: false })
      .limit(20),
    live.supabase
      .from("tailored_resume_versions")
      .select(
        "id, user_id, application_id, source_resume_id, status, is_selected, generation_metadata, created_at, updated_at",
      )
      .eq("user_id", live.userId)
      .eq("is_selected", true)
      .order("created_at", { ascending: false })
      .limit(200),
    live.supabase
      .from("auto_apply_runs")
      .select(
        "id, user_id, application_id, tailored_resume_version_id, status, error, created_at, updated_at",
      )
      .eq("user_id", live.userId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const tailoredResumeTableMissing = isMissingTableError(
    tailoredResumeSummaryError,
    "tailored_resume_versions",
  );
  const autoApplyRunsTableMissing = isMissingTableError(
    autoApplyRunSummaryError,
    "auto_apply_runs",
  );
  const queryError =
    applicationsError ??
    draftsError ??
    resumesError ??
    analysisError ??
    onboardingError ??
    sourcesError ??
    runsError ??
    tasksError ??
    (tailoredResumeTableMissing ? null : tailoredResumeSummaryError) ??
    (autoApplyRunsTableMissing ? null : autoApplyRunSummaryError);
  if (queryError) {
    throw new Error(`Supabase workspace query failed: ${queryError.message}`);
  }

  const pairs = ((applicationRows ?? []) as unknown as ApplicationRow[]).map(mapApplicationRow);
  const jobsById = new Map<string, Job>();
  const selectedTailoredByApplication = new Map(
    ((tailoredResumeTableMissing ? [] : (tailoredResumeSummaryRows ?? [])) as TailoredResumeVersionRow[]).map(
      (row) => {
        const summary = mapTailoredResumeVersionSummary(row);
        return [summary.applicationId, summary] as const;
      },
    ),
  );

  const latestAutoApplyByApplication = new Map<string, ReturnType<typeof mapAutoApplyRunSummary>>();
  for (const row of (autoApplyRunsTableMissing
    ? []
    : ((autoApplyRunSummaryRows ?? []) as AutoApplyRunRow[]))) {
    const summary = mapAutoApplyRunSummary(row);
    if (!latestAutoApplyByApplication.has(summary.applicationId)) {
      latestAutoApplyByApplication.set(summary.applicationId, summary);
    }
  }

  const applications = pairs.map((pair) => {
    jobsById.set(pair.job.id, pair.job);
    return {
      ...pair.application,
      selectedTailoredResume: selectedTailoredByApplication.get(pair.application.id),
      latestAutoApplyRun: latestAutoApplyByApplication.get(pair.application.id),
    };
  });
  const onboardingProfile = onboardingRow
    ? mapOnboardingProfileRow(onboardingRow as OnboardingProfileRow)
    : normalizeOnboardingProfile();
  const analysisRuns = (analysisRows ?? []).map((row) => ({
    id: row.id,
    resumeId: row.resume_id ?? undefined,
    jobId: row.job_id ?? undefined,
    analysis: row.feedback as ResumeAnalysis,
    createdAt: row.created_at,
  }));
  const resumes = await mapResumeRows(
    live.supabase,
    (resumeRows ?? []) as ResumeRow[],
    analysisRuns.length > 0,
  );

  return {
    mode: "live",
    userEmail: live.email,
    jobs: Array.from(jobsById.values()),
    applications,
    drafts: ((draftRows ?? []) as Parameters<typeof mapCaptureDraftRow>[0][]).map(mapCaptureDraftRow),
    onboardingProfile,
    onboardingRequired: !isOnboardingComplete(onboardingProfile),
    resumes,
    analysisRuns,
    jobSources: ((sourceRows ?? []) as JobSourceRow[]).map(mapJobSourceRow),
    ingestionRuns: ((runRows ?? []) as IngestionRunRow[]).map(mapIngestionRunRow),
    ingestionTasks: ((taskRows ?? []) as IngestionTaskRow[]).map(mapIngestionTaskRow),
  };
}

export async function listJobSources(): Promise<JobSource[]> {
  const live = await getLiveClient();
  const { data, error } = await live.supabase
    .from("job_sources")
    .select("id, user_id, type, label, config_json, enabled, last_run_at, created_at, updated_at")
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Job sources could not be loaded: ${error.message}`);
  return ((data ?? []) as JobSourceRow[]).map(mapJobSourceRow);
}

export async function createJobSource(input: {
  type: JobSourceType;
  label: string;
  config?: Record<string, unknown>;
}): Promise<JobSource> {
  const live = await getLiveClient();
  const { data, error } = await live.supabase
    .from("job_sources")
    .insert({
      user_id: live.userId,
      type: input.type,
      label: requireLabel(input.label),
      config_json: input.config ?? {},
    })
    .select("id, user_id, type, label, config_json, enabled, last_run_at, created_at, updated_at")
    .single();

  if (error) throw new Error(`Job source could not be created: ${error.message}`);
  return mapJobSourceRow(data as JobSourceRow);
}

export async function listIngestionRuns(): Promise<IngestionRun[]> {
  const live = await getLiveClient();
  const { data, error } = await live.supabase
    .from("ingestion_runs")
    .select("id, user_id, source_id, status, started_at, completed_at, stats_json, error, created_at, updated_at")
    .order("created_at", { ascending: false })
    .limit(25);

  if (error) throw new Error(`Ingestion runs could not be loaded: ${error.message}`);
  return ((data ?? []) as IngestionRunRow[]).map(mapIngestionRunRow);
}

export async function listIngestionTasks(runId?: string): Promise<IngestionTask[]> {
  const live = await getLiveClient();
  let query = live.supabase
    .from("ingestion_tasks")
    .select("id, user_id, run_id, source_id, url, status, attempts, error, locked_at, result_job_id, result_draft_id, metadata_json, created_at, updated_at")
    .order("created_at", { ascending: false })
    .limit(50);

  if (runId) query = query.eq("run_id", runId);
  const { data, error } = await query;

  if (error) throw new Error(`Ingestion tasks could not be loaded: ${error.message}`);
  return ((data ?? []) as IngestionTaskRow[]).map(mapIngestionTaskRow);
}

export async function createManualIngestionRun(input: {
  url: string;
  pageText?: string;
  jobDescription?: string;
}): Promise<IngestionRun> {
  const live = await getLiveClient();
  const { data: source, error: sourceError } = await live.supabase
    .from("job_sources")
    .insert({
      user_id: live.userId,
      type: "manual",
      label: "Manual captures",
      config_json: {},
    })
    .select("id")
    .single();

  if (sourceError) throw new Error(`Job source could not be created: ${sourceError.message}`);

  const { data, error } = await live.supabase
    .from("ingestion_runs")
    .insert({
      user_id: live.userId,
      source_id: source.id,
      status: "queued",
      stats_json: { queued: 1 },
    })
    .select("id, user_id, source_id, status, started_at, completed_at, stats_json, error, created_at, updated_at")
    .single();

  if (error) throw new Error(`Ingestion run could not be created: ${error.message}`);

  const { error: taskError } = await live.supabase.from("ingestion_tasks").insert({
    user_id: live.userId,
    run_id: data.id,
    source_id: source.id,
    url: input.url,
    status: "queued",
    metadata_json: {
      pageText: input.pageText,
      jobDescription: input.jobDescription,
    },
  });

  if (taskError) throw new Error(`Ingestion task could not be created: ${taskError.message}`);
  return mapIngestionRunRow(data as IngestionRunRow);
}

export async function persistCapture(input: {
  sourceUrl: string;
  jobDescription?: string;
  existingJobs: Job[];
}): Promise<CapturePersistenceResult> {
  const result = buildCaptureResult(input);
  return persistCaptureResult(result);
}

export async function persistCaptureResult(
  result: CaptureResult,
): Promise<CapturePersistenceResult> {
  const live = await getLiveClient();

  if (result.outcome === "failed") {
    return result;
  }

  if (result.outcome !== "auto_created") {
    const { data, error } = await live.supabase
      .from("capture_drafts")
      .insert({
        user_id: live.userId,
        source_url: result.draft.sourceUrl,
        extracted_fields: {
          ...serializeDraftFields(result.draft),
          duplicateJobId: result.duplicateJobId,
        },
        confidence: result.draft.confidence,
        source_excerpt: result.draft.sourceExcerpt,
        extraction_metadata: result.draft.extractionMetadata,
        review_status: result.outcome === "duplicate" ? "duplicate" : "needs_review",
      })
      .select("id, source_url, extracted_fields, confidence, source_excerpt, extraction_metadata, review_status, created_at")
      .single();

    if (error) throw new Error(error.message);

    return {
      ...result,
      draft: mapCaptureDraftRow(data),
    };
  }

  const { data: jobRow, error: jobError } = await live.supabase
    .from("jobs")
    .insert({
      user_id: live.userId,
      title: result.draft.title,
      company: result.draft.company || "Unknown company",
      location: result.draft.location,
      source_url: result.draft.sourceUrl,
      source_type: result.draft.sourceType,
      source_excerpt: result.draft.sourceExcerpt,
      description: result.draft.description,
      confidence: result.draft.confidence,
      extraction_metadata: result.draft.extractionMetadata,
    })
    .select("id, title, company, location, source_url, source_type, source_excerpt, description, confidence, extraction_metadata")
    .single();

  if (jobError) throw new Error(jobError.message);

  const job: Job = {
    id: jobRow.id,
    title: jobRow.title,
    company: jobRow.company,
    location: jobRow.location ?? "",
    sourceUrl: jobRow.source_url ?? "",
    sourceType: jobRow.source_type,
    sourceExcerpt: jobRow.source_excerpt ?? "",
    description: jobRow.description ?? "",
    confidence: jobRow.confidence ?? {},
    extractionMetadata: jobRow.extraction_metadata,
  };

  const { data: appRow, error: appError } = await live.supabase
    .from("applications")
    .insert({
      user_id: live.userId,
      job_id: job.id,
      status: "wishlist",
      notes: "Auto-created from high-confidence capture. Review before applying.",
    })
    .select("id, job_id, status, applied_date, notes, contact, interview_date")
    .single();

  if (appError) throw new Error(appError.message);

  return {
    ...result,
    job,
    application: {
      id: appRow.id,
      jobId: appRow.job_id,
      status: appRow.status,
      appliedDate: appRow.applied_date ?? undefined,
      notes: appRow.notes ?? "",
      contact: appRow.contact ?? undefined,
      interviewDate: appRow.interview_date ?? undefined,
    },
  };
}

export async function confirmDraft(draft: CaptureDraft) {
  const live = await getLiveClient();

  const { data: jobRow, error: jobError } = await live.supabase
    .from("jobs")
    .insert({
      user_id: live.userId,
      title: draft.title,
      company: draft.company || "Unknown company",
      location: draft.location,
      source_url: draft.sourceUrl,
      source_type: draft.sourceType,
      source_excerpt: draft.sourceExcerpt,
      description: draft.description,
      confidence: draft.confidence,
      extraction_metadata: draft.extractionMetadata,
    })
    .select("id, title, company, location, source_url, source_type, source_excerpt, description, confidence, extraction_metadata")
    .single();

  if (jobError) throw new Error(jobError.message);

  const { data: appRow, error: appError } = await live.supabase
    .from("applications")
    .insert({
      user_id: live.userId,
      job_id: jobRow.id,
      status: "wishlist",
      notes: "Created from capture inbox. Review job description before applying.",
    })
    .select("id, job_id, status, applied_date, notes, contact, interview_date")
    .single();

  if (appError) throw new Error(appError.message);

  await live.supabase
    .from("capture_drafts")
    .update({ review_status: "confirmed" })
    .eq("id", draft.id);

  const job: Job = {
    id: jobRow.id,
    title: jobRow.title,
    company: jobRow.company,
    location: jobRow.location ?? "",
    sourceUrl: jobRow.source_url ?? "",
    sourceType: jobRow.source_type,
    sourceExcerpt: jobRow.source_excerpt ?? "",
    description: jobRow.description ?? "",
    confidence: jobRow.confidence ?? {},
    extractionMetadata: jobRow.extraction_metadata,
  };

  return {
    job,
    application: {
      id: appRow.id,
      jobId: appRow.job_id,
      status: appRow.status,
      appliedDate: appRow.applied_date ?? undefined,
      notes: appRow.notes ?? "",
      contact: appRow.contact ?? undefined,
      interviewDate: appRow.interview_date ?? undefined,
    } satisfies Application,
  };
}

export async function rejectDraft(draftId: string) {
  const live = await getLiveClient();

  const { error } = await live.supabase
    .from("capture_drafts")
    .update({ review_status: "rejected" })
    .eq("id", draftId);

  if (error) throw new Error(error.message);
}

export async function updateApplicationStatus(
  applicationId: string,
  status: ApplicationStatus,
) {
  const live = await getLiveClient();

  const { error } = await live.supabase
    .from("applications")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", applicationId);

  if (error) throw new Error(error.message);
}

export async function updateApplicationDetails(
  applicationId: string,
  input: {
    notes: string;
    appliedDate?: string;
    contact?: string;
    interviewDate?: string;
  },
) {
  const live = await getLiveClient();
  if (!live) return;

  const { error } = await live.supabase
    .from("applications")
    .update({
      notes: input.notes,
      applied_date: input.appliedDate || null,
      contact: input.contact || null,
      interview_date: input.interviewDate || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", applicationId);

  if (error) throw new Error(error.message);
}

function onboardingPayload(profile: OnboardingProfile, userId: string) {
  return {
    user_id: userId,
    target_roles: profile.targetRoles,
    seniority: profile.seniority,
    industries: profile.industries,
    company_stages: profile.companyStages,
    work_modes: profile.workModes,
    locations: profile.locations,
    relocation_preference: profile.relocationPreference,
    work_authorization: profile.workAuthorization,
    sponsorship_requirement: profile.sponsorshipRequirement,
    notice_period: profile.noticePeriod,
    compensation_range: profile.compensationRange,
    dealbreakers: profile.dealbreakers,
    schedule_constraints: profile.scheduleConstraints,
    top_skills: profile.topSkills,
    strongest_stories: profile.strongestStories,
    leadership_examples: profile.leadershipExamples,
    impact_examples: profile.impactExamples,
    default_answers: profile.defaultAnswers,
    application_preferences: profile.applicationPreferences,
    completed_at: profile.completedAt ?? new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

export async function saveOnboardingProfile(input: OnboardingProfileInput) {
  const profile = normalizeOnboardingProfile({
    ...input,
    completedAt: input.completedAt ?? new Date().toISOString(),
  });
  const live = await getLiveClient();

  const { data, error } = await live.supabase
    .from("user_onboarding_profiles")
    .upsert(onboardingPayload(profile, live.userId), { onConflict: "user_id" })
    .select(
      "id, user_id, target_roles, seniority, industries, company_stages, work_modes, locations, relocation_preference, work_authorization, sponsorship_requirement, notice_period, compensation_range, dealbreakers, schedule_constraints, top_skills, strongest_stories, leadership_examples, impact_examples, default_answers, application_preferences, completed_at, created_at, updated_at",
    )
    .single();

  if (error) throw new Error(error.message);
  return mapOnboardingProfileRow(data as OnboardingProfileRow);
}

export async function saveResume(input: { id?: string; name: string; text: string }) {
  const live = await getLiveClient();

  if (input.id) {
    const { error } = await live.supabase
      .from("resumes")
      .update({
        original_filename: input.name,
        extracted_text: input.text,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.id);

    if (error) throw new Error(error.message);
    return input.id;
  }

  const { data, error } = await live.supabase
    .from("resumes")
    .insert({
      user_id: live.userId,
      original_filename: input.name,
      extracted_text: input.text,
      parsed_json: {},
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);
  return data.id as string;
}

export async function saveAnalysisRun(input: {
  resumeId?: string;
  jobId?: string;
  analysis: ResumeAnalysis;
}) {
  const live = await getLiveClient();

  const { error } = await live.supabase.from("analysis_runs").insert({
    user_id: live.userId,
    resume_id: input.resumeId || null,
    job_id: input.jobId || null,
    score: input.analysis.overallScore,
    feedback: input.analysis,
    provider_metadata: { source: "careerctrl-v2" },
  });

  if (error) throw new Error(error.message);
}

export async function signOut() {
  const supabase = createSupabaseBrowserClient();

  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(error.message);
}
