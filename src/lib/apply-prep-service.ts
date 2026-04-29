import type { SupabaseClient } from "@supabase/supabase-js";
import {
  mapAutoApplyRunRow,
  mapTailoredResumeVersionRow,
  type AutoApplyRun,
  type AutoApplyRunRow,
  type TailoredResumeVersion,
  type TailoredResumeVersionRow,
} from "./apply-prep-types";
import { sanitizeOpportunityText } from "./opportunity-parsing";

type ApplicationContext = {
  id: string;
  jobId: string;
  title: string;
  company: string;
  description: string;
};

type ResumeSourceRow = {
  id: string;
  extracted_text: string | null;
  original_filename: string | null;
};

type QueryErrorLike = {
  code?: string | null;
  details?: string | null;
  hint?: string | null;
  message?: string | null;
};

const TAILORED_RESUME_SELECT =
  "id, user_id, application_id, source_resume_id, generated_text, status, is_selected, generation_metadata, created_at, updated_at";
const AUTO_APPLY_SELECT =
  "id, user_id, application_id, tailored_resume_version_id, status, error, run_metadata, created_at, updated_at";
const TAILORED_RESUME_VERSIONS_MIGRATION_ERROR =
  "Tailored resume storage is unavailable because the tailored_resume_versions table is missing. Apply supabase/migrations/0008_tailored_resumes_auto_apply_runs.sql and rerun the migration.";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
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

function toTailoredResumeVersionsMutationError(
  error: QueryErrorLike | null | undefined,
  fallbackMessage: string,
) {
  if (isMissingTableError(error, "tailored_resume_versions")) {
    return new Error(TAILORED_RESUME_VERSIONS_MIGRATION_ERROR);
  }

  return new Error(fallbackMessage);
}

async function requireApplicationContext(
  supabase: SupabaseClient,
  userId: string,
  applicationId: string,
): Promise<ApplicationContext> {
  const { data, error } = await supabase
    .from("applications")
    .select("id, job_id, jobs(title, company, description)")
    .eq("id", applicationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Application lookup failed: ${error.message}`);
  }
  if (!data) {
    throw new Error("Application not found.");
  }

  const job = asRecord((data as Record<string, unknown>).jobs);

  return {
    id: String((data as Record<string, unknown>).id),
    jobId: String((data as Record<string, unknown>).job_id),
    title: sanitizeOpportunityText(job.title),
    company: sanitizeOpportunityText(job.company),
    description: sanitizeOpportunityText(job.description),
  };
}

async function getResumeSource(
  supabase: SupabaseClient,
  userId: string,
  sourceResumeId?: string,
): Promise<ResumeSourceRow | null> {
  if (sourceResumeId) {
    const { data, error } = await supabase
      .from("resumes")
      .select("id, extracted_text, original_filename")
      .eq("user_id", userId)
      .eq("id", sourceResumeId)
      .maybeSingle();

    if (error) throw new Error(`Source resume lookup failed: ${error.message}`);
    return (data as ResumeSourceRow | null) ?? null;
  }

  const { data, error } = await supabase
    .from("resumes")
    .select("id, extracted_text, original_filename")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(`Resume lookup failed: ${error.message}`);
  return (data as ResumeSourceRow | null) ?? null;
}

function stableSegments(input: string, maxSegments = 5) {
  return input
    .split(/\n+/)
    .map((segment) => segment.trim())
    .filter(Boolean)
    .slice(0, maxSegments);
}

function buildDeterministicTailoredResume(input: {
  baseResumeText: string;
  roleTitle: string;
  company: string;
  roleDescription: string;
}) {
  const baseSegments = stableSegments(sanitizeOpportunityText(input.baseResumeText), 8);
  const roleSegments = stableSegments(sanitizeOpportunityText(input.roleDescription), 4);

  const header = `Tailored Resume | ${input.roleTitle || "Role"} @ ${input.company || "Company"}`;
  const focusLine =
    roleSegments.length > 0
      ? `Targeted role context: ${roleSegments.join(" ").slice(0, 600)}`
      : "Targeted role context: Focused on product engineering outcomes and measurable impact.";

  const retained = baseSegments.length > 0
    ? baseSegments
    : [
        "Built product features end-to-end with strong execution ownership.",
        "Improved workflow efficiency with data-informed iteration.",
      ];

  return [
    header,
    "",
    focusLine,
    "",
    "Relevant highlights:",
    ...retained.map((segment) => `- ${segment}`),
    "",
    "Tailoring intent:",
    `- Emphasize scope, impact, and role alignment for ${input.roleTitle || "this role"}.`,
    "- Preserve factual statements from the source resume only.",
  ]
    .join("\n")
    .trim();
}

async function hasSelectedVersion(
  supabase: SupabaseClient,
  userId: string,
  applicationId: string,
) {
  const { count, error } = await supabase
    .from("tailored_resume_versions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("application_id", applicationId)
    .eq("is_selected", true);

  if (error) throw new Error(`Selected resume lookup failed: ${error.message}`);
  return (count ?? 0) > 0;
}

export async function listTailoredResumeVersions(input: {
  supabase: SupabaseClient;
  userId: string;
  applicationId: string;
}) {
  await requireApplicationContext(input.supabase, input.userId, input.applicationId);

  const { data, error } = await input.supabase
    .from("tailored_resume_versions")
    .select(TAILORED_RESUME_SELECT)
    .eq("user_id", input.userId)
    .eq("application_id", input.applicationId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Tailored resumes could not be loaded: ${error.message}`);
  return ((data ?? []) as TailoredResumeVersionRow[]).map(mapTailoredResumeVersionRow);
}

