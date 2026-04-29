import type { CrawlTaskInput, CrawlTargetSchedulerRecord } from "./connectors/index.ts";
import { getConnector, getConnectorAdapter } from "./registry.ts";
import { mapConnectorInstanceRow, type ConnectorInstanceRow } from "./types.ts";

export type SchedulerSkipReason =
  | "target_disabled"
  | "connector_inactive"
  | "connector_missing"
  | "connector_reserved"
  | "rate_limited"
  | "fresh";

export type SchedulerDueTarget = {
  target: CrawlTargetSchedulerRecord;
  taskInput: CrawlTaskInput;
};

export type SchedulerSkip = {
  targetId: string;
  reason: SchedulerSkipReason;
};

export type SchedulerTargetRecord = CrawlTargetSchedulerRecord;

export type SchedulerRepository = {
  listScheduledTargets(limit: number): Promise<SchedulerTargetRecord[]>;
  listActiveRunsByTargetId(): Promise<Record<string, number>>;
  createRun(input: {
    connectorInstanceId: string;
    crawlTargetId: string;
    triggerMode: "scheduled" | "manual" | "backfill" | "shadow";
  }): Promise<{ id: string }>;
  createTask(input: {
    crawlRunId: string;
    connectorInstanceId: string;
    crawlTargetId: string;
    input: CrawlTaskInput;
    availableAt: string;
    priority: number;
  }): Promise<{ id: string }>;
  markTargetEnqueued(targetId: string, enqueuedAt: string): Promise<void>;
};

function parseTime(value?: string | null) {
  if (!value) return null;
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? null : timestamp;
}

function isBlocked(rateLimit: Record<string, unknown>, now: Date) {
  const blockedUntil = typeof rateLimit.blockedUntil === "string" ? parseTime(rateLimit.blockedUntil) : null;
  return blockedUntil !== null && blockedUntil.getTime() > now.getTime();
}

function isFresh(target: CrawlTargetSchedulerRecord, now: Date) {
  const referenceTime = parseTime(target.lastEnqueuedAt) ?? parseTime(target.lastSuccessAt);
  if (!referenceTime) return false;
  const ageMs = now.getTime() - referenceTime.getTime();
  return ageMs < target.refreshIntervalMinutes * 60 * 1000;
}

export function planDueTargets(input: {
  targets: CrawlTargetSchedulerRecord[];
  now?: Date;
}): {
  due: SchedulerDueTarget[];
  skipped: SchedulerSkip[];
} {
  const now = input.now ?? new Date();
  const due: SchedulerDueTarget[] = [];
  const skipped: SchedulerSkip[] = [];

  for (const target of input.targets) {
    if (!target.enabled) {
      skipped.push({ targetId: target.id, reason: "target_disabled" });
      continue;
    }

    if (target.connector.status !== "active") {
      skipped.push({ targetId: target.id, reason: "connector_inactive" });
      continue;
    }

    const connector = getConnector(target.connector.connectorType);
    if (!connector) {
      skipped.push({ targetId: target.id, reason: "connector_missing" });
      continue;
    }

    if (connector.executionMode !== "active" || !connector.supportsActiveExecution) {
      skipped.push({ targetId: target.id, reason: "connector_reserved" });
      continue;
    }

    if (isBlocked(target.rateLimit, now)) {
      skipped.push({ targetId: target.id, reason: "rate_limited" });
      continue;
    }

    if (isFresh(target, now)) {
      skipped.push({ targetId: target.id, reason: "fresh" });
      continue;
    }

    due.push({
      target,
      taskInput: connector.buildTaskInput(target),
    });
  }

  return { due, skipped };
}

export async function planScheduledCrawlsWithRepository(
  repository: SchedulerRepository,
  input: {
    now?: string;
    limit: number;
    triggerMode?: "scheduled" | "manual" | "backfill" | "shadow";
  },
) {
  const requestedAt = input.now ?? new Date().toISOString();
  const now = new Date(requestedAt);
  const triggerMode = input.triggerMode ?? "scheduled";
  const targets = await repository.listScheduledTargets(input.limit);
  const activeRunsByTargetId = await repository.listActiveRunsByTargetId();

  const summary = {
    scannedTargets: targets.length,
    enqueuedRuns: 0,
    enqueuedTasks: 0,
    skipped: {
      freshness: 0,
      rateLimited: 0,
      inactive: 0,
      unsupported: 0,
      alreadyQueued: 0,
      failed: 0,
    },
    failures: [] as Array<{ targetId: string; error: string }>,
    triggerMode,
    requestedAt,
    limit: input.limit,
  };

  for (const target of targets) {
    if (!target.enabled || target.connector.status !== "active") {
      summary.skipped.inactive += 1;
      continue;
    }

    if ((activeRunsByTargetId[target.id] ?? 0) > 0) {
      summary.skipped.alreadyQueued += 1;
      continue;
    }

    const adapter = getConnectorAdapter(target.connector.connectorType);
    if (!adapter || adapter.executionMode !== "active" || !adapter.supportsActiveExecution) {
      summary.skipped.unsupported += 1;
      continue;
    }

    if (isBlocked(target.rateLimit, now)) {
      summary.skipped.rateLimited += 1;
      continue;
    }

    if (isFresh(target, now)) {
      summary.skipped.freshness += 1;
      continue;
    }

    try {
      const run = await repository.createRun({
        connectorInstanceId: target.connector.id,
        crawlTargetId: target.id,
        triggerMode,
      });
      summary.enqueuedRuns += 1;

      await repository.createTask({
        crawlRunId: run.id,
        connectorInstanceId: target.connector.id,
        crawlTargetId: target.id,
        input: adapter.buildTaskInput(target),
        availableAt: requestedAt,
        priority: 100,
      });
      summary.enqueuedTasks += 1;
      await repository.markTargetEnqueued(target.id, requestedAt);
    } catch (error) {
      summary.skipped.failed += 1;
      summary.failures.push({
        targetId: target.id,
        error: error instanceof Error ? error.message : "Scheduled crawl could not be enqueued.",
      });
    }
  }

  return summary;
}

