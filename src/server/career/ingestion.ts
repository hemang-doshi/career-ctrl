import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeExternalJobUrl } from "../../lib/external-url";
import { updateSourceMetrics } from "./services";
import { SupabaseCareerRepository, throwSupabaseError } from "./supabase-repository";

type SourceDefinition = {
  key: string;
  name: string;
  sourceType: "aggregator" | "ats" | "company_feed";
  connectorKind: "adzuna" | "greenhouse" | "lever" | "json_feed";
  authMode: "api_key" | "public";
  targetKey: string;
  targetUrl?: string | null;
  refreshIntervalMinutes: number;
  config: Record<string, unknown>;
};

type NormalizedJob = {
  canonicalKey: string;
  title: string;
  company: string;
  location?: string | null;
  workplaceType?: string | null;
  compensationText?: string | null;
  description?: string | null;
  applyUrl?: string | null;
  sourceUrl?: string | null;
  postedAt?: string | null;
  fetchedAt: string;
  tags?: string[];
};

type WorkerTask = {
  id: string;
  crawl_run_id: string;
  connector_instance_id: string;
  crawl_target_id: string | null;
  input_json: Record<string, unknown>;
  attempt_count: number;
};

export const CANONICAL_KEY_LOOKUP_CHUNK_SIZE = 100;

export function configuredSourceDefinitions(): SourceDefinition[] {
  const sources: SourceDefinition[] = [];

  if (process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY) {
    sources.push({
      key: "adzuna-us-software",
      name: "Adzuna API",
      sourceType: "aggregator",
      connectorKind: "adzuna",
      authMode: "api_key",
      targetKey: "adzuna:us:software-engineer",
      refreshIntervalMinutes: 240,
      config: {
        appIdEnv: "ADZUNA_APP_ID",
        appKeyEnv: "ADZUNA_APP_KEY",
        country: process.env.ADZUNA_COUNTRY || "us",
        query: process.env.ADZUNA_QUERY || "software engineer",
      },
    });
  }

  for (const token of splitEnv("GREENHOUSE_BOARD_TOKENS")) {
    sources.push({
      key: `greenhouse-${token}`,
      name: `Greenhouse ${token}`,
      sourceType: "ats",
      connectorKind: "greenhouse",
      authMode: "public",
      targetKey: `greenhouse:${token}`,
      targetUrl: `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`,
      refreshIntervalMinutes: 180,
      config: { boardToken: token },
    });
  }

  for (const company of splitEnv("LEVER_COMPANIES")) {
    sources.push({
      key: `lever-${company}`,
      name: `Lever ${company}`,
      sourceType: "ats",
      connectorKind: "lever",
      authMode: "public",
      targetKey: `lever:${company}`,
      targetUrl: `https://api.lever.co/v0/postings/${encodeURIComponent(company)}?mode=json`,
      refreshIntervalMinutes: 180,
      config: { company },
    });
  }

  splitEnv("JOB_FEED_URLS").forEach((url, index) => {
    sources.push({
      key: `company-feed-${index + 1}`,
      name: `Company feed ${index + 1}`,
      sourceType: "company_feed",
      connectorKind: "json_feed",
      authMode: "public",
      targetKey: `json:${url}`,
      targetUrl: url,
      refreshIntervalMinutes: 360,
      config: { url },
    });
  });

  return sources;
}