export async function createTailoredResumeVersion(input: {
  supabase: SupabaseClient;
  userId: string;
  applicationId: string;
  sourceResumeId?: string;
  selectAfterCreate?: boolean;
}): Promise<TailoredResumeVersion> {
  const application = await requireApplicationContext(input.supabase, input.userId, input.applicationId);
  const sourceResume = await getResumeSource(input.supabase, input.userId, input.sourceResumeId);

  const generatedText = buildDeterministicTailoredResume({
    baseResumeText: sourceResume?.extracted_text ?? "",
    roleTitle: application.title,
    company: application.company,
    roleDescription: application.description,
  });

  const shouldSelect =
    input.selectAfterCreate === true ||
    !(await hasSelectedVersion(input.supabase, input.userId, input.applicationId));

  const nowIso = new Date().toISOString();

  if (shouldSelect) {
    const { error: clearSelectionError } = await input.supabase
      .from("tailored_resume_versions")
      .update({ is_selected: false, updated_at: nowIso })
      .eq("user_id", input.userId)
      .eq("application_id", input.applicationId)
      .eq("is_selected", true);

    if (clearSelectionError) {
      throw toTailoredResumeVersionsMutationError(
        clearSelectionError,
        `Existing tailored resume selection could not be cleared: ${clearSelectionError.message}`,
      );
    }
  }

  const { data, error } = await input.supabase
    .from("tailored_resume_versions")
    .insert({
      user_id: input.userId,
      application_id: input.applicationId,
      source_resume_id: sourceResume?.id ?? null,
      generated_text: generatedText,
      status: "ready",
      is_selected: shouldSelect,
      generation_metadata: {
        generator: "careerctrl-deterministic-stub-v1",
        sourceResumeId: sourceResume?.id ?? null,
        sourceResumeName: sourceResume?.original_filename ?? null,
        roleTitle: application.title,
        roleCompany: application.company,
        generatedAt: nowIso,
      },
    })
    .select(TAILORED_RESUME_SELECT)
    .single();

  if (error || !data) {
    throw toTailoredResumeVersionsMutationError(
      error,
      `Tailored resume version could not be created: ${error?.message ?? "Unknown error"}`,
    );
  }

  return mapTailoredResumeVersionRow(data as TailoredResumeVersionRow);
}

export async function selectTailoredResumeVersion(input: {
  supabase: SupabaseClient;
  userId: string;
  applicationId: string;
  versionId: string;
}): Promise<TailoredResumeVersion> {
  await requireApplicationContext(input.supabase, input.userId, input.applicationId);

  const nowIso = new Date().toISOString();

  const { error: clearSelectionError } = await input.supabase
    .from("tailored_resume_versions")
    .update({ is_selected: false, updated_at: nowIso })
    .eq("user_id", input.userId)
    .eq("application_id", input.applicationId)
    .eq("is_selected", true);

  if (clearSelectionError) {
    throw toTailoredResumeVersionsMutationError(
      clearSelectionError,
      `Tailored resume selection could not be reset: ${clearSelectionError.message}`,
    );
  }

  const { data, error } = await input.supabase
    .from("tailored_resume_versions")
    .update({ is_selected: true, updated_at: nowIso })
    .eq("id", input.versionId)
    .eq("user_id", input.userId)
    .eq("application_id", input.applicationId)
    .select(TAILORED_RESUME_SELECT)
    .maybeSingle();

  if (error) {
    throw toTailoredResumeVersionsMutationError(
      error,
      `Tailored resume selection failed: ${error.message}`,
    );
  }
  if (!data) {
    throw new Error("Tailored resume version not found.");
  }

  return mapTailoredResumeVersionRow(data as TailoredResumeVersionRow);
}

