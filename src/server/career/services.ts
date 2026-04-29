import type {
  ApplyQueue,
  ApplyQueueItem,
  Checklist,
  CompileArtifact,
  CorpusHealth,
  OpportunityDetail,
  OpportunityPage,
  OpportunitySource,
  OpportunityState,
  OpportunitySummary,
  ResumeVersion,
  ResumeVersionKind,
  ResumeVersionPage,
  SourceMetric,
  SourceType,
} from "@/features/career/shared/types";
import { normalizeExternalJobUrl } from "../../lib/external-url";

export class CareerServiceError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, options: { code?: string; status?: number; details?: unknown } = {}) {
    super(message);
    this.name = "CareerServiceError";
    this.code = options.code ?? "career_service_error";
    this.status = options.status ?? 500;
    this.details = options.details;
  }
}

export type OpportunityRow = {
  id: string;
  title: string;
  company: string;
  location?: string | null;
  workplace_type?: string | null;
  compensation_text?: string | null;
  description?: string | null;
  description_preview?: string | null;
  requirements?: string[] | null;
  seniority?: string | null;
  tags?: string[] | null;
  fit_score?: number | null;
  posted_at?: string | null;
  fetched_at?: string | null;
  apply_url?: string | null;
  source_id?: string | null;
  source_quality?: number | null;
  provenance_complete?: boolean | null;
  connector_instances?: SourceRow | SourceRow[] | null;
  user_job_state?: UserJobStateRow[] | UserJobStateRow | null;
  job_provenance?: ProvenanceRow[] | null;
};

export type SourceRow = {
  id: string;
  name?: string | null;
  label?: string | null;
  source_type?: string | null;
  connector_type?: string | null;
  quality?: number | null;
  source_quality?: number | null;
  failure_count?: number | null;
  last_success_at?: string | null;
};

export type UserJobStateRow = {
  state?: string | null;
  application_id?: string | null;
  checklist?: Partial<Checklist> | null;
  notes?: string | null;
  outcome?: string | null;
  updated_at?: string | null;
};

export type ProvenanceRow = {
  source_name?: string | null;
  connector_type?: string | null;
  fetched_at?: string | null;
  source_quality?: number | null;
  failure_count?: number | null;
};

export type OpportunityListInput = {
  userId: string;
  search?: string;
  source?: string;
  freshness?: "fresh" | "7d" | "30d" | "all";
  state?: "open" | "saved" | "dismissed" | "apply_prep";
  sort?: "recommended" | "freshest" | "source_quality";
  cursor?: string | null;
  limit?: number;
};

export type OpportunityListResult = {
  rows: OpportunityRow[];
  totalEstimate?: number | null;
  offset: number;
  hasNext: boolean;
};

export type ResumeVersionRow = {
  id: string;
  name: string;
  kind: string;
  target_role?: string | null;
  target_company?: string | null;
  notes?: string | null;
  tex_source: string;
  selected_default?: boolean | null;
  updated_at?: string | null;
  latex_compile_artifacts?: CompileArtifactRow[] | CompileArtifactRow | null;
  attached_application_ids?: string[] | null;
};

