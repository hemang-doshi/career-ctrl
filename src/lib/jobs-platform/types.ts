function objectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

function enumValue<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export type ConnectorType =
  | "public_feed"
  | "ats_company"
  | "company_page"
  | "saved_search"
  | "import"
  | "email_ingest"
  | "browser_session"
  | "authenticated_scrape";

export type ConnectorAuthMode = "public" | "api_key" | "session" | "import";
export type ConnectorStatus = "active" | "paused" | "error";
export type CrawlRunStatus = "queued" | "running" | "completed" | "failed" | "cancelled";
export type CrawlTriggerMode = "scheduled" | "manual" | "backfill" | "shadow";
export type CrawlTaskKind = "fetch" | "parse" | "canonicalize";
export type CrawlTaskStatus = "queued" | "running" | "completed" | "failed" | "retryable" | "skipped";
export type JobParseStatus = "parsed" | "partial" | "failed";
export type RemoteMode = "remote" | "hybrid" | "onsite" | "unknown";
export type EmploymentType = "full_time" | "part_time" | "contract" | "internship" | "temporary" | "unknown";
export type FitBand = "strong" | "medium" | "weak" | "unknown";
export type UserJobLastAction = "shortlist" | "dismiss" | "save" | "apply" | "none";

export type CompensationRange = {
  currency?: string;
  min?: number;
  max?: number;
  interval?: string;
};