export async function listAutoApplyRuns(input: {
  supabase: SupabaseClient;
  userId: string;
  applicationId: string;
}): Promise<AutoApplyRun[]> {
  await requireApplicationContext(input.supabase, input.userId, input.applicationId);

  const { data, error } = await input.supabase
    .from("auto_apply_runs")
    .select(AUTO_APPLY_SELECT)
    .eq("user_id", input.userId)
    .eq("application_id", input.applicationId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) throw new Error(`Auto-apply runs could not be loaded: ${error.message}`);
  return ((data ?? []) as AutoApplyRunRow[]).map(mapAutoApplyRunRow);
}

export async function createAutoApplyRun(input: {
  supabase: SupabaseClient;
  userId: string;
  applicationId: string;
  tailoredResumeVersionId: string;
}): Promise<AutoApplyRun> {
  const application = await requireApplicationContext(input.supabase, input.userId, input.applicationId);

  const { data: selectedVersion, error: selectedVersionError } = await input.supabase
    .from("tailored_resume_versions")
    .select(TAILORED_RESUME_SELECT)
    .eq("id", input.tailoredResumeVersionId)
    .eq("user_id", input.userId)
    .eq("application_id", input.applicationId)
    .maybeSingle();

  if (selectedVersionError) {
    throw new Error(`Selected tailored resume lookup failed: ${selectedVersionError.message}`);
  }
  if (!selectedVersion) {
    throw new Error("Select a tailored resume version before creating an auto-apply run.");
  }

  const version = mapTailoredResumeVersionRow(selectedVersion as TailoredResumeVersionRow);
  if (!version.isSelected) {
    throw new Error("Auto-apply can start only after a tailored resume is selected.");
  }

  const { data, error } = await input.supabase
    .from("auto_apply_runs")
    .insert({
      user_id: input.userId,
      application_id: input.applicationId,
      tailored_resume_version_id: version.id,
      status: "awaiting_approval",
      run_metadata: {
        executor: "stub",
        roleTitle: application.title,
        roleCompany: application.company,
        gate: "explicit_final_approval_required",
        generatedAt: new Date().toISOString(),
      },
    })
    .select(AUTO_APPLY_SELECT)
    .single();

  if (error || !data) {
    throw new Error(`Auto-apply run could not be created: ${error?.message ?? "Unknown error"}`);
  }

  return mapAutoApplyRunRow(data as AutoApplyRunRow);
}

export async function approveAutoApplyRun(input: {
  supabase: SupabaseClient;
  userId: string;
  applicationId: string;
  runId: string;
}): Promise<AutoApplyRun> {
  await requireApplicationContext(input.supabase, input.userId, input.applicationId);

  const { data: currentRun, error: runLookupError } = await input.supabase
    .from("auto_apply_runs")
    .select(AUTO_APPLY_SELECT)
    .eq("id", input.runId)
    .eq("user_id", input.userId)
    .eq("application_id", input.applicationId)
    .maybeSingle();

  if (runLookupError) {
    throw new Error(`Auto-apply run lookup failed: ${runLookupError.message}`);
  }
  if (!currentRun) {
    throw new Error("Auto-apply run not found.");
  }

  const run = mapAutoApplyRunRow(currentRun as AutoApplyRunRow);
  if (run.status !== "awaiting_approval") {
    throw new Error("Only runs awaiting approval can be approved for submission.");
  }

  const nowIso = new Date().toISOString();
  const nextMetadata = {
    ...run.runMetadata,
    approvedAt: nowIso,
    approvedBy: "user",
    executorState: "pending_external_executor",
  };

  const { data, error } = await input.supabase
    .from("auto_apply_runs")
    .update({
      status: "approved_to_submit",
      run_metadata: nextMetadata,
      updated_at: nowIso,
      error: null,
    })
    .eq("id", input.runId)
    .eq("user_id", input.userId)
    .eq("application_id", input.applicationId)
    .select(AUTO_APPLY_SELECT)
    .maybeSingle();

  if (error) {
    throw new Error(`Auto-apply run approval failed: ${error.message}`);
  }
  if (!data) {
    throw new Error("Auto-apply run could not be updated.");
  }

  return mapAutoApplyRunRow(data as AutoApplyRunRow);
}