export async function planScheduledCrawls(input: {
  supabase: {
    from: (table: string) => any;
  };
  triggerMode?: "scheduled" | "manual" | "backfill" | "shadow";
  limit: number;
  now?: string;
}) {
  const repository: SchedulerRepository = {
    async listScheduledTargets(limit) {
      const { data, error } = await input.supabase
        .from("crawl_targets")
        .select(
          "id, connector_instance_id, owner_user_id, target_type, target_key, target_url, enabled, refresh_interval_minutes, cursor_json, rate_limit_json, last_enqueued_at, last_success_at, metadata_json, created_at, updated_at, connector_instances(id, owner_user_id, connector_type, auth_mode, label, config_json, status, last_heartbeat_at, created_at, updated_at)",
        )
        .eq("enabled", true)
        .limit(limit);

      if (error) {
        throw new Error(`Could not list crawl targets for scheduled ingestion: ${error.message}`);
      }

      const mapped: Array<SchedulerTargetRecord | null> = ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
          const connectorRow = row.connector_instances as ConnectorInstanceRow | null;
          if (!connectorRow) return null;

          return {
            id: String(row.id),
            connectorInstanceId: String(row.connector_instance_id),
            ownerUserId: typeof row.owner_user_id === "string" ? row.owner_user_id : null,
            connector: mapConnectorInstanceRow(connectorRow),
            targetType: String(row.target_type),
            targetKey: String(row.target_key),
            targetUrl: typeof row.target_url === "string" ? row.target_url : null,
            enabled: row.enabled === true,
            refreshIntervalMinutes:
              typeof row.refresh_interval_minutes === "number" ? row.refresh_interval_minutes : 60,
            cursor:
              row.cursor_json && typeof row.cursor_json === "object" && !Array.isArray(row.cursor_json)
                ? (row.cursor_json as Record<string, unknown>)
                : {},
            rateLimit:
              row.rate_limit_json && typeof row.rate_limit_json === "object" && !Array.isArray(row.rate_limit_json)
                ? (row.rate_limit_json as Record<string, unknown>)
                : {},
            lastEnqueuedAt: typeof row.last_enqueued_at === "string" ? row.last_enqueued_at : null,
            lastSuccessAt: typeof row.last_success_at === "string" ? row.last_success_at : null,
            metadata:
              row.metadata_json && typeof row.metadata_json === "object" && !Array.isArray(row.metadata_json)
                ? (row.metadata_json as Record<string, unknown>)
                : {},
            createdAt: typeof row.created_at === "string" ? row.created_at : undefined,
            updatedAt: typeof row.updated_at === "string" ? row.updated_at : undefined,
          };
        });

      return mapped.filter((target): target is SchedulerTargetRecord => target !== null);
    },
    async listActiveRunsByTargetId() {
      const { data, error } = await input.supabase
        .from("crawl_runs")
        .select("crawl_target_id, status")
        .in("status", ["queued", "running"]);

      if (error) {
        throw new Error(`Could not inspect active crawl runs: ${error.message}`);
      }

      return ((data ?? []) as Array<{ crawl_target_id?: string | null }>).reduce<Record<string, number>>(
        (counts, row) => {
          if (!row.crawl_target_id) return counts;
          counts[row.crawl_target_id] = (counts[row.crawl_target_id] ?? 0) + 1;
          return counts;
        },
        {},
      );
    },
    async createRun({ connectorInstanceId, crawlTargetId, triggerMode }) {
      const { data, error } = await input.supabase
        .from("crawl_runs")
        .insert({
          connector_instance_id: connectorInstanceId,
          crawl_target_id: crawlTargetId,
          trigger_mode: triggerMode,
          status: "queued",
          stats_json: { scheduler: "jobs-platform-v1" },
        })
        .select("id")
        .single();

      if (error || !data) {
        throw new Error(`Crawl run could not be created: ${error?.message ?? "Unknown error"}`);
      }

      return { id: String((data as { id: string }).id) };
    },
    async createTask({ crawlRunId, connectorInstanceId, crawlTargetId, input: taskInput, availableAt, priority }) {
      const { data, error } = await input.supabase
        .from("crawl_tasks")
        .insert({
          crawl_run_id: crawlRunId,
          connector_instance_id: connectorInstanceId,
          crawl_target_id: crawlTargetId,
          task_kind: "fetch",
          status: "queued",
          priority,
          available_at: availableAt,
          input_json: taskInput,
        })
        .select("id")
        .single();

      if (error || !data) {
        throw new Error(`Crawl task could not be created: ${error?.message ?? "Unknown error"}`);
      }

      return { id: String((data as { id: string }).id) };
    },
    async markTargetEnqueued(targetId, enqueuedAt) {
      const { error } = await input.supabase
        .from("crawl_targets")
        .update({ last_enqueued_at: enqueuedAt })
        .eq("id", targetId);

      if (error) {
        throw new Error(`Crawl target timestamp could not be updated: ${error.message}`);
      }
    },
  };

  return planScheduledCrawlsWithRepository(repository, {
    now: input.now,
    limit: input.limit,
    triggerMode: input.triggerMode,
  });
}