export type CompileArtifactRow = {
  id: string;
  status: string;
  pdf_url?: string | null;
  pdf_storage_path?: string | null;
  error_summary?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type ApplyQueueRow = {
  applicationId: string;
  opportunity: OpportunityRow;
  state: OpportunityState;
  selectedResumeVersionId?: string | null;
  selectedResumeVersionName?: string | null;
  selectedResumeCompileStatus?: CompileArtifact["status"] | null;
  checklist?: Partial<Checklist> | null;
  updatedAt?: string | null;
  outcome?: OpportunityState | null;
  notes?: string | null;
};

export type ApplicationSubmissionReadinessRow = {
  applicationId: string;
  checklist?: Partial<Checklist> | null;
  selectedResumeVersionId?: string | null;
  selectedResumeUserId?: string | null;
  latestSuccessfulCompile?: CompileArtifactRow | null;
};

export type CorpusHealthRow = {
  activeOpportunities: number;
  freshOpportunities: number;
  failedSources: number;
  lastSuccessAt?: string | null;
  queueDepth?: number | null;
  sources: SourceMetric[];
};

export type CareerRepository = {
  listOpportunityRecords(input: OpportunityListInput & { limit: number }): Promise<OpportunityListResult>;
  listSources(): Promise<SourceRow[]>;
  getOpportunityRecord(id: string, userId: string): Promise<OpportunityRow | null>;
  listApplyQueueRows?(userId: string): Promise<ApplyQueueRow[]>;
  listResumeVersionRows?(userId: string): Promise<ResumeVersionRow[]>;
  getResumeVersionRow?(userId: string, resumeVersionId: string): Promise<ResumeVersionRow | null>;
  createResumeVersion?(
    input: ResumeVersionWriteInput & { userId: string; now: string },
  ): Promise<ResumeVersionRow>;
  updateResumeVersion?(
    input: Partial<ResumeVersionWriteInput> & { userId: string; resumeVersionId: string; now: string },
  ): Promise<ResumeVersionRow>;
  getCompileArtifact?(
    input: { userId: string; resumeVersionId: string; compileId: string },
  ): Promise<CompileArtifactRow | null>;
  upsertUserJobState(input: {
    userId: string;
    globalJobId: string;
    state: OpportunityState;
    applicationId?: string | null;
    checklist?: Checklist;
    now: string;
  }): Promise<void>;
  ensureApplication(input: {
    userId: string;
    globalJobId: string;
    now: string;
  }): Promise<{ id: string }>;
  updateApplication(input: {
    userId: string;
    applicationId: string;
    selectedResumeVersionId?: string | null;
    checklist?: Partial<Checklist>;
    state?: OpportunityState;
    submittedAt?: string | null;
    outcome?: OpportunityState | null;
    now?: string;
  }): Promise<void>;
  getApplicationSubmissionReadiness?(input: {
    userId: string;
    applicationId: string;
  }): Promise<ApplicationSubmissionReadinessRow | null>;
  getLatestSuccessfulCompile(resumeVersionId: string, userId: string): Promise<CompileArtifactRow | null>;
  insertCompileArtifact(input: {
    userId: string;
    resumeVersionId: string;
    sourceHash: string;
    now: string;
  }): Promise<CompileArtifactRow>;
  updateSourceMetric(input: {
    sourceId: string;
    fetchedCount: number;
    acceptedCount: number;
    duplicateCount: number;
    staleCount: number;
    failureCount: number;
    lastSuccessAt?: string | null;
    quality: number;
  }): Promise<void>;
  getCorpusHealth?(): Promise<CorpusHealthRow>;
};

export type ResumeVersionWriteInput = {
  name: string;
  kind: ResumeVersionKind;
  targetRole?: string | null;
  targetCompany?: string | null;
  notes?: string | null;
  texSource: string;
  selectedDefault?: boolean;
};

export async function listOpportunities(
  repository: CareerRepository,
  input: OpportunityListInput,
): Promise<OpportunityPage> {
  const limit = clampLimit(input.limit);
  const result = await repository.listOpportunityRecords({
    ...input,
    limit,
  });
  const rows = result.rows.slice(0, limit);
  const sources = await repository.listSources();

  return {
    items: rows.map(mapOpportunitySummary),
    nextCursor: result.hasNext ? encodeCursor(result.offset + limit) : null,
    previousCursor: result.offset > 0 ? encodeCursor(Math.max(0, result.offset - limit)) : null,
    totalEstimate: result.totalEstimate ?? null,
    activeCount: result.totalEstimate ?? rows.length,
    sources: sources.map((source) => {
      const mapped = mapSourceOption(source);
      return { id: mapped.id, name: mapped.name, type: mapped.type };
    }),
  };
}

export async function getOpportunityDetail(
  repository: CareerRepository,
  input: { userId: string; globalJobId: string },
): Promise<OpportunityDetail> {
  const row = await repository.getOpportunityRecord(input.globalJobId, input.userId);
  if (!row) {
    throw new CareerServiceError("Opportunity was not found.", {
      code: "opportunity_not_found",
      status: 404,
    });
  }

  return {
    ...mapOpportunitySummary(row),
    description: row.description ?? row.description_preview ?? null,
    requirements: row.requirements ?? [],
    seniority: row.seniority ?? null,
    provenance: (row.job_provenance ?? []).map((item) => ({
      sourceName: item.source_name ?? "Unknown source",
      connectorType: normalizeSourceType(item.connector_type),
      fetchedAt: item.fetched_at ?? null,
      sourceQuality: numberOrNull(item.source_quality),
      failureCount: numberOrNull(item.failure_count),
    })),
  };
}

export async function saveOpportunity(
  repository: CareerRepository,
  input: { userId: string; globalJobId: string; now: string },
) {
  await repository.upsertUserJobState({ ...input, state: "saved" });
  return { ok: true as const };
}

export async function dismissOpportunity(
  repository: CareerRepository,
  input: { userId: string; globalJobId: string; now: string },
) {
  await repository.upsertUserJobState({ ...input, state: "dismissed" });
  return { ok: true as const };
}

export async function startApplyPrep(
  repository: CareerRepository,
  input: { userId: string; globalJobId: string; now: string },
) {
  const application = await repository.ensureApplication(input);
  await repository.upsertUserJobState({
    ...input,
    state: "apply_prep",
    applicationId: application.id,
    checklist: defaultChecklist(),
  });

  return { ok: true as const, applicationId: application.id };
}

export async function listApplyQueue(
  repository: CareerRepository,
  input: { userId: string },
): Promise<ApplyQueue> {
  if (!repository.listApplyQueueRows) {
    throw new CareerServiceError("Apply queue repository is not configured.", {
      code: "repository_not_configured",
    });
  }

  const items = (await repository.listApplyQueueRows(input.userId)).map(mapApplyQueueItem);
  const counts = items.reduce<Partial<Record<OpportunityState, number>>>((current, item) => {
    current[item.state] = (current[item.state] ?? 0) + 1;
    return current;
  }, {});

  return { items, counts };
}

export async function updateApplicationState(
  repository: CareerRepository,
  input: {
    userId: string;
    applicationId: string;
    checklist?: Partial<Checklist>;
    selectedResumeVersionId?: string;
    outcome?: OpportunityState;
    now: string;
  },
) {
  if (input.outcome === "submitted") {
    throw new CareerServiceError(
      "Use the submitted transition endpoint so readiness checks always run.",
      {
        code: "application_submission_requires_dedicated_endpoint",
        status: 409,
      },
    );
  }

  if (input.selectedResumeVersionId) {
    await attachResumeToApplication(repository, {
      userId: input.userId,
      applicationId: input.applicationId,
      resumeVersionId: input.selectedResumeVersionId,
      now: input.now,
    });
  }

  if (input.checklist || input.outcome) {
    await repository.updateApplication({
      userId: input.userId,
      applicationId: input.applicationId,
      checklist: sanitizeManualChecklistPatch(input.checklist),
      outcome: input.outcome,
      state: input.outcome,
      now: input.now,
    });
  }

  return {
    applicationId: input.applicationId,
    resumeVersionId: input.selectedResumeVersionId,
  };
}

export async function markApplicationSubmitted(
  repository: CareerRepository,
  input: { userId: string; applicationId: string; now: string },
) {
  await assertApplicationReadyForSubmission(repository, input);

  await repository.updateApplication({
    userId: input.userId,
    applicationId: input.applicationId,
    state: "submitted",
    submittedAt: input.now,
    now: input.now,
  });
  return { ok: true as const };
}

export async function listResumeVersions(
  repository: CareerRepository,
  input: { userId: string },
): Promise<ResumeVersionPage> {
  if (!repository.listResumeVersionRows) {
    throw new CareerServiceError("Resume repository is not configured.", {
      code: "repository_not_configured",
    });
  }

  return {
    items: (await repository.listResumeVersionRows(input.userId)).map(mapResumeVersion),
  };
}

export async function createResumeVersion(
  repository: CareerRepository,
  input: ResumeVersionWriteInput & { userId: string; now: string },
): Promise<ResumeVersion> {
  validateResumeInput(input);
  if (!repository.createResumeVersion) {
    throw new CareerServiceError("Resume repository is not configured.", {
      code: "repository_not_configured",
    });
  }

  return mapResumeVersion(await repository.createResumeVersion(input));
}

export async function updateResumeVersion(
  repository: CareerRepository,
  input: Partial<ResumeVersionWriteInput> & { userId: string; resumeVersionId: string; now: string },
): Promise<ResumeVersion> {
  validateResumeInput(input);
  if (!repository.updateResumeVersion) {
    throw new CareerServiceError("Resume repository is not configured.", {
      code: "repository_not_configured",
    });
  }

  return mapResumeVersion(await repository.updateResumeVersion(input));
}

export async function getResumeVersion(
  repository: CareerRepository,
  input: { userId: string; resumeVersionId: string },
): Promise<ResumeVersion> {
  if (!repository.getResumeVersionRow) {
    throw new CareerServiceError("Resume repository is not configured.", {
      code: "repository_not_configured",
    });
  }
  const version = await repository.getResumeVersionRow(input.userId, input.resumeVersionId);
  if (!version) {
    throw new CareerServiceError("Resume version was not found.", {
      code: "resume_version_not_found",
      status: 404,
    });
  }
  return mapResumeVersion(version);
}

export async function requestResumeCompile(
  repository: CareerRepository,
  input: { userId: string; resumeVersionId: string; now: string },
): Promise<CompileArtifact> {
  const version = repository.getResumeVersionRow
    ? await repository.getResumeVersionRow(input.userId, input.resumeVersionId)
    : null;
  if (repository.getResumeVersionRow && !version) {
    throw new CareerServiceError("Resume version was not found.", {
      code: "resume_version_not_found",
      status: 404,
    });
  }
  const sourceHash = await stableHash(version?.tex_source ?? input.resumeVersionId);
  const artifact = await repository.insertCompileArtifact({
    ...input,
    sourceHash,
  });
  return mapCompileArtifact(input.resumeVersionId, artifact);
}

export async function getCompileStatus(
  repository: CareerRepository,
  input: { userId: string; resumeVersionId: string; compileId: string },
): Promise<CompileArtifact> {
  if (!repository.getCompileArtifact) {
    throw new CareerServiceError("Resume compile repository is not configured.", {
      code: "repository_not_configured",
    });
  }
  const artifact = await repository.getCompileArtifact(input);
  if (!artifact) {
    throw new CareerServiceError("Compile artifact was not found.", {
      code: "compile_not_found",
      status: 404,
    });
  }
  return mapCompileArtifact(input.resumeVersionId, artifact);
}

export async function attachResumeToApplication(
  repository: CareerRepository,
  input: { userId: string; applicationId: string; resumeVersionId: string; now?: string },
) {
  const latestCompile = await repository.getLatestSuccessfulCompile(
    input.resumeVersionId,
    input.userId,
  );
  if (!latestCompile) {
    throw new CareerServiceError("A successful PDF compile is required before attaching this resume.", {
      code: "resume_compile_required",
      status: 409,
    });
  }

  await repository.updateApplication({
    userId: input.userId,
    applicationId: input.applicationId,
    selectedResumeVersionId: input.resumeVersionId,
    checklist: {
      resumeSelected: true,
      compiledPdfReady: true,
    },
    now: input.now,
  });

  return {
    applicationId: input.applicationId,
    resumeVersionId: input.resumeVersionId,
  };
}

export async function updateSourceMetrics(
  repository: CareerRepository,
  input: {
    sourceId: string;
    fetchedCount: number;
    acceptedCount: number;
    duplicateCount: number;
    staleCount: number;
    failureCount: number;
    lastSuccessAt?: string | null;
  },
) {
  await repository.updateSourceMetric({
    ...input,
    quality: calculateSourceQuality(input),
  });
}

export async function getCorpusHealth(repository: CareerRepository): Promise<CorpusHealth> {
  if (!repository.getCorpusHealth) {
    throw new CareerServiceError("Corpus health repository is not configured.", {
      code: "repository_not_configured",
    });
  }
  const health = await repository.getCorpusHealth();
  const status =
    health.sources.length === 0
      ? "not_provisioned"
      : health.failedSources > 2
        ? "failing"
        : health.failedSources > 0 || health.queueDepth
          ? "degraded"
          : "healthy";

  return {
    ...health,
    status,
  };
}

export function clampLimit(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return 25;
  return Math.min(100, Math.max(1, Math.trunc(parsed)));
}

export function decodeCursor(cursor?: string | null) {
  if (!cursor) return 0;
  try {
    const decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      offset?: unknown;
    };
    const offset = Number(decoded.offset);
    return Number.isFinite(offset) && offset > 0 ? Math.trunc(offset) : 0;
  } catch {
    throw new CareerServiceError("Invalid pagination cursor.", {
      code: "invalid_cursor",
      status: 400,
    });
  }
}

