import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildCanonicalJobUpsert, buildJobProvenanceRecord } from "./canonicalize.ts";
import type { ConnectorType } from "./types.ts";
import { getConnectorAdapter } from "./registry.ts";
import { parseArtifactToCandidate } from "./parser.ts";
import {
  mapCrawlTaskRow,
  mapJobCandidateRow,
  type CrawlTask,
  type CrawlTaskKind,
  type CrawlTaskRow,
  type JobCandidate,
  type JobCandidateRow,
} from "./types.ts";

type FetchArtifact = {
  artifactKind: string;
  sourceIdentifier?: string | null;
  sourceUrl?: string | null;
  rawText?: string | null;
  contentType?: string | null;
  metadata?: Record<string, unknown>;
};

type RawArtifactRecord = {
  id: string;
  connectorInstanceId: string;
  crawlRunId?: string | null;
  crawlTaskId?: string | null;
  artifactKind: string;
  sourceIdentifier?: string | null;
  sourceUrl?: string | null;
  contentType?: string | null;
  storagePath?: string | null;
  rawText?: string | null;
  contentHash?: string | null;
  fetchedAt: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

type RawArtifactRow = {
  id: string;
  connector_instance_id: string;
  crawl_run_id: string | null;
  crawl_task_id: string | null;
  artifact_kind: string;
  source_identifier: string | null;
  source_url: string | null;
  content_type: string | null;
  storage_path: string | null;
  raw_text: string | null;
  content_hash: string | null;
  fetched_at: string;
  metadata_json: unknown;
  created_at: string;
};

export interface WorkerRepository {
  getTask(taskId: string): Promise<CrawlTask>;
  claimTasks(limit: number, context: { now: string }): Promise<CrawlTask[]>;
  markTaskRunning(taskId: string, context: { now: string }): Promise<void>;
  completeTask(taskId: string, output: Record<string, unknown>): Promise<void>;
  retryTask(
    taskId: string,
    message: string,
    output: Record<string, unknown>,
    context: { now: string; availableAt: string },
  ): Promise<void>;
  failTask(taskId: string, message: string, output: Record<string, unknown>): Promise<void>;
  createTask(input: {
    crawlRunId: string;
    connectorInstanceId: string;
    crawlTargetId?: string | null;
    taskKind: CrawlTaskKind;
    priority: number;
    rawArtifactId?: string | null;
    jobCandidateId?: string | null;
    canonicalJobId?: string | null;
    input: Record<string, unknown>;
  }): Promise<{ id: string }>;
  fetchArtifacts(task: CrawlTask): Promise<FetchArtifact[]>;
  insertRawArtifact(input: {
    connectorInstanceId: string;
    crawlRunId?: string | null;
    crawlTaskId?: string | null;
    artifactKind: string;
    sourceIdentifier?: string | null;
    sourceUrl?: string | null;
    contentType?: string | null;
    rawText?: string | null;
    contentHash?: string | null;
    fetchedAt: string;
    metadata: Record<string, unknown>;
  }): Promise<RawArtifactRecord>;
  getRawArtifact(rawArtifactId: string): Promise<RawArtifactRecord>;
  upsertJobCandidate(input: Record<string, unknown>): Promise<JobCandidate>;
  getJobCandidate(jobCandidateId: string): Promise<JobCandidate>;
  upsertCanonicalJob(input: Record<string, unknown>): Promise<{ id: string }>;
  upsertProvenanceLink(input: Record<string, unknown>): Promise<{ id: string }>;
  refreshRunState(crawlRunId: string, context: { now: string }): Promise<void>;
  deactivateStaleJobs(context: { now: string }): Promise<number>;
}

function objectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function hashText(text?: string | null) {
  return text ? createHash("sha256").update(text).digest("hex") : null;
}

function jsonString(value: unknown) {
  return typeof value === "string" ? value : JSON.stringify(value);
}

function retryDelayMs(attemptCount: number) {
  return Math.min(30_000, 1_000 * 2 ** Math.max(0, attemptCount - 1));
}

function nextAvailableAt(now: string, attemptCount: number) {
  return new Date(new Date(now).getTime() + retryDelayMs(attemptCount)).toISOString();
}

function extractArtifactItems(payload: unknown) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return null;

  const record = payload as Record<string, unknown>;
  const listKeys = ["jobs", "postings", "results", "items", "data"];
  for (const key of listKeys) {
    if (Array.isArray(record[key])) return record[key] as unknown[];
  }

  return null;
}