export async function provisionIngestion(supabase: SupabaseClient) {
  const sources = configuredSourceDefinitions();
  let createdOrUpdatedConnectors = 0;
  let createdOrUpdatedTargets = 0;

  for (const source of sources) {
    const { data: connector, error: connectorError } = await supabase
      .from("connector_instances")
      .upsert(
        {
          connector_key: source.key,
          name: source.name,
          source_type: source.sourceType,
          connector_kind: source.connectorKind,
          auth_mode: source.authMode,
          config_json: source.config,
          status: "active",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "connector_key" },
      )
      .select("id")
      .single();

    if (connectorError || !connector) {
      throwSupabaseError(`Connector ${source.key} could not be provisioned`, connectorError);
    }
    createdOrUpdatedConnectors += 1;

    const { error: targetError } = await supabase.from("crawl_targets").upsert(
      {
        connector_instance_id: connector.id,
        target_key: source.targetKey,
        target_type: source.connectorKind,
        target_url: source.targetUrl ?? null,
        enabled: true,
        refresh_interval_minutes: source.refreshIntervalMinutes,
        input_json: {
          ...source.config,
          connectorKind: source.connectorKind,
          sourceType: source.sourceType,
          sourceKey: source.key,
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: "connector_instance_id,target_key" },
    );

    if (targetError) throwSupabaseError(`Target ${source.targetKey} could not be provisioned`, targetError);
    createdOrUpdatedTargets += 1;
  }

  return {
    configuredSources: sources.length,
    createdOrUpdatedConnectors,
    createdOrUpdatedTargets,
  };
}

export async function scheduleIngestion(supabase: SupabaseClient, options: { limit?: number } = {}) {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  const now = new Date();
  const { data: targets, error } = await supabase
    .from("crawl_targets")
    .select(
      `
        id,
        connector_instance_id,
        target_key,
        target_type,
        target_url,
        refresh_interval_minutes,
        last_enqueued_at,
        input_json,
        connector_instances:connector_instance_id (
          id,
          connector_key,
          source_type,
          connector_kind,
          status
        )
      `,
    )
    .eq("enabled", true)
    .limit(limit);

  if (error) throwSupabaseError("Crawl targets could not be listed", error);

  let enqueuedRuns = 0;
  let enqueuedTasks = 0;
  let skippedFresh = 0;
  let skippedActive = 0;

  for (const target of (targets ?? []) as Array<Record<string, unknown>>) {
    const lastEnqueuedAt = stringOrNull(target.last_enqueued_at);
    const interval = numberValue(target.refresh_interval_minutes) || 60;
    if (lastEnqueuedAt && now.getTime() - new Date(lastEnqueuedAt).getTime() < interval * 60_000) {
      skippedFresh += 1;
      continue;
    }

    const { count: activeCount, error: activeError } = await supabase
      .from("crawl_runs")
      .select("id", { count: "exact", head: true })
      .eq("crawl_target_id", target.id)
      .in("status", ["queued", "running"]);
    if (activeError) throwSupabaseError("Active crawl runs could not be checked", activeError);
    if ((activeCount ?? 0) > 0) {
      skippedActive += 1;
      continue;
    }

    const connector = firstObject(target.connector_instances);
    const { data: run, error: runError } = await supabase
      .from("crawl_runs")
      .insert({
        connector_instance_id: target.connector_instance_id,
        crawl_target_id: target.id,
        trigger_mode: "scheduled",
        status: "queued",
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      })
      .select("id")
      .single();
    if (runError || !run) throwSupabaseError("Crawl run could not be created", runError);
    enqueuedRuns += 1;

    const { error: taskError } = await supabase.from("crawl_tasks").insert({
      crawl_run_id: run.id,
      connector_instance_id: target.connector_instance_id,
      crawl_target_id: target.id,
      task_kind: "fetch_target",
      status: "queued",
      priority: 100,
      input_json: {
        ...objectValue(target.input_json),
        targetUrl: target.target_url,
        targetKey: target.target_key,
        connectorKey: connector.connector_key,
        connectorKind: connector.connector_kind,
        sourceType: connector.source_type,
      },
      available_at: now.toISOString(),
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    });
    if (taskError) throwSupabaseError("Crawl task could not be created", taskError);
    enqueuedTasks += 1;

    const { error: targetError } = await supabase
      .from("crawl_targets")
      .update({ last_enqueued_at: now.toISOString(), updated_at: now.toISOString() })
      .eq("id", target.id);
    if (targetError) throwSupabaseError("Crawl target enqueue timestamp could not be updated", targetError);
  }

  return {
    scannedTargets: (targets ?? []).length,
    enqueuedRuns,
    enqueuedTasks,
    skipped: {
      freshness: skippedFresh,
      alreadyQueued: skippedActive,
    },
  };
}

export async function drainIngestionTasks(supabase: SupabaseClient, options: { limit?: number } = {}) {
  const limit = Math.min(Math.max(options.limit ?? 10, 1), 50);
  const { data, error } = await supabase
    .from("crawl_tasks")
    .select("id, crawl_run_id, connector_instance_id, crawl_target_id, input_json, attempt_count")
    .in("status", ["queued", "retryable"])
    .lte("available_at", new Date().toISOString())
    .order("priority", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) throwSupabaseError("Crawl tasks could not be claimed", error);

  const tasks = (data ?? []) as WorkerTask[];
  const results = [];
  for (const task of tasks) {
    results.push(await processTask(supabase, task));
  }

  return {
    claimed: tasks.length,
    results,
  };
}

async function processTask(supabase: SupabaseClient, task: WorkerTask) {
  const now = new Date().toISOString();
  const { error: runningError } = await supabase
    .from("crawl_tasks")
    .update({
      status: "running",
      locked_at: now,
      attempt_count: (task.attempt_count ?? 0) + 1,
      updated_at: now,
    })
    .eq("id", task.id)
    .in("status", ["queued", "retryable"]);
  if (runningError) throwSupabaseError("Crawl task could not be locked", runningError);

  try {
    const jobs = await fetchJobsForTask(task.input_json);
    const metrics = await upsertFetchedJobs(supabase, task, jobs);
    await updateSourceMetrics(new SupabaseCareerRepository(supabase), {
      sourceId: task.connector_instance_id,
      ...metrics,
      lastSuccessAt: now,
    });

    await Promise.all([
      supabase
        .from("crawl_tasks")
        .update({ status: "completed", output_json: metrics, updated_at: now })
        .eq("id", task.id),
      supabase
        .from("crawl_runs")
        .update({ status: "completed", stats_json: metrics, completed_at: now, updated_at: now })
        .eq("id", task.crawl_run_id),
      task.crawl_target_id
        ? supabase
            .from("crawl_targets")
            .update({ last_success_at: now, updated_at: now })
            .eq("id", task.crawl_target_id)
        : Promise.resolve({ error: null }),
    ]);

    return { taskId: task.id, status: "completed", ...metrics };
  } catch (error) {
    const failureMessage = error instanceof Error ? error.message : "Worker task failed.";
    await updateSourceMetrics(new SupabaseCareerRepository(supabase), {
      sourceId: task.connector_instance_id,
      fetchedCount: 0,
      acceptedCount: 0,
      duplicateCount: 0,
      staleCount: 0,
      failureCount: 1,
      lastSuccessAt: null,
    });
    await Promise.all([
      supabase
        .from("crawl_tasks")
        .update({
          status: task.attempt_count >= 2 ? "failed" : "retryable",
          error: failureMessage,
          available_at: new Date(Date.now() + 5 * 60_000).toISOString(),
          updated_at: now,
        })
        .eq("id", task.id),
      supabase
        .from("crawl_runs")
        .update({ status: "failed", error: failureMessage, updated_at: now })
        .eq("id", task.crawl_run_id),
    ]);
    return { taskId: task.id, status: "failed", error: failureMessage };
  }
}

async function upsertFetchedJobs(supabase: SupabaseClient, task: WorkerTask, jobs: NormalizedJob[]) {
  const now = new Date().toISOString();
  const canonicalKeys = jobs.map((job) => job.canonicalKey);
  const existingKeys = await findExistingCanonicalKeys(supabase, canonicalKeys);
  let acceptedCount = 0;
  let duplicateCount = 0;
  let staleCount = 0;

  for (const job of jobs) {
    const applyUrl = normalizeExternalJobUrl(job.applyUrl);
    const sourceUrl = normalizeExternalJobUrl(job.sourceUrl);
    const primaryUrl = applyUrl ?? sourceUrl;
    const stale = job.postedAt
      ? Date.now() - new Date(job.postedAt).getTime() > 30 * 24 * 60 * 60 * 1000
      : false;
    if (stale) staleCount += 1;
    if (existingKeys.has(job.canonicalKey)) duplicateCount += 1;
    else acceptedCount += 1;

    const { data: saved, error } = await supabase
      .from("global_jobs")
      .upsert(
        {
          canonical_key: job.canonicalKey,
          title: job.title,
          company: job.company,
          location: job.location ?? null,
          workplace_type: job.workplaceType ?? null,
          compensation_text: job.compensationText ?? null,
          description: job.description ?? "",
          description_preview: (job.description ?? "").slice(0, 240),
          tags: job.tags ?? [],
          apply_url: primaryUrl,
          source_url: sourceUrl ?? applyUrl,
          source_id: task.connector_instance_id,
          source_quality: 0.7,
          provenance_complete: Boolean(primaryUrl),
          active: !stale,
          posted_at: job.postedAt ?? null,
          fetched_at: job.fetchedAt,
          last_seen_at: now,
          updated_at: now,
        },
        { onConflict: "canonical_key" },
      )
      .select("id")
      .single();

    if (error || !saved) throwSupabaseError("Global job could not be upserted", error);

    const { error: provenanceError } = await supabase.from("job_provenance").insert({
      global_job_id: saved.id,
      connector_instance_id: task.connector_instance_id,
      source_name: String(task.input_json.connectorKey ?? task.input_json.sourceKey ?? "source"),
      connector_type: String(task.input_json.sourceType ?? "unknown"),
      source_url: sourceUrl ?? applyUrl ?? "",
      fetched_at: job.fetchedAt,
      source_quality: 0.7,
    });
    if (provenanceError) throwSupabaseError("Job provenance could not be recorded", provenanceError);
  }

  return {
    fetchedCount: jobs.length,
    acceptedCount,
    duplicateCount,
    staleCount,
    failureCount: 0,
  };
}

export async function findExistingCanonicalKeys(supabase: SupabaseClient, canonicalKeys: string[]) {
  const existingKeys = new Set<string>();

  for (let index = 0; index < canonicalKeys.length; index += CANONICAL_KEY_LOOKUP_CHUNK_SIZE) {
    const chunk = canonicalKeys.slice(index, index + CANONICAL_KEY_LOOKUP_CHUNK_SIZE);
    const { data, error } = await supabase
      .from("global_jobs")
      .select("canonical_key")
      .in("canonical_key", chunk);

    if (error) throwSupabaseError("Existing jobs could not be checked", error);
    for (const row of data ?? []) existingKeys.add(String(row.canonical_key));
  }

  return existingKeys;
}

async function fetchJobsForTask(input: Record<string, unknown>): Promise<NormalizedJob[]> {
  const kind = stringOrNull(input.connectorKind);
  if (kind === "adzuna") return fetchAdzuna(input);
  if (kind === "greenhouse") return fetchGreenhouse(input);
  if (kind === "lever") return fetchLever(input);
  if (kind === "json_feed") return fetchJsonFeed(input);
  throw new Error(`Unsupported connector kind: ${kind ?? "unknown"}`);
}

async function fetchAdzuna(input: Record<string, unknown>) {
  const appId = process.env.ADZUNA_APP_ID;
  const appKey = process.env.ADZUNA_APP_KEY;
  if (!appId || !appKey) throw new Error("Adzuna source requires ADZUNA_APP_ID and ADZUNA_APP_KEY.");
  const country = stringOrNull(input.country) ?? "us";
  const query = encodeURIComponent(stringOrNull(input.query) ?? "software engineer");
  const url = `https://api.adzuna.com/v1/api/jobs/${country}/search/1?app_id=${encodeURIComponent(appId)}&app_key=${encodeURIComponent(appKey)}&results_per_page=50&what=${query}`;
  const payload = await fetchJson(url);
  const results = Array.isArray(payload.results) ? payload.results : [];
  return results.map((item) => normalizeGenericJob(item, "adzuna"));
}

async function fetchGreenhouse(input: Record<string, unknown>) {
  const url = normalizeExternalJobUrl(stringOrNull(input.targetUrl));
  if (!url) throw new Error("Greenhouse source requires a targetUrl.");
  const payload = await fetchJson(url);
  const jobs = Array.isArray(payload.jobs) ? payload.jobs : [];
  return jobs.map((item) => normalizeGenericJob(item, "greenhouse"));
}

async function fetchLever(input: Record<string, unknown>) {
  const url = normalizeExternalJobUrl(stringOrNull(input.targetUrl));
  if (!url) throw new Error("Lever source requires a targetUrl.");
  const payload = await fetchJson(url);
  const jobs = Array.isArray(payload) ? payload : [];
  return jobs.map((item) => normalizeGenericJob(item, "lever"));
}

async function fetchJsonFeed(input: Record<string, unknown>) {
  const url = normalizeExternalJobUrl(stringOrNull(input.targetUrl));
  if (!url) throw new Error("Company feed source requires a targetUrl.");
  const payload = await fetchJson(url);
  const jobs = Array.isArray(payload)
    ? payload
    : Array.isArray(payload.jobs)
      ? payload.jobs
      : Array.isArray(payload.items)
        ? payload.items
        : [];
  return jobs.map((item) => normalizeGenericJob(item, "feed"));
}

async function fetchJson(url: string): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Fetch failed with HTTP ${response.status}.`);
    return (await response.json()) as Record<string, unknown>;
  } finally {
    clearTimeout(timeout);
  }
}

export function normalizeGenericJob(value: unknown, provider: string): NormalizedJob {
  const item = objectValue(value);
  const id =
    identifierOrNull(item.id) ??
    stringOrNull(item.absolute_url) ??
    stringOrNull(item.hostedUrl) ??
    stringOrNull(item.apply_url) ??
    stringOrNull(item.redirect_url) ??
    stringOrNull(item.url) ??
    crypto.randomUUID();
  const title = stringOrNull(item.title) ?? stringOrNull(item.text) ?? "Untitled role";
  const companyObject = objectValue(item.company);
  const company =
    stringOrNull(companyObject.display_name) ??
    stringOrNull(item.company) ??
    stringOrNull(item.company_name) ??
    "Unknown company";
  const locationObject = objectValue(item.location);
  const location =
    stringOrNull(locationObject.display_name) ??
    stringOrNull(locationObject.name) ??
    stringOrNull(item.location) ??
    null;
  const applyUrl = normalizeExternalJobUrl(
    stringOrNull(item.absolute_url) ??
    stringOrNull(item.hostedUrl) ??
    stringOrNull(item.apply_url) ??
    stringOrNull(item.redirect_url) ??
      stringOrNull(item.url),
  );

  return {
    canonicalKey: `${provider}:${id}`,
    title,
    company,
    location,
    workplaceType: inferWorkplaceType(location, item),
    compensationText: stringOrNull(item.salary_is_predicted)
      ? null
      : compensationText(item),
    description: stringOrNull(item.description) ?? stringOrNull(item.content) ?? "",
    applyUrl,
    sourceUrl: applyUrl,
    postedAt: stringOrNull(item.created_at) ?? stringOrNull(item.created) ?? stringOrNull(item.listed_at),
    fetchedAt: new Date().toISOString(),
    tags: Array.isArray(item.categories)
      ? item.categories.map((category) => String(category)).slice(0, 8)
      : [],
  };
}

function splitEnv(key: string) {
  return (process.env[key] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function firstObject(value: unknown): Record<string, unknown> {
  return Array.isArray(value) ? objectValue(value[0]) : objectValue(value);
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function identifierOrNull(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return stringOrNull(value);
}

function numberValue(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function compensationText(item: Record<string, unknown>) {
  const min = numberValue(item.salary_min);
  const max = numberValue(item.salary_max);
  if (min && max) return `$${Math.round(min).toLocaleString()}-$${Math.round(max).toLocaleString()}`;
  return null;
}

function inferWorkplaceType(location: string | null, item: Record<string, unknown>) {
  const text = `${location ?? ""} ${String(item.workplace_type ?? "")} ${String(item.remote ?? "")}`.toLowerCase();
  if (text.includes("remote")) return "remote";
  if (text.includes("hybrid")) return "hybrid";
  return null;
}