export function encodeCursor(offset: number) {
  return Buffer.from(JSON.stringify({ offset }), "utf8").toString("base64url");
}

export function defaultChecklist(): Checklist {
  return {
    opportunityReviewed: true,
    resumeSelected: false,
    compiledPdfReady: false,
    externalApplicationOpened: false,
  };
}

function mapOpportunitySummary(row: OpportunityRow): OpportunitySummary {
  const state = firstState(row.user_job_state);
  const source = firstSource(row.connector_instances);

  return {
    id: row.id,
    title: row.title,
    company: row.company,
    location: row.location ?? null,
    workplaceType: row.workplace_type ?? null,
    compensation: row.compensation_text ?? null,
    postedAt: row.posted_at ?? null,
    fetchedAt: row.fetched_at ?? null,
    fitScore: numberOrNull(row.fit_score),
    tags: row.tags ?? [],
    source: mapSourceOption(source),
    sourceQuality: numberOrNull(row.source_quality ?? source?.source_quality ?? source?.quality),
    provenanceComplete: row.provenance_complete ?? null,
    userState: normalizeState(state?.state),
    applyUrl: normalizeExternalJobUrl(row.apply_url),
    descriptionPreview: row.description_preview ?? row.description ?? null,
  };
}

function mapApplyQueueItem(row: ApplyQueueRow): ApplyQueueItem {
  return {
    applicationId: row.applicationId,
    opportunity: mapOpportunitySummary(row.opportunity),
    state: row.state,
    selectedResumeVersionId: row.selectedResumeVersionId ?? null,
    selectedResumeVersionName: row.selectedResumeVersionName ?? null,
    selectedResumeCompileStatus: row.selectedResumeCompileStatus ?? null,
    checklist: {
      ...defaultChecklist(),
      ...(row.checklist ?? {}),
      resumeSelected: Boolean(row.selectedResumeVersionId),
      compiledPdfReady: row.selectedResumeCompileStatus === "succeeded",
    },
    updatedAt: row.updatedAt ?? null,
    outcome: row.outcome ?? null,
    notes: row.notes ?? null,
  };
}