export interface CanonicalJob {
  id: string;
  dedupeKey: string;
  canonicalUrl?: string | null;
  title: string;
  companyName: string;
  locationText?: string | null;
  descriptionText: string;
  summaryText?: string | null;
  remoteMode: RemoteMode;
  employmentType: EmploymentType;
  compensation: CompensationRange;
  tags: string[];
  sourceQualityScore: number;
  active: boolean;
  publishedAt?: string | null;
  expiresAt?: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface JobCandidate {
  id: string;
  rawArtifactId: string;
  connectorInstanceId: string;
  crawlTaskId?: string | null;
  provider: string;
  providerJobKey?: string | null;
  sourceUrl: string;
  canonicalUrl?: string | null;
  title: string;
  companyName: string;
  locationText?: string | null;
  descriptionText: string;
  remoteMode: RemoteMode;
  employmentType: EmploymentType;
  compensation: CompensationRange;
  fingerprint: string;
  parseStatus: JobParseStatus;
  parserVersion: string;
  postedAt?: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface JobProvenanceLink {
  id: string;
  canonicalJobId: string;
  jobCandidateId?: string | null;
  rawArtifactId?: string | null;
  connectorInstanceId?: string | null;
  provider: string;
  providerJobKey?: string | null;
  sourceUrl: string;
  canonicalUrl?: string | null;
  observedAt: string;
  isPrimary: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface UserJobState {
  id: string;
  userId: string;
  canonicalJobId: string;
  shortlist: boolean;
  dismissed: boolean;
  saved: boolean;
  appliedApplicationId?: string | null;
  notes?: string | null;
  lastAction: UserJobLastAction;
  shortlistedAt?: string | null;
  dismissedAt?: string | null;
  savedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserFitOverlay {
  id: string;
  userId: string;
  canonicalJobId: string;
  fitScore: number;
  fitBand: FitBand;
  reasons: string[];
  profileSnapshot: Record<string, unknown>;
  computedAt: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ConnectorInstance {
  id: string;
  ownerUserId?: string | null;
  connectorType: ConnectorType;
  authMode: ConnectorAuthMode;
  label: string;
  config: Record<string, unknown>;
  status: ConnectorStatus;
  lastHeartbeatAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CrawlRun {
  id: string;
  connectorInstanceId: string;
  crawlTargetId?: string | null;
  triggerMode: CrawlTriggerMode;
  status: CrawlRunStatus;
  stats: Record<string, unknown>;
  error?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CrawlTarget {
  id: string;
  connectorInstanceId: string;
  ownerUserId?: string | null;
  targetType: string;
  targetKey: string;
  targetUrl?: string | null;
  enabled: boolean;
  refreshIntervalMinutes: number;
  cursor: Record<string, unknown>;
  rateLimit: Record<string, unknown>;
  metadata: Record<string, unknown>;
  lastEnqueuedAt?: string | null;
  lastSuccessAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CrawlTask {
  id: string;
  crawlRunId: string;
  connectorInstanceId: string;
  crawlTargetId?: string | null;
  taskKind: CrawlTaskKind;
  status: CrawlTaskStatus;
  priority: number;
  attemptCount: number;
  availableAt: string;
  lockedAt?: string | null;
  rawArtifactId?: string | null;
  jobCandidateId?: string | null;
  canonicalJobId?: string | null;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CanonicalJobRow = {
  id: string;
  dedupe_key: string;
  canonical_url: string | null;
  title: string;
  company_name: string;
  location_text: string | null;
  description_text: string;
  summary_text: string | null;
  remote_mode: string;
  employment_type: string;
  compensation_json: unknown;
  tags: unknown;
  source_quality_score: number | null;
  active: boolean;
  published_at: string | null;
  expires_at: string | null;
  first_seen_at: string;
  last_seen_at: string;
  metadata_json: unknown;
  created_at: string;
  updated_at: string;
};

export type JobCandidateRow = {
  id: string;
  raw_artifact_id: string;
  connector_instance_id: string;
  crawl_task_id: string | null;
  provider: string;
  provider_job_key: string | null;
  source_url: string;
  canonical_url: string | null;
  title: string;
  company_name: string;
  location_text: string | null;
  description_text: string;
  remote_mode: string;
  employment_type: string;
  compensation_json: unknown;
  fingerprint: string;
  parse_status: string;
  parser_version: string;
  posted_at: string | null;
  metadata_json: unknown;
  created_at: string;
  updated_at: string;
};

export type JobProvenanceLinkRow = {
  id: string;
  canonical_job_id: string;
  job_candidate_id: string | null;
  raw_artifact_id: string | null;
  connector_instance_id: string | null;
  provider: string;
  provider_job_key: string | null;
  source_url: string;
  canonical_url: string | null;
  observed_at: string;
  is_primary: boolean;
  metadata_json: unknown;
  created_at: string;
};

export type UserJobStateRow = {
  id: string;
  user_id: string;
  canonical_job_id: string;
  shortlist: boolean;
  dismissed: boolean;
  saved: boolean;
  applied_application_id: string | null;
  notes: string | null;
  last_action: string;
  shortlisted_at: string | null;
  dismissed_at: string | null;
  saved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type UserFitOverlayRow = {
  id: string;
  user_id: string;
  canonical_job_id: string;
  fit_score: number | null;
  fit_band: string;
  reasons: unknown;
  profile_snapshot_json: unknown;
  computed_at: string;
  metadata_json: unknown;
  created_at: string;
  updated_at: string;
};

export type ConnectorInstanceRow = {
  id: string;
  owner_user_id: string | null;
  connector_type: string;
  auth_mode: string;
  label: string;
  config_json: unknown;
  status: string;
  last_heartbeat_at: string | null;
  created_at: string;
  updated_at: string;
};

export type CrawlRunRow = {
  id: string;
  connector_instance_id: string;
  crawl_target_id: string | null;
  trigger_mode: string;
  status: string;
  stats_json: unknown;
  error: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type CrawlTargetRow = {
  id: string;
  connector_instance_id: string;
  owner_user_id: string | null;
  target_type: string;
  target_key: string;
  target_url: string | null;
  enabled: boolean;
  refresh_interval_minutes: number | null;
  cursor_json: unknown;
  rate_limit_json: unknown;
  last_enqueued_at: string | null;
  last_success_at: string | null;
  metadata_json: unknown;
  created_at: string;
  updated_at: string;
};

export type CrawlTaskRow = {
  id: string;
  crawl_run_id: string;
  connector_instance_id: string;
  crawl_target_id: string | null;
  task_kind: string;
  status: string;
  priority: number | null;
  attempt_count: number | null;
  available_at: string;
  locked_at: string | null;
  raw_artifact_id: string | null;
  job_candidate_id: string | null;
  canonical_job_id: string | null;
  input_json: unknown;
  output_json: unknown;
  error: string | null;
  created_at: string;
  updated_at: string;
};

const REMOTE_MODES = ["remote", "hybrid", "onsite", "unknown"] as const;
const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "internship", "temporary", "unknown"] as const;
const PARSE_STATUSES = ["parsed", "partial", "failed"] as const;
const CONNECTOR_TYPES = [
  "public_feed",
  "ats_company",
  "company_page",
  "saved_search",
  "import",
  "email_ingest",
  "browser_session",
  "authenticated_scrape",
] as const;
const CONNECTOR_AUTH_MODES = ["public", "api_key", "session", "import"] as const;
const CONNECTOR_STATUSES = ["active", "paused", "error"] as const;
const CRAWL_RUN_STATUSES = ["queued", "running", "completed", "failed", "cancelled"] as const;
const CRAWL_TRIGGER_MODES = ["scheduled", "manual", "backfill", "shadow"] as const;
const CRAWL_TASK_KINDS = ["fetch", "parse", "canonicalize"] as const;
const CRAWL_TASK_STATUSES = ["queued", "running", "completed", "failed", "retryable", "skipped"] as const;
const USER_JOB_LAST_ACTIONS = ["shortlist", "dismiss", "save", "apply", "none"] as const;
const FIT_BANDS = ["strong", "medium", "weak", "unknown"] as const;

export function mapCanonicalJobRow(row: CanonicalJobRow): CanonicalJob {
  return {
    id: row.id,
    dedupeKey: row.dedupe_key,
    canonicalUrl: row.canonical_url,
    title: row.title,
    companyName: row.company_name,
    locationText: row.location_text,
    descriptionText: row.description_text,
    summaryText: row.summary_text,
    remoteMode: enumValue(row.remote_mode, REMOTE_MODES, "unknown"),
    employmentType: enumValue(row.employment_type, EMPLOYMENT_TYPES, "unknown"),
    compensation: objectRecord(row.compensation_json),
    tags: stringList(row.tags),
    sourceQualityScore: typeof row.source_quality_score === "number" ? row.source_quality_score : 0,
    active: row.active,
    publishedAt: row.published_at,
    expiresAt: row.expires_at,
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
    metadata: objectRecord(row.metadata_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapJobCandidateRow(row: JobCandidateRow): JobCandidate {
  return {
    id: row.id,
    rawArtifactId: row.raw_artifact_id,
    connectorInstanceId: row.connector_instance_id,
    crawlTaskId: row.crawl_task_id,
    provider: row.provider,
    providerJobKey: row.provider_job_key,
    sourceUrl: row.source_url,
    canonicalUrl: row.canonical_url,
    title: row.title,
    companyName: row.company_name,
    locationText: row.location_text,
    descriptionText: row.description_text,
    remoteMode: enumValue(row.remote_mode, REMOTE_MODES, "unknown"),
    employmentType: enumValue(row.employment_type, EMPLOYMENT_TYPES, "unknown"),
    compensation: objectRecord(row.compensation_json),
    fingerprint: row.fingerprint,
    parseStatus: enumValue(row.parse_status, PARSE_STATUSES, "failed"),
    parserVersion: row.parser_version,
    postedAt: row.posted_at,
    metadata: objectRecord(row.metadata_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapJobProvenanceLinkRow(row: JobProvenanceLinkRow): JobProvenanceLink {
  return {
    id: row.id,
    canonicalJobId: row.canonical_job_id,
    jobCandidateId: row.job_candidate_id,
    rawArtifactId: row.raw_artifact_id,
    connectorInstanceId: row.connector_instance_id,
    provider: row.provider,
    providerJobKey: row.provider_job_key,
    sourceUrl: row.source_url,
    canonicalUrl: row.canonical_url,
    observedAt: row.observed_at,
    isPrimary: row.is_primary,
    metadata: objectRecord(row.metadata_json),
    createdAt: row.created_at,
  };
}

export function mapUserJobStateRow(row: UserJobStateRow): UserJobState {
  return {
    id: row.id,
    userId: row.user_id,
    canonicalJobId: row.canonical_job_id,
    shortlist: row.shortlist,
    dismissed: row.dismissed,
    saved: row.saved,
    appliedApplicationId: row.applied_application_id,
    notes: row.notes,
    lastAction: enumValue(row.last_action, USER_JOB_LAST_ACTIONS, "none"),
    shortlistedAt: row.shortlisted_at,
    dismissedAt: row.dismissed_at,
    savedAt: row.saved_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapUserFitOverlayRow(row: UserFitOverlayRow): UserFitOverlay {
  return {
    id: row.id,
    userId: row.user_id,
    canonicalJobId: row.canonical_job_id,
    fitScore: typeof row.fit_score === "number" ? row.fit_score : 0,
    fitBand: enumValue(row.fit_band, FIT_BANDS, "unknown"),
    reasons: stringList(row.reasons),
    profileSnapshot: objectRecord(row.profile_snapshot_json),
    computedAt: row.computed_at,
    metadata: objectRecord(row.metadata_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapConnectorInstanceRow(row: ConnectorInstanceRow): ConnectorInstance {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    connectorType: enumValue(row.connector_type, CONNECTOR_TYPES, "public_feed"),
    authMode: enumValue(row.auth_mode, CONNECTOR_AUTH_MODES, "public"),
    label: row.label,
    config: objectRecord(row.config_json),
    status: enumValue(row.status, CONNECTOR_STATUSES, "active"),
    lastHeartbeatAt: row.last_heartbeat_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCrawlRunRow(row: CrawlRunRow): CrawlRun {
  return {
    id: row.id,
    connectorInstanceId: row.connector_instance_id,
    crawlTargetId: row.crawl_target_id,
    triggerMode: enumValue(row.trigger_mode, CRAWL_TRIGGER_MODES, "scheduled"),
    status: enumValue(row.status, CRAWL_RUN_STATUSES, "queued"),
    stats: objectRecord(row.stats_json),
    error: row.error,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCrawlTargetRow(row: CrawlTargetRow): CrawlTarget {
  return {
    id: row.id,
    connectorInstanceId: row.connector_instance_id,
    ownerUserId: row.owner_user_id,
    targetType: row.target_type,
    targetKey: row.target_key,
    targetUrl: row.target_url,
    enabled: row.enabled,
    refreshIntervalMinutes: typeof row.refresh_interval_minutes === "number" ? row.refresh_interval_minutes : 60,
    cursor: objectRecord(row.cursor_json),
    rateLimit: objectRecord(row.rate_limit_json),
    metadata: objectRecord(row.metadata_json),
    lastEnqueuedAt: row.last_enqueued_at,
    lastSuccessAt: row.last_success_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCrawlTaskRow(row: CrawlTaskRow): CrawlTask {
  return {
    id: row.id,
    crawlRunId: row.crawl_run_id,
    connectorInstanceId: row.connector_instance_id,
    crawlTargetId: row.crawl_target_id,
    taskKind: enumValue(row.task_kind, CRAWL_TASK_KINDS, "fetch"),
    status: enumValue(row.status, CRAWL_TASK_STATUSES, "queued"),
    priority: typeof row.priority === "number" ? row.priority : 100,
    attemptCount: typeof row.attempt_count === "number" ? row.attempt_count : 0,
    availableAt: row.available_at,
    lockedAt: row.locked_at,
    rawArtifactId: row.raw_artifact_id,
    jobCandidateId: row.job_candidate_id,
    canonicalJobId: row.canonical_job_id,
    input: objectRecord(row.input_json),
    output: objectRecord(row.output_json),
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
