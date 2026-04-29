export const TAILORED_RESUME_VERSION_STATUSES = [
  "drafting",
  "ready",
  "failed",
  "archived",
] as const;

export type TailoredResumeVersionStatus = (typeof TAILORED_RESUME_VERSION_STATUSES)[number];

export const AUTO_APPLY_RUN_STATUSES = [
  "drafting",
  "awaiting_approval",
  "approved_to_submit",
  "submitted",
  "failed",
  "cancelled",
] as const;

export type AutoApplyRunStatus = (typeof AUTO_APPLY_RUN_STATUSES)[number];

export type TailoredResumeVersion = {
  id: string;
  userId: string;
  applicationId: string;
  sourceResumeId?: string;
  generatedText: string;
  status: TailoredResumeVersionStatus;
  isSelected: boolean;
  generationMetadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type TailoredResumeVersionSummary = Omit<TailoredResumeVersion, "generatedText">;

export type AutoApplyRun = {
  id: string;
  userId: string;
  applicationId: string;
  tailoredResumeVersionId?: string;
  status: AutoApplyRunStatus;
  error?: string;
  runMetadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type AutoApplyRunSummary = Omit<AutoApplyRun, "runMetadata">;

export type TailoredResumeVersionRow = {
  id: string;
  user_id: string;
  application_id: string;
  source_resume_id: string | null;
  generated_text?: string | null;
  status: string;
  is_selected: boolean;
  generation_metadata: unknown;
  created_at: string;
  updated_at: string;
};

export type AutoApplyRunRow = {
  id: string;
  user_id: string;
  application_id: string;
  tailored_resume_version_id: string | null;
  status: string;
  error: string | null;
  run_metadata?: unknown;
  created_at: string;
  updated_at: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isTailoredResumeVersionStatus(value: string): value is TailoredResumeVersionStatus {
  return (TAILORED_RESUME_VERSION_STATUSES as readonly string[]).includes(value);
}

export function isAutoApplyRunStatus(value: string): value is AutoApplyRunStatus {
  return (AUTO_APPLY_RUN_STATUSES as readonly string[]).includes(value);
}

export function mapTailoredResumeVersionRow(row: TailoredResumeVersionRow): TailoredResumeVersion {
  return {
    id: row.id,
    userId: row.user_id,
    applicationId: row.application_id,
    sourceResumeId: row.source_resume_id ?? undefined,
    generatedText: row.generated_text ?? "",
    status: isTailoredResumeVersionStatus(row.status) ? row.status : "drafting",
    isSelected: row.is_selected,
    generationMetadata: isRecord(row.generation_metadata) ? row.generation_metadata : {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapTailoredResumeVersionSummary(row: TailoredResumeVersionRow): TailoredResumeVersionSummary {
  const mapped = mapTailoredResumeVersionRow(row);
  return {
    id: mapped.id,
    userId: mapped.userId,
    applicationId: mapped.applicationId,
    sourceResumeId: mapped.sourceResumeId,
    status: mapped.status,
    isSelected: mapped.isSelected,
    generationMetadata: mapped.generationMetadata,
    createdAt: mapped.createdAt,
    updatedAt: mapped.updatedAt,
  };
}

export function mapAutoApplyRunRow(row: AutoApplyRunRow): AutoApplyRun {
  return {
    id: row.id,
    userId: row.user_id,
    applicationId: row.application_id,
    tailoredResumeVersionId: row.tailored_resume_version_id ?? undefined,
    status: isAutoApplyRunStatus(row.status) ? row.status : "drafting",
    error: row.error ?? undefined,
    runMetadata: isRecord(row.run_metadata) ? row.run_metadata : {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapAutoApplyRunSummary(row: AutoApplyRunRow): AutoApplyRunSummary {
  const mapped = mapAutoApplyRunRow(row);
  return {
    id: mapped.id,
    userId: mapped.userId,
    applicationId: mapped.applicationId,
    tailoredResumeVersionId: mapped.tailoredResumeVersionId,
    status: mapped.status,
    error: mapped.error,
    createdAt: mapped.createdAt,
    updatedAt: mapped.updatedAt,
  };
}