async function assertApplicationReadyForSubmission(
  repository: CareerRepository,
  input: { userId: string; applicationId: string },
) {
  if (!repository.getApplicationSubmissionReadiness) {
    throw new CareerServiceError("Application readiness repository is not configured.", {
      code: "repository_not_configured",
    });
  }

  const readiness = await repository.getApplicationSubmissionReadiness(input);
  if (!readiness) {
    throw new CareerServiceError("Application was not found.", {
      code: "application_not_found",
      status: 404,
    });
  }

  const checklist = {
    ...defaultChecklist(),
    ...(readiness.checklist ?? {}),
  };
  const missing: string[] = [];
  if (!checklist.opportunityReviewed) missing.push("opportunity_reviewed");
  if (!checklist.externalApplicationOpened) missing.push("external_application_opened");
  if (!readiness.selectedResumeVersionId) missing.push("resume_selected");
  if (
    readiness.selectedResumeVersionId &&
    readiness.selectedResumeUserId !== input.userId
  ) {
    missing.push("resume_selected");
  }
  if (!readiness.latestSuccessfulCompile) missing.push("compiled_pdf_ready");

  if (missing.length > 0) {
    throw new CareerServiceError(
      "Submission is not ready yet. Complete the checklist and compile the selected resume, then try again.",
      {
        code: "application_submission_not_ready",
        status: 409,
        details: { missing },
      },
    );
  }
}

