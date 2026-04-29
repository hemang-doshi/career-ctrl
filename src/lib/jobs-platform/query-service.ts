import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApplicationStatus } from "../career-data";
import type {
  CanonicalJob,
  CanonicalJobRow,
  JobProvenanceLinkRow,
  UserFitOverlay,
  UserFitOverlayRow,
  UserJobState,
  UserJobStateRow,
} from "./types";
import { mapCanonicalJobRow, mapUserFitOverlayRow, mapUserJobStateRow } from "./types";
import { TECH_STARTER_SOURCES } from "./starter-catalog";

export type GlobalJobStatus = "open" | "saved" | "applied" | "dismissed";
export type GlobalJobSort = "latest" | "fit" | "source_quality";

type TrackerLinkState = {
  trackerJobId?: string;
  applicationId?: string;
  noteText?: string;
};

type GlobalJobsQueryInput = {
  userId: string;
  page?: number;
  pageSize?: number;
  q?: string;
  status?: GlobalJobStatus;
  sort?: GlobalJobSort;
};

type GlobalJobsRow = {
  id: string;
  status: GlobalJobStatus;
  sourceUrl: string;
  provider: string;
  canonicalUrl?: string | null;
  title: string;
  companyName: string;
  locationText?: string | null;
  descriptionText: string;
  summaryText?: string | null;
  remoteMode: string;
  employmentType: string;
  compensation: Record<string, unknown>;
  tags: string[];
  sourceQualityScore: number;
  active: boolean;
  publishedAt?: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  overlay: {
    saved: boolean;
    dismissed: boolean;
    lastAction: string;
    savedAt?: string | null;
    dismissedAt?: string | null;
    trackerJobId?: string;
    applicationId?: string;
    appliedApplicationId?: string | null;
  };
  fit: {
    score: number;
    band: string;
    reasons: string[];
    computedAt?: string | null;
  };
  tracker: {
    jobId?: string;
    applicationId?: string;
    applicationStatus?: ApplicationStatus;
  };
};

type GlobalJobsResponse = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  jobs: GlobalJobsRow[];
};

export type GlobalJobsDiagnostics = {
  canonicalTotal: number;
  activeCanonicalTotal: number;
  queuedTaskCount: number;
  runningTaskCount: number;
  connectorInstanceCount: number;
  enabledTargetCount: number;
  activeRunCount: number;
  lastSuccessfulCrawlAt: string | null;
  starterSourceCount: number;
  managedStarterConnectorCount: number;
  sourceTypeContributions: Record<string, number>;
  missingWorkerConfig: string[];
  corpusInitialized: boolean;
};

type HydratedJobRecord = {
  canonical: CanonicalJob;
  overlay: UserJobState | null;
  fit: UserFitOverlay | null;
  sourceUrl: string;
  provider: string;
  canonicalUrl?: string | null;
  tracker: {
    jobId?: string;
    applicationId?: string;
    applicationStatus?: ApplicationStatus;
  };
};

type ApplicationRowLite = {
  id: string;
  job_id: string;
  status: ApplicationStatus;
};

type CanonicalJobsJoinedRow = CanonicalJobRow & {
  user_job_state?: UserJobStateRow[] | UserJobStateRow | null;
  user_fit_overlays?: UserFitOverlayRow[] | UserFitOverlayRow | null;
  job_provenance_links?: JobProvenanceLinkRow[] | JobProvenanceLinkRow | null;
};

type RpcGlobalJobsRow = {
  id: string;
  status: GlobalJobStatus;
  source_url: string | null;
  provider: string | null;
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
  first_seen_at: string;
  last_seen_at: string;
  overlay_saved: boolean | null;
  overlay_dismissed: boolean | null;
  overlay_last_action: string | null;
  overlay_saved_at: string | null;
  overlay_dismissed_at: string | null;
  overlay_applied_application_id: string | null;
  overlay_notes: string | null;
  fit_score: number | null;
  fit_band: string | null;
  fit_reasons: unknown;
  fit_computed_at: string | null;
  tracker_application_status: ApplicationStatus | null;
  total_count: number | null;
};

