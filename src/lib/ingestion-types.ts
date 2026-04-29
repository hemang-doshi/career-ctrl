export type JobSourceType =
  | "manual"
  | "url"
  | "saved_search"
  | "ats_company"
  | "public_api"
  | "remote_feed"
  | "career_page";

export type IngestionRunStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export type IngestionTaskStatus = "queued" | "running" | "completed" | "failed" | "skipped";

export interface JobSource {
  id: string;
  userId: string;
  type: JobSourceType;
  label: string;
  config: Record<string, unknown>;
  enabled: boolean;
  lastRunAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface IngestionRun {
  id: string;
  userId: string;
  sourceId?: string | null;
  status: IngestionRunStatus;
  startedAt?: string | null;
  completedAt?: string | null;
  stats: Record<string, unknown>;
  error?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface IngestionTask {
  id: string;
  userId: string;
  runId?: string | null;
  sourceId?: string | null;
  url?: string | null;
  status: IngestionTaskStatus;
  attempts: number;
  error?: string | null;
  lockedAt?: string | null;
  resultJobId?: string | null;
  resultDraftId?: string | null;
  metadata: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
}

export interface RawJobDocument {
  id: string;
  userId: string;
  taskId?: string | null;
  sourceUrl?: string | null;
  rawText?: string | null;
  rawHtmlStoragePath?: string | null;
  contentHash?: string | null;
  fetchedAt: string;
  metadata: Record<string, unknown>;
  createdAt?: string;
}

export type JobSourceRow = {
  id: string;
  user_id: string;
  type: string;
  label: string;
  config_json: unknown;
  enabled: boolean;
  last_run_at: string | null;
  created_at: string;
  updated_at: string;
};

export type IngestionRunRow = {
  id: string;
  user_id: string;
  source_id: string | null;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  stats_json: unknown;
  error: string | null;
  created_at: string;
  updated_at: string;
};

export type IngestionTaskRow = {
  id: string;
  user_id: string;
  run_id: string | null;
  source_id: string | null;
  url: string | null;
  status: string;
  attempts: number;
  error: string | null;
  locked_at: string | null;
  result_job_id: string | null;
  result_draft_id: string | null;
  metadata_json: unknown;
  created_at: string;
  updated_at: string;
};

export type RawJobDocumentRow = {
  id: string;
  user_id: string;
  task_id: string | null;
  source_url: string | null;
  raw_text: string | null;
  raw_html_storage_path: string | null;
  content_hash: string | null;
  fetched_at: string;
  metadata_json: unknown;
  created_at: string;
};

const sourceTypes = new Set<JobSourceType>([
  "manual",
  "url",
  "saved_search",
  "ats_company",
  "public_api",
  "remote_feed",
  "career_page",
]);
const runStatuses = new Set<IngestionRunStatus>([
  "queued",
  "running",
  "completed",
  "failed",
  "cancelled",
]);
const taskStatuses = new Set<IngestionTaskStatus>([
  "queued",
  "running",
  "completed",
  "failed",
  "skipped",
]);

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function mapJobSourceRow(row: JobSourceRow): JobSource {
  return {
    id: row.id,
    userId: row.user_id,
    type: sourceTypes.has(row.type as JobSourceType) ? (row.type as JobSourceType) : "manual",
    label: row.label,
    config: record(row.config_json),
    enabled: row.enabled,
    lastRunAt: row.last_run_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapIngestionRunRow(row: IngestionRunRow): IngestionRun {
  return {
    id: row.id,
    userId: row.user_id,
    sourceId: row.source_id,
    status: runStatuses.has(row.status as IngestionRunStatus)
      ? (row.status as IngestionRunStatus)
      : "queued",
    startedAt: row.started_at,
    completedAt: row.completed_at,
    stats: record(row.stats_json),
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapIngestionTaskRow(row: IngestionTaskRow): IngestionTask {
  return {
    id: row.id,
    userId: row.user_id,
    runId: row.run_id,
    sourceId: row.source_id,
    url: row.url,
    status: taskStatuses.has(row.status as IngestionTaskStatus)
      ? (row.status as IngestionTaskStatus)
      : "queued",
    attempts: row.attempts,
    error: row.error,
    lockedAt: row.locked_at,
    resultJobId: row.result_job_id,
    resultDraftId: row.result_draft_id,
    metadata: record(row.metadata_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapRawJobDocumentRow(row: RawJobDocumentRow): RawJobDocument {
  return {
    id: row.id,
    userId: row.user_id,
    taskId: row.task_id,
    sourceUrl: row.source_url,
    rawText: row.raw_text,
    rawHtmlStoragePath: row.raw_html_storage_path,
    contentHash: row.content_hash,
    fetchedAt: row.fetched_at,
    metadata: record(row.metadata_json),
    createdAt: row.created_at,
  };
}