function sanitizeManualChecklistPatch(
  checklist: Partial<Checklist> | undefined,
): Partial<Checklist> | undefined {
  if (!checklist) return undefined;
  const patch: Partial<Checklist> = {};
  if (typeof checklist.opportunityReviewed === "boolean") {
    patch.opportunityReviewed = checklist.opportunityReviewed;
  }
  if (typeof checklist.externalApplicationOpened === "boolean") {
    patch.externalApplicationOpened = checklist.externalApplicationOpened;
  }
  if (typeof checklist.coverNotePrepared === "boolean") {
    patch.coverNotePrepared = checklist.coverNotePrepared;
  }
  if (typeof checklist.contactNoted === "boolean") {
    patch.contactNoted = checklist.contactNoted;
  }
  return Object.keys(patch).length > 0 ? patch : undefined;
}

function mapResumeVersion(row: ResumeVersionRow): ResumeVersion {
  return {
    id: row.id,
    name: row.name,
    kind: normalizeResumeKind(row.kind),
    targetRole: row.target_role ?? null,
    targetCompany: row.target_company ?? null,
    notes: row.notes ?? null,
    texSource: row.tex_source,
    updatedAt: row.updated_at ?? null,
    selectedDefault: Boolean(row.selected_default),
    latestCompile: firstCompile(row.latex_compile_artifacts)
      ? mapCompileArtifact(row.id, firstCompile(row.latex_compile_artifacts)!)
      : null,
    attachedApplicationIds: row.attached_application_ids ?? [],
  };
}