const CANONICAL_JOB_SELECT = `
  id,
  dedupe_key,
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
  expires_at,
  first_seen_at,
  last_seen_at,
  metadata_json,
  created_at,
  updated_at,
  user_job_state(
    id,
    user_id,
    canonical_job_id,
    shortlist,
    dismissed,
    saved,
    applied_application_id,
    notes,
    last_action,
    shortlisted_at,
    dismissed_at,
    saved_at,
    created_at,
    updated_at
  ),
  user_fit_overlays(
    id,
    user_id,
    canonical_job_id,
    fit_score,
    fit_band,
    reasons,
    profile_snapshot_json,
    computed_at,
    metadata_json,
    created_at,
    updated_at
  ),
  job_provenance_links(
    id,
    canonical_job_id,
    job_candidate_id,
    raw_artifact_id,
    connector_instance_id,
    provider,
    provider_job_key,
    source_url,
    canonical_url,
    observed_at,
    is_primary,
    metadata_json,
    created_at
  )
`;

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray<T>(value: T[] | T | null | undefined) {
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function stringList(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

export function parseTrackerLinkState(notes?: string | null): TrackerLinkState {
  if (!notes?.trim()) return {};

  try {
    const parsed = JSON.parse(notes) as Record<string, unknown>;
    return {
      trackerJobId: typeof parsed.trackerJobId === "string" ? parsed.trackerJobId : undefined,
      applicationId: typeof parsed.applicationId === "string" ? parsed.applicationId : undefined,
      noteText: typeof parsed.noteText === "string" ? parsed.noteText : undefined,
    };
  } catch {
    return {
      noteText: notes,
    };
  }
}

export function serializeTrackerLinkState(input: TrackerLinkState) {
  const payload: Record<string, unknown> = {};
  if (input.trackerJobId) payload.trackerJobId = input.trackerJobId;
  if (input.applicationId) payload.applicationId = input.applicationId;
  if (input.noteText?.trim()) payload.noteText = input.noteText.trim();
  return Object.keys(payload).length > 0 ? JSON.stringify(payload) : null;
}

function deriveStatus(input: {
  active: boolean;
  saved: boolean;
  dismissed: boolean;
  applicationStatus?: ApplicationStatus;
  appliedApplicationId?: string | null;
}) {
  if (input.dismissed) return "dismissed" as const;
  if (input.appliedApplicationId || (input.applicationStatus && input.applicationStatus !== "wishlist")) {
    return "applied" as const;
  }
  if (input.saved) return "saved" as const;
  return "open" as const;
}

export function filterAndSortGlobalJobRecords(records: HydratedJobRecord[], input: GlobalJobsQueryInput) {
  const filtered = records.filter((record) => {
    const status = deriveStatus({
      active: record.canonical.active,
      saved: record.overlay?.saved ?? false,
      dismissed: record.overlay?.dismissed ?? false,
      applicationStatus: record.tracker.applicationStatus,
      appliedApplicationId: record.overlay?.appliedApplicationId ?? record.tracker.applicationId ?? null,
    });

    if (input.status === "open") {
      return record.canonical.active && !(record.overlay?.dismissed ?? false) && status !== "applied";
    }

    if (input.status && status !== input.status) {
      return false;
    }

    return true;
  });

  const sorted = [...filtered];
  const sort = input.sort ?? "latest";
  sorted.sort((left, right) => {
    if (sort === "fit") {
      return (
        (right.fit?.fitScore ?? 0) - (left.fit?.fitScore ?? 0) ||
        right.canonical.lastSeenAt.localeCompare(left.canonical.lastSeenAt)
      );
    }

    if (sort === "source_quality") {
      return (
        right.canonical.sourceQualityScore - left.canonical.sourceQualityScore ||
        right.canonical.lastSeenAt.localeCompare(left.canonical.lastSeenAt)
      );
    }

    return right.canonical.lastSeenAt.localeCompare(left.canonical.lastSeenAt);
  });

  return sorted;
}

function toResponseRow(record: HydratedJobRecord): GlobalJobsRow {
  const status = deriveStatus({
    active: record.canonical.active,
    saved: record.overlay?.saved ?? false,
    dismissed: record.overlay?.dismissed ?? false,
    applicationStatus: record.tracker.applicationStatus,
    appliedApplicationId: record.overlay?.appliedApplicationId ?? record.tracker.applicationId ?? null,
  });

  return {
    id: record.canonical.id,
    status,
    sourceUrl: record.sourceUrl,
    provider: record.provider,
    canonicalUrl: record.canonicalUrl ?? null,
    title: record.canonical.title,
    companyName: record.canonical.companyName,
    locationText: record.canonical.locationText ?? null,
    descriptionText: record.canonical.descriptionText,
    summaryText: record.canonical.summaryText ?? null,
    remoteMode: record.canonical.remoteMode,
    employmentType: record.canonical.employmentType,
    compensation: record.canonical.compensation,
    tags: record.canonical.tags,
    sourceQualityScore: record.canonical.sourceQualityScore,
    active: record.canonical.active,
    publishedAt: record.canonical.publishedAt ?? null,
    firstSeenAt: record.canonical.firstSeenAt,
    lastSeenAt: record.canonical.lastSeenAt,
    overlay: {
      saved: record.overlay?.saved ?? false,
      dismissed: record.overlay?.dismissed ?? false,
      lastAction: record.overlay?.lastAction ?? "none",
      savedAt: record.overlay?.savedAt ?? null,
      dismissedAt: record.overlay?.dismissedAt ?? null,
      trackerJobId: record.tracker.jobId,
      applicationId: record.tracker.applicationId,
      appliedApplicationId: record.overlay?.appliedApplicationId ?? null,
    },
    fit: {
      score: record.fit?.fitScore ?? 0,
      band: record.fit?.fitBand ?? "unknown",
      reasons: record.fit?.reasons ?? [],
      computedAt: record.fit?.computedAt ?? null,
    },
    tracker: {
      jobId: record.tracker.jobId,
      applicationId: record.tracker.applicationId,
      applicationStatus: record.tracker.applicationStatus,
    },
  };
}

async function loadApplicationsByIds(supabase: SupabaseClient, ids: string[]) {
  if (ids.length === 0) return new Map<string, ApplicationRowLite>();

  const { data, error } = await supabase
    .from("applications")
    .select("id, job_id, status")
    .in("id", ids);

  if (error) throw new Error(`Linked applications could not be loaded: ${error.message}`);

  return new Map(((data ?? []) as ApplicationRowLite[]).map((row) => [row.id, row]));
}

async function findOrCreateTrackerRows(
  supabase: SupabaseClient,
  input: {
    userId: string;
    title: string;
    companyName: string;
    locationText?: string | null;
    descriptionText: string;
    sourceUrl: string;
    sourceQualityScore: number;
    trackerLinks: TrackerLinkState;
  },
) {
  let jobId = input.trackerLinks.trackerJobId;
  if (jobId) {
    const { data } = await supabase
      .from("jobs")
      .select("id")
      .eq("user_id", input.userId)
      .eq("id", jobId)
      .maybeSingle();

    if (!data) jobId = undefined;
  }

  if (!jobId) {
    const { data: existingJob, error: existingJobError } = await supabase
      .from("jobs")
      .select("id, source_url")
      .eq("user_id", input.userId)
      .eq("source_url", input.sourceUrl)
      .maybeSingle();

    if (existingJobError) throw new Error(`Tracker job lookup failed: ${existingJobError.message}`);
    jobId = existingJob?.id;
  }

  if (!jobId) {
    const { data: createdJob, error: createJobError } = await supabase
      .from("jobs")
      .insert({
        user_id: input.userId,
        title: input.title,
        company: input.companyName,
        location: input.locationText ?? "",
        source_url: input.sourceUrl,
        description: input.descriptionText,
        confidence: {
          overall: input.sourceQualityScore,
          title: input.sourceQualityScore,
          company: input.sourceQualityScore,
          location: input.sourceQualityScore,
          description: input.sourceQualityScore,
        },
      })
      .select("id")
      .single();

    if (createJobError) throw new Error(`Tracker job could not be created: ${createJobError.message}`);
    jobId = createdJob.id as string;
  }

  let applicationId = input.trackerLinks.applicationId;
  if (applicationId) {
    const { data } = await supabase
      .from("applications")
      .select("id")
      .eq("user_id", input.userId)
      .eq("id", applicationId)
      .maybeSingle();

    if (!data) applicationId = undefined;
  }

  if (!applicationId) {
    const { data: existingApplication, error: existingApplicationError } = await supabase
      .from("applications")
      .select("id")
      .eq("user_id", input.userId)
      .eq("job_id", jobId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingApplicationError) {
      throw new Error(`Tracker application lookup failed: ${existingApplicationError.message}`);
    }
    applicationId = existingApplication?.id;
  }

  if (!applicationId) {
    const { data: createdApplication, error: createApplicationError } = await supabase
      .from("applications")
      .insert({
        user_id: input.userId,
        job_id: jobId,
        status: "wishlist",
        notes: "Saved from global jobs corpus.",
      })
      .select("id")
      .single();

    if (createApplicationError) {
      throw new Error(`Tracker application could not be created: ${createApplicationError.message}`);
    }
    applicationId = createdApplication.id as string;
  }

  return {
    jobId,
    applicationId,
  };
}

async function fetchCanonicalJobRow(
  supabase: SupabaseClient,
  jobId: string,
) {
  const { data, error } = await supabase
    .from("canonical_jobs")
    .select(CANONICAL_JOB_SELECT)
    .eq("id", jobId)
    .single();

  if (error || !data) {
    throw new Error(`Global job could not be loaded: ${error?.message ?? "missing row"}`);
  }

  return data as CanonicalJobsJoinedRow;
}

async function hydrateCanonicalJobRow(
  supabase: SupabaseClient,
  row: CanonicalJobsJoinedRow,
) {
  const overlayRow = asArray(row.user_job_state)[0] ?? null;
  const fitRow = asArray(row.user_fit_overlays)[0] ?? null;
  const provenanceRows = asArray(row.job_provenance_links);
  const provenance =
    provenanceRows.find((item) => item.is_primary) ??
    provenanceRows[0] ?? {
      provider: "unknown",
      source_url: row.canonical_url ?? "",
      canonical_url: row.canonical_url,
    };

  const overlay = overlayRow ? mapUserJobStateRow(overlayRow) : null;
  const fit = fitRow ? mapUserFitOverlayRow(fitRow) : null;
  const trackerLinks = parseTrackerLinkState(overlay?.notes);
  const applicationId = overlay?.appliedApplicationId ?? trackerLinks.applicationId;
  const applicationsById = await loadApplicationsByIds(
    supabase,
    applicationId ? [applicationId] : [],
  );
  const application = applicationId ? applicationsById.get(applicationId) : undefined;

  return {
    canonical: mapCanonicalJobRow(row),
    overlay,
    fit,
    sourceUrl: provenance.source_url || row.canonical_url || "",
    provider: provenance.provider || "unknown",
    canonicalUrl: provenance.canonical_url || row.canonical_url,
    tracker: {
      jobId: trackerLinks.trackerJobId,
      applicationId,
      applicationStatus: application?.status,
    },
  } satisfies HydratedJobRecord;
}

function mapRpcRow(row: RpcGlobalJobsRow): GlobalJobsRow {
  const trackerLinks = parseTrackerLinkState(row.overlay_notes);
  return {
    id: row.id,
    status: row.status,
    sourceUrl: row.source_url ?? row.canonical_url ?? "",
    provider: row.provider ?? "unknown",
    canonicalUrl: row.canonical_url,
    title: row.title,
    companyName: row.company_name,
    locationText: row.location_text,
    descriptionText: row.description_text,
    summaryText: row.summary_text,
    remoteMode: row.remote_mode,
    employmentType: row.employment_type,
    compensation: asObject(row.compensation_json),
    tags: stringList(row.tags),
    sourceQualityScore: typeof row.source_quality_score === "number" ? row.source_quality_score : 0,
    active: row.active,
    publishedAt: row.published_at,
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
    overlay: {
      saved: row.overlay_saved === true,
      dismissed: row.overlay_dismissed === true,
      lastAction: row.overlay_last_action ?? "none",
      savedAt: row.overlay_saved_at,
      dismissedAt: row.overlay_dismissed_at,
      trackerJobId: trackerLinks.trackerJobId,
      applicationId: trackerLinks.applicationId,
      appliedApplicationId: row.overlay_applied_application_id,
    },
    fit: {
      score: typeof row.fit_score === "number" ? row.fit_score : 0,
      band: row.fit_band ?? "unknown",
      reasons: stringList(row.fit_reasons),
      computedAt: row.fit_computed_at,
    },
    tracker: {
      jobId: trackerLinks.trackerJobId,
      applicationId: row.overlay_applied_application_id ?? trackerLinks.applicationId,
      applicationStatus: row.tracker_application_status ?? undefined,
    },
  };
}

async function countTable(
  supabase: SupabaseClient,
  table: string,
  filter?: (query: any) => any,
) {
  let query: any = supabase.from(table).select("id", { count: "exact", head: true });
  if (filter) {
    query = filter(query);
  }
  const { count, error } = await query;
  if (error) {
    throw new Error(`${table} count failed: ${error.message}`);
  }
  return count ?? 0;
}

export async function getGlobalJobsDiagnostics(supabase: SupabaseClient): Promise<GlobalJobsDiagnostics> {
  const [
    canonicalTotal,
    activeCanonicalTotal,
    queuedTaskCount,
    runningTaskCount,
    connectorInstanceCount,
    enabledTargetCount,
    activeRunCount,
    lastSuccessfulCrawlResult,
    connectorTypeRows,
  ] = await Promise.all([
    countTable(supabase, "canonical_jobs"),
    countTable(supabase, "canonical_jobs", (query) => query.eq("active", true)),
    countTable(supabase, "crawl_tasks", (query) => query.eq("status", "queued")),
    countTable(supabase, "crawl_tasks", (query) => query.eq("status", "running")),
    countTable(supabase, "connector_instances"),
    countTable(supabase, "crawl_targets", (query) => query.eq("enabled", true)),
    countTable(supabase, "crawl_runs", (query) => query.eq("status", "running")),
    supabase
      .from("crawl_runs")
      .select("completed_at")
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("connector_instances").select("connector_type, metadata_json"),
  ]);

  if (lastSuccessfulCrawlResult.error) {
    throw new Error(`crawl_runs lookup failed: ${lastSuccessfulCrawlResult.error.message}`);
  }

  if (connectorTypeRows.error) {
    throw new Error(`connector_instances lookup failed: ${connectorTypeRows.error.message}`);
  }

  const sourceTypeContributions = ((connectorTypeRows.data ?? []) as Array<{
    connector_type: string | null;
    metadata_json?: unknown;
  }>).reduce<Record<string, number>>((acc, row) => {
    const key = typeof row.connector_type === "string" ? row.connector_type : "unknown";
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
  const managedStarterConnectorCount = ((connectorTypeRows.data ?? []) as Array<{ metadata_json?: unknown }>).filter((row) => {
    const metadata = asObject(row.metadata_json);
    return metadata.managedBy === "global_jobs_corpus";
  }).length;

  const missingWorkerConfig = [
    !process.env.NEXT_PUBLIC_SUPABASE_URL ? "NEXT_PUBLIC_SUPABASE_URL" : null,
    !process.env.SUPABASE_SERVICE_ROLE_KEY ? "SUPABASE_SERVICE_ROLE_KEY" : null,
    !process.env.CRON_SECRET ? "CRON_SECRET" : null,
  ].filter((value): value is string => Boolean(value));

  return {
    canonicalTotal,
    activeCanonicalTotal,
    queuedTaskCount,
    runningTaskCount,
    connectorInstanceCount,
    enabledTargetCount,
    activeRunCount,
    lastSuccessfulCrawlAt:
      typeof lastSuccessfulCrawlResult.data?.completed_at === "string"
        ? lastSuccessfulCrawlResult.data.completed_at
        : null,
    starterSourceCount: TECH_STARTER_SOURCES.length,
    managedStarterConnectorCount,
    sourceTypeContributions,
    missingWorkerConfig,
    corpusInitialized:
      canonicalTotal > 0 ||
      connectorInstanceCount > 0 ||
      enabledTargetCount > 0 ||
      queuedTaskCount > 0 ||
      runningTaskCount > 0 ||
      activeRunCount > 0,
  };
}

export async function listGlobalJobs(
  supabase: SupabaseClient,
  input: GlobalJobsQueryInput,
): Promise<GlobalJobsResponse> {
  if (!input.userId.trim()) throw new Error("userId is required");

  const page = Math.max(1, input.page ?? 1);
  const pageSize = clamp(input.pageSize ?? 100, 1, 100);
  const { data, error } = await supabase.rpc("jobs_get_global_page", {
    p_user_id: input.userId,
    p_page: page,
    p_page_size: pageSize,
    p_status: input.status ?? "open",
    p_sort: input.sort ?? "latest",
    p_query: input.q?.trim() || null,
  });

  if (error) throw new Error(`Global jobs could not be loaded: ${error.message}`);

  const rows = (data ?? []) as RpcGlobalJobsRow[];
  const total = typeof rows[0]?.total_count === "number" ? rows[0].total_count : 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);

  return {
    page,
    pageSize,
    total,
    totalPages,
    jobs: rows.map(mapRpcRow),
  };
}

export async function saveGlobalJob(supabase: SupabaseClient, userId: string, jobId: string) {
  const row = await fetchCanonicalJobRow(supabase, jobId);
  const canonical = mapCanonicalJobRow(row);
  const overlayRow = asArray(row.user_job_state)[0] ?? null;
  const overlay = overlayRow ? mapUserJobStateRow(overlayRow) : null;
  const provenance = asArray(row.job_provenance_links).find((item) => item.is_primary) ?? asArray(row.job_provenance_links)[0];
  const trackerLinks = parseTrackerLinkState(overlay?.notes);
  const sourceUrl = provenance?.source_url || canonical.canonicalUrl || "";
  const provider = provenance?.provider || "unknown";

  const linked = await findOrCreateTrackerRows(supabase, {
    userId,
    title: canonical.title,
    companyName: canonical.companyName,
    locationText: canonical.locationText,
    descriptionText: canonical.descriptionText,
    sourceUrl,
    sourceQualityScore: canonical.sourceQualityScore,
    trackerLinks,
  });

  const { error: upsertError } = await supabase.from("user_job_state").upsert(
    {
      user_id: userId,
      canonical_job_id: canonical.id,
      saved: true,
      dismissed: false,
      last_action: "save",
      saved_at: new Date().toISOString(),
      notes: serializeTrackerLinkState({
        ...trackerLinks,
        trackerJobId: linked.jobId,
        applicationId: linked.applicationId,
      }),
    },
    { onConflict: "user_id,canonical_job_id" },
  );

  if (upsertError) throw new Error(`Global job state could not be updated: ${upsertError.message}`);

  const hydrated = await hydrateCanonicalJobRow(supabase, await fetchCanonicalJobRow(supabase, canonical.id));

  return {
    saved: true,
    job: toResponseRow(hydrated),
    tracker: {
      jobId: linked.jobId,
      applicationId: linked.applicationId,
      provider,
    },
  };
}

export async function dismissGlobalJob(supabase: SupabaseClient, userId: string, jobId: string) {
  const { data: existingState, error: stateError } = await supabase
    .from("user_job_state")
    .select("id, notes")
    .eq("user_id", userId)
    .eq("canonical_job_id", jobId)
    .maybeSingle();

  if (stateError) throw new Error(`Existing global job state could not be loaded: ${stateError.message}`);

  const trackerLinks = parseTrackerLinkState(existingState?.notes ?? null);
  const { error: upsertError } = await supabase.from("user_job_state").upsert(
    {
      user_id: userId,
      canonical_job_id: jobId,
      saved: false,
      dismissed: true,
      last_action: "dismiss",
      dismissed_at: new Date().toISOString(),
      notes: serializeTrackerLinkState(trackerLinks),
    },
    { onConflict: "user_id,canonical_job_id" },
  );

  if (upsertError) throw new Error(`Global job dismissal could not be recorded: ${upsertError.message}`);

  const hydrated = await hydrateCanonicalJobRow(supabase, await fetchCanonicalJobRow(supabase, jobId));
  return {
    job: toResponseRow(hydrated),
  };
}