function lookupByPath(payload: unknown, path: string) {
  const parts = path.split(".").map((part) => part.trim()).filter(Boolean);
  let current: unknown = payload;
  for (const part of parts) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return null;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

async function processFetchTask(repository: WorkerRepository, task: CrawlTask, now: string) {
  const artifacts = await repository.fetchArtifacts(task);

  for (const artifact of artifacts) {
    const rawText = artifact.rawText ? jsonString(artifact.rawText) : "";
    const inserted = await repository.insertRawArtifact({
      connectorInstanceId: task.connectorInstanceId,
      crawlRunId: task.crawlRunId,
      crawlTaskId: task.id,
      artifactKind: artifact.artifactKind,
      sourceIdentifier: artifact.sourceIdentifier ?? null,
      sourceUrl: artifact.sourceUrl ?? null,
      contentType: artifact.contentType ?? "application/json",
      rawText,
      contentHash: hashText(rawText),
      fetchedAt: now,
      metadata: artifact.metadata ?? {},
    });

    await repository.createTask({
      crawlRunId: task.crawlRunId,
      connectorInstanceId: task.connectorInstanceId,
      crawlTargetId: task.crawlTargetId,
      taskKind: "parse",
      priority: task.priority,
      rawArtifactId: inserted.id,
      input: {
        provider: String(artifact.metadata?.provider ?? task.input.targetType ?? task.input.connectorType ?? "generic"),
      },
    });
  }

  await repository.completeTask(task.id, {
    artifactCount: artifacts.length,
    completedAt: now,
  });
  await repository.refreshRunState(task.crawlRunId, { now });

  return {
    taskId: task.id,
    taskKind: task.taskKind,
    status: "completed" as const,
    artifactCount: artifacts.length,
  };
}

async function processParseTask(repository: WorkerRepository, task: CrawlTask, now: string) {
  if (!task.rawArtifactId) {
    throw new Error("Parse tasks require rawArtifactId.");
  }

  const rawArtifact = await repository.getRawArtifact(task.rawArtifactId);
  const provider =
    typeof task.input.provider === "string"
      ? task.input.provider
      : typeof rawArtifact.metadata.provider === "string"
        ? rawArtifact.metadata.provider
        : "generic";
  const candidate = parseArtifactToCandidate({
    rawArtifactId: rawArtifact.id,
    connectorInstanceId: rawArtifact.connectorInstanceId,
    provider,
    parserVersion: "jobs-platform-v1",
    rawText: rawArtifact.rawText ?? "",
    metadata: rawArtifact.metadata,
  });

  const saved = await repository.upsertJobCandidate({
    raw_artifact_id: candidate.rawArtifactId,
    connector_instance_id: candidate.connectorInstanceId,
    crawl_task_id: task.id,
    provider: candidate.provider,
    provider_job_key: candidate.providerJobKey ?? null,
    source_url: candidate.sourceUrl,
    canonical_url: candidate.canonicalUrl ?? null,
    title: candidate.title,
    company_name: candidate.companyName,
    location_text: candidate.locationText ?? null,
    description_text: candidate.descriptionText,
    remote_mode: candidate.remoteMode,
    employment_type: candidate.employmentType,
    compensation_json: candidate.compensation,
    fingerprint: candidate.fingerprint,
    parse_status: candidate.parseStatus,
    parser_version: candidate.parserVersion,
    posted_at: candidate.postedAt ?? null,
    metadata_json: candidate.metadata,
    updated_at: now,
  });

  await repository.createTask({
    crawlRunId: task.crawlRunId,
    connectorInstanceId: task.connectorInstanceId,
    crawlTargetId: task.crawlTargetId,
    taskKind: "canonicalize",
    priority: task.priority,
    rawArtifactId: rawArtifact.id,
    jobCandidateId: saved.id,
    input: {},
  });

  await repository.completeTask(task.id, {
    jobCandidateId: saved.id,
    parseStatus: saved.parseStatus,
    completedAt: now,
  });
  await repository.refreshRunState(task.crawlRunId, { now });

  return {
    taskId: task.id,
    taskKind: task.taskKind,
    status: "completed" as const,
    jobCandidateId: saved.id,
  };
}

async function processCanonicalizeTask(repository: WorkerRepository, task: CrawlTask, now: string) {
  if (!task.jobCandidateId) {
    throw new Error("Canonicalize tasks require jobCandidateId.");
  }

  const candidate = await repository.getJobCandidate(task.jobCandidateId);
  const canonical = await repository.upsertCanonicalJob(buildCanonicalJobUpsert(candidate, { now }));
  await repository.upsertProvenanceLink(buildJobProvenanceRecord(candidate, canonical.id, { now }));

  await repository.completeTask(task.id, {
    canonicalJobId: canonical.id,
    completedAt: now,
  });
  await repository.refreshRunState(task.crawlRunId, { now });

  return {
    taskId: task.id,
    taskKind: task.taskKind,
    status: "completed" as const,
    canonicalJobId: canonical.id,
  };
}

async function executeTask(
  repository: WorkerRepository,
  task: CrawlTask,
  options?: { now?: string; alreadyRunning?: boolean },
) {
  const now = options?.now ?? new Date().toISOString();
  if (!options?.alreadyRunning) {
    await repository.markTaskRunning(task.id, { now });
  }

  try {
    if (task.taskKind === "fetch") {
      return await processFetchTask(repository, task, now);
    }

    if (task.taskKind === "parse") {
      return await processParseTask(repository, task, now);
    }

    return await processCanonicalizeTask(repository, task, now);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Task processing failed.";
    if (task.attemptCount < 3) {
      await repository.retryTask(
        task.id,
        message,
        {
          stage: task.taskKind,
          failedAt: now,
        },
        {
          now,
          availableAt: nextAvailableAt(now, task.attemptCount + 1),
        },
      );
    } else {
      await repository.failTask(task.id, message, {
        stage: task.taskKind,
        failedAt: now,
      });
    }
    await repository.refreshRunState(task.crawlRunId, { now });

    return {
      taskId: task.id,
      taskKind: task.taskKind,
      status: task.attemptCount < 3 ? ("retryable" as const) : ("failed" as const),
      error: message,
    };
  }
}

export async function processCrawlTaskWithRepository(
  repository: WorkerRepository,
  taskId: string,
  options?: { now?: string },
) {
  const task = await repository.getTask(taskId);
  return executeTask(repository, task, options);
}

async function fetchJson(url: string) {
  const response = await fetch(url, {
    headers: {
      accept: "application/json, text/plain;q=0.9, text/html;q=0.8",
      "user-agent": "CareerCtrlJobsWorker/1.0",
    },
  });

  if (!response.ok) {
    throw new Error(`Remote fetch failed with HTTP ${response.status}.`);
  }

  return response;
}

async function defaultFetchArtifacts(task: CrawlTask): Promise<FetchArtifact[]> {
  const adapter = getConnectorAdapter(String(task.input.connectorType) as ConnectorType);
  if (!adapter || !adapter.supportsActiveExecution) {
    throw new Error(`No active worker adapter exists for connector ${String(task.input.connectorType)}.`);
  }

  const targetType = String(task.input.targetType ?? "");
  if (targetType === "greenhouse_board") {
    const boardToken = String(task.input.targetKey ?? "").replace(/^greenhouse:/, "");
    const response = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${boardToken}/jobs?content=true`);
    const payload = (await response.json()) as { jobs?: Array<Record<string, unknown>> };
    return (payload.jobs ?? []).map((job) => ({
      artifactKind: "posting",
      sourceIdentifier: `gh:${String(job.id ?? "")}`,
      sourceUrl: typeof job.absolute_url === "string" ? job.absolute_url : null,
      rawText: JSON.stringify(job),
      contentType: "application/json",
      metadata: {
        provider: "greenhouse",
        companyName: boardToken,
        sourceIdentifier: `gh:${String(job.id ?? "")}`,
      },
    }));
  }

  if (targetType === "lever_board") {
    const companySlug = String(task.input.targetKey ?? "").replace(/^lever:/, "");
    const response = await fetchJson(`https://api.lever.co/v0/postings/${companySlug}?mode=json`);
    const payload = (await response.json()) as Array<Record<string, unknown>>;
    return payload.map((job) => ({
      artifactKind: "posting",
      sourceIdentifier: `lever:${String(job.id ?? "")}`,
      sourceUrl: typeof job.hostedUrl === "string" ? job.hostedUrl : null,
      rawText: JSON.stringify(job),
      contentType: "application/json",
      metadata: {
        provider: "lever",
        companyName: companySlug,
        sourceIdentifier: `lever:${String(job.id ?? "")}`,
      },
    }));
  }

  const targetUrl = typeof task.input.targetUrl === "string" ? task.input.targetUrl : "";
  if (!targetUrl) {
    throw new Error("Task input did not include a targetUrl.");
  }

  const response = await fetchJson(targetUrl);
  const contentType = response.headers.get("content-type") ?? "text/html";
  const rawText = await response.text();
  if (contentType.includes("json")) {
    try {
      const payload = JSON.parse(rawText) as unknown;
      const itemPath = typeof task.input.itemPath === "string" ? task.input.itemPath : "";
      const byPath = itemPath ? lookupByPath(payload, itemPath) : null;
      const items = Array.isArray(byPath) ? byPath : extractArtifactItems(payload);
      if (items && items.length > 0) {
        return items.map((item, index) => {
          const record = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
          const sourceUrlField =
            typeof task.input.sourceUrlField === "string" ? task.input.sourceUrlField : null;
          const externalIdField =
            typeof task.input.externalIdField === "string" ? task.input.externalIdField : null;
          const explicitSourceUrl =
            sourceUrlField && typeof record[sourceUrlField] === "string"
              ? String(record[sourceUrlField])
              : null;
          const sourceUrl =
            explicitSourceUrl ??
            (typeof record.absolute_url === "string"
              ? record.absolute_url
              : typeof record.hostedUrl === "string"
                ? record.hostedUrl
                : typeof record.url === "string"
                  ? record.url
                  : targetUrl);
          const explicitExternalId =
            externalIdField && (typeof record[externalIdField] === "string" || typeof record[externalIdField] === "number")
              ? String(record[externalIdField])
              : null;
          const providerJobKey =
            explicitExternalId ??
            (typeof record.id === "string" || typeof record.id === "number" ? String(record.id) : `${task.id}:${index}`);

          return {
            artifactKind: "posting",
            sourceIdentifier: providerJobKey,
            sourceUrl,
            rawText: JSON.stringify(item),
            contentType: "application/json",
            metadata: {
              provider:
                typeof task.input.provider === "string"
                  ? task.input.provider
                  : targetType || String(task.input.connectorType ?? "generic"),
              sourceUrl,
              targetUrl,
            },
          };
        });
      }
    } catch {
      // Fallback to a single artifact when the feed cannot be expanded safely.
    }
  }

  return [
    {
      artifactKind: "posting",
      sourceIdentifier: null,
      sourceUrl: targetUrl,
      rawText,
      contentType,
      metadata: {
        provider: targetType || String(task.input.connectorType ?? "generic"),
        sourceUrl: targetUrl,
        targetUrl,
      },
    },
  ];
}

function requireSupabaseData<T>(error: { message: string } | null, data: T | null, message: string) {
  if (error) {
    throw new Error(`${message}: ${error.message}`);
  }

  if (!data) {
    throw new Error(message);
  }

  return data;
}

function createWorkerRepository(supabase: SupabaseClient): WorkerRepository {
  return {
    async getTask(taskId) {
      const { data, error } = await supabase
        .from("crawl_tasks")
        .select("id, crawl_run_id, connector_instance_id, crawl_target_id, task_kind, status, priority, attempt_count, available_at, locked_at, raw_artifact_id, job_candidate_id, canonical_job_id, input_json, output_json, error, created_at, updated_at")
        .eq("id", taskId)
        .single();

      return mapCrawlTaskRow(requireSupabaseData(error, data as CrawlTaskRow | null, "Crawl task could not be loaded"));
    },
    async claimTasks(limit, context) {
      const { data, error } = await supabase.rpc("jobs_claim_crawl_tasks", {
        p_limit: limit,
        p_locked_at: context.now,
      });

      if (error) {
        throw new Error(`Queued crawl tasks could not be claimed: ${error.message}`);
      }

      return ((data ?? []) as CrawlTaskRow[]).map(mapCrawlTaskRow);
    },
    async markTaskRunning(taskId, context) {
      const { error } = await supabase
        .from("crawl_tasks")
        .update({
          status: "running",
          attempt_count: 1,
          locked_at: context.now,
          updated_at: context.now,
        })
        .eq("id", taskId);

      if (error) throw new Error(`Crawl task could not be marked running: ${error.message}`);
    },
    async completeTask(taskId, output) {
      const { error } = await supabase
        .from("crawl_tasks")
        .update({
          status: "completed",
          output_json: output,
          error: null,
          locked_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", taskId);

      if (error) throw new Error(`Crawl task completion could not be recorded: ${error.message}`);
    },
    async retryTask(taskId, message, output, context) {
      const { error } = await supabase
        .from("crawl_tasks")
        .update({
          status: "retryable",
          available_at: context.availableAt,
          output_json: output,
          error: message,
          locked_at: null,
          updated_at: context.now,
        })
        .eq("id", taskId);

      if (error) throw new Error(`Crawl task retry could not be recorded: ${error.message}`);
    },
    async failTask(taskId, message, output) {
      const { error } = await supabase
        .from("crawl_tasks")
        .update({
          status: "failed",
          output_json: output,
          error: message,
          locked_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", taskId);

      if (error) throw new Error(`Crawl task failure could not be recorded: ${error.message}`);
    },
    async createTask(input) {
      const { data, error } = await supabase
        .from("crawl_tasks")
        .insert({
          crawl_run_id: input.crawlRunId,
          connector_instance_id: input.connectorInstanceId,
          crawl_target_id: input.crawlTargetId ?? null,
          task_kind: input.taskKind,
          status: "queued",
          priority: input.priority,
          raw_artifact_id: input.rawArtifactId ?? null,
          job_candidate_id: input.jobCandidateId ?? null,
          canonical_job_id: input.canonicalJobId ?? null,
          input_json: input.input,
          output_json: {},
        })
        .select("id")
        .single();

      return requireSupabaseData(error, data as { id: string } | null, "Next crawl task could not be created");
    },
    fetchArtifacts: defaultFetchArtifacts,
    async insertRawArtifact(input) {
      const { data, error } = await supabase
        .from("raw_artifacts")
        .insert({
          connector_instance_id: input.connectorInstanceId,
          crawl_run_id: input.crawlRunId ?? null,
          crawl_task_id: input.crawlTaskId ?? null,
          artifact_kind: input.artifactKind,
          source_identifier: input.sourceIdentifier ?? null,
          source_url: input.sourceUrl ?? null,
          content_type: input.contentType ?? null,
          raw_text: input.rawText ?? null,
          content_hash: input.contentHash ?? null,
          fetched_at: input.fetchedAt,
          metadata_json: input.metadata,
        })
        .select("id, connector_instance_id, crawl_run_id, crawl_task_id, artifact_kind, source_identifier, source_url, content_type, storage_path, raw_text, content_hash, fetched_at, metadata_json, created_at")
        .single();

      const row = requireSupabaseData(error, data as RawArtifactRow | null, "Raw artifact could not be stored");
      return {
        id: row.id,
        connectorInstanceId: row.connector_instance_id,
        crawlRunId: row.crawl_run_id,
        crawlTaskId: row.crawl_task_id,
        artifactKind: row.artifact_kind,
        sourceIdentifier: row.source_identifier,
        sourceUrl: row.source_url,
        contentType: row.content_type,
        storagePath: row.storage_path,
        rawText: row.raw_text,
        contentHash: row.content_hash,
        fetchedAt: row.fetched_at,
        metadata: objectRecord(row.metadata_json),
        createdAt: row.created_at,
      };
    },
    async getRawArtifact(rawArtifactId) {
      const { data, error } = await supabase
        .from("raw_artifacts")
        .select("id, connector_instance_id, crawl_run_id, crawl_task_id, artifact_kind, source_identifier, source_url, content_type, storage_path, raw_text, content_hash, fetched_at, metadata_json, created_at")
        .eq("id", rawArtifactId)
        .single();

      const row = requireSupabaseData(error, data as RawArtifactRow | null, "Raw artifact could not be loaded");
      return {
        id: row.id,
        connectorInstanceId: row.connector_instance_id,
        crawlRunId: row.crawl_run_id,
        crawlTaskId: row.crawl_task_id,
        artifactKind: row.artifact_kind,
        sourceIdentifier: row.source_identifier,
        sourceUrl: row.source_url,
        contentType: row.content_type,
        storagePath: row.storage_path,
        rawText: row.raw_text,
        contentHash: row.content_hash,
        fetchedAt: row.fetched_at,
        metadata: objectRecord(row.metadata_json),
        createdAt: row.created_at,
      };
    },
    async upsertJobCandidate(input) {
      const { data, error } = await supabase
        .from("job_candidates")
        .insert(input)
        .select("id, raw_artifact_id, connector_instance_id, crawl_task_id, provider, provider_job_key, source_url, canonical_url, title, company_name, location_text, description_text, remote_mode, employment_type, compensation_json, fingerprint, parse_status, parser_version, posted_at, metadata_json, created_at, updated_at")
        .single();

      return mapJobCandidateRow(
        requireSupabaseData(error, data as JobCandidateRow | null, "Job candidate could not be stored"),
      );
    },
    async getJobCandidate(jobCandidateId) {
      const { data, error } = await supabase
        .from("job_candidates")
        .select("id, raw_artifact_id, connector_instance_id, crawl_task_id, provider, provider_job_key, source_url, canonical_url, title, company_name, location_text, description_text, remote_mode, employment_type, compensation_json, fingerprint, parse_status, parser_version, posted_at, metadata_json, created_at, updated_at")
        .eq("id", jobCandidateId)
        .single();

      return mapJobCandidateRow(
        requireSupabaseData(error, data as JobCandidateRow | null, "Job candidate could not be loaded"),
      );
    },
    async upsertCanonicalJob(input) {
      const { data, error } = await supabase
        .from("canonical_jobs")
        .upsert(input, { onConflict: "dedupe_key" })
        .select("id")
        .single();

      return requireSupabaseData(error, data as { id: string } | null, "Canonical job could not be stored");
    },
    async upsertProvenanceLink(input) {
      const { data, error } = await supabase
        .from("job_provenance_links")
        .insert(input)
        .select("id")
        .single();

      return requireSupabaseData(error, data as { id: string } | null, "Provenance link could not be stored");
    },
    async refreshRunState(crawlRunId, context) {
      const { error } = await supabase.rpc("jobs_refresh_crawl_run_state", {
        p_crawl_run_id: crawlRunId,
        p_now: context.now,
      });

      if (error) throw new Error(`Crawl run progress could not be refreshed: ${error.message}`);
    },
    async deactivateStaleJobs(context) {
      const staleThreshold = new Date(new Date(context.now).getTime() - 1000 * 60 * 60 * 24 * 45).toISOString();
      const { data, error } = await supabase
        .from("canonical_jobs")
        .update({
          active: false,
          updated_at: context.now,
        })
        .eq("active", true)
        .lt("last_seen_at", staleThreshold)
        .select("id");

      if (error) throw new Error(`Stale canonical jobs could not be deactivated: ${error.message}`);
      return (data ?? []).length;
    },
  };
}

export async function runClaimedCrawlTasksWithRepository(
  repository: WorkerRepository,
  input?: { limit?: number; now?: string },
) {
  const now = input?.now ?? new Date().toISOString();
  const tasks = await repository.claimTasks(input?.limit ?? 1, { now });
  const results = [] as Array<Awaited<ReturnType<typeof executeTask>>>;

  for (const task of tasks) {
    results.push(await executeTask(repository, task, { now, alreadyRunning: true }));
  }
  const staleDeactivated = await repository.deactivateStaleJobs({ now });

  return {
    claimed: tasks.length,
    staleDeactivated,
    results,
  };
}

export async function processCrawlTask(input: { supabase: SupabaseClient; taskId: string }) {
  const repository = createWorkerRepository(input.supabase);
  return processCrawlTaskWithRepository(repository, input.taskId);
}

export async function runClaimedCrawlTasks(input: {
  supabase: SupabaseClient;
  limit?: number;
  now?: string;
}) {
  const repository = createWorkerRepository(input.supabase);
  return runClaimedCrawlTasksWithRepository(repository, {
    limit: input.limit,
    now: input.now,
  });
}