function mapCompileArtifact(resumeVersionId: string, row: CompileArtifactRow): CompileArtifact {
  return {
    id: row.id,
    status: normalizeCompileStatus(row.status),
    pdfUrl:
      row.pdf_url ??
      (row.pdf_storage_path
        ? `/api/resume-versions/${encodeURIComponent(resumeVersionId)}/pdf?artifactId=${encodeURIComponent(row.id)}`
        : null),
    errorSummary: row.error_summary ?? null,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

function mapSourceOption(row?: SourceRow | null): OpportunitySource & { id: string } {
  return {
    id: row?.id ?? "unknown",
    name: row?.name ?? row?.label ?? "Unknown source",
    type: normalizeSourceType(row?.source_type ?? row?.connector_type),
    quality: numberOrNull(row?.quality ?? row?.source_quality),
    failureCount: numberOrNull(row?.failure_count),
    lastSuccessAt: row?.last_success_at ?? null,
  };
}

function firstState(value: OpportunityRow["user_job_state"]) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function firstSource(value: OpportunityRow["connector_instances"]) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function firstCompile(value: ResumeVersionRow["latex_compile_artifacts"]) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function normalizeState(value?: string | null): OpportunityState | null {
  const states: OpportunityState[] = [
    "open",
    "saved",
    "dismissed",
    "apply_prep",
    "submitted",
    "interview",
    "offer",
    "rejected",
    "closed",
    "withdrawn",
    "no_response",
  ];
  return states.includes(value as OpportunityState) ? (value as OpportunityState) : null;
}

function normalizeSourceType(value?: string | null): SourceType {
  if (value === "aggregator" || value === "ats" || value === "company_feed" || value === "manual") {
    return value;
  }
  if (value === "api_key_aggregator") return "aggregator";
  if (value === "ats_company") return "ats";
  return "unknown";
}

function normalizeResumeKind(value?: string | null): ResumeVersionKind {
  if (value === "base" || value === "tailored" || value === "generated") return value;
  return "base";
}

function normalizeCompileStatus(value?: string | null): CompileArtifact["status"] {
  if (
    value === "queued" ||
    value === "running" ||
    value === "succeeded" ||
    value === "failed" ||
    value === "stale"
  ) {
    return value;
  }
  return "idle";
}

function validateResumeInput(input: Partial<ResumeVersionWriteInput>) {
  if (typeof input.name === "string" && input.name.trim().length === 0) {
    throw new CareerServiceError("Resume version name is required.", {
      code: "invalid_resume_name",
      status: 400,
    });
  }
  if (typeof input.texSource === "string") {
    if (input.texSource.trim().length === 0) {
      throw new CareerServiceError("LaTeX source is required.", {
        code: "invalid_tex_source",
        status: 400,
      });
    }
    if (input.texSource.length > 200_000) {
      throw new CareerServiceError("LaTeX source exceeds the 200 KB limit.", {
        code: "tex_source_too_large",
        status: 413,
      });
    }
  }
}

function calculateSourceQuality(input: {
  fetchedCount: number;
  acceptedCount: number;
  failureCount: number;
}) {
  if (input.fetchedCount <= 0) return input.failureCount > 0 ? 0 : 1;
  const acceptance = input.acceptedCount / input.fetchedCount;
  const failurePenalty = Math.min(0.4, input.failureCount * 0.1);
  return Math.max(0, Math.min(1, round2(acceptance * (1 - failurePenalty))));
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function numberOrNull(value: unknown): number | null {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

async function stableHash(value: string) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
