import { describe, expect, it, vi } from "vitest";
import type { ConnectorInstance } from "./types";
import {
  planScheduledCrawlsWithRepository,
  type SchedulerRepository,
  type SchedulerTargetRecord,
} from "./scheduler";

const NOW = "2026-04-28T10:00:00.000Z";

function connector(overrides: Partial<ConnectorInstance> & Pick<ConnectorInstance, "id" | "connectorType">): ConnectorInstance {
  return {
    id: overrides.id,
    ownerUserId: "user-1",
    connectorType: overrides.connectorType,
    authMode: overrides.authMode ?? "public",
    label: overrides.label ?? overrides.connectorType,
    config: overrides.config ?? {},
    status: overrides.status ?? "active",
    lastHeartbeatAt: overrides.lastHeartbeatAt ?? null,
    createdAt: overrides.createdAt ?? NOW,
    updatedAt: overrides.updatedAt ?? NOW,
  };
}

function target(
  overrides: Partial<SchedulerTargetRecord> & Pick<SchedulerTargetRecord, "id" | "connector" | "targetType" | "targetKey">,
): SchedulerTargetRecord {
  return {
    id: overrides.id,
    connectorInstanceId: overrides.connector.id,
    ownerUserId: overrides.ownerUserId ?? overrides.connector.ownerUserId ?? null,
    connector: overrides.connector,
    targetType: overrides.targetType,
    targetKey: overrides.targetKey,
    targetUrl: overrides.targetUrl ?? null,
    enabled: overrides.enabled ?? true,
    refreshIntervalMinutes: overrides.refreshIntervalMinutes ?? 60,
    cursor: overrides.cursor ?? {},
    rateLimit: overrides.rateLimit ?? {},
    lastEnqueuedAt: overrides.lastEnqueuedAt ?? null,
    lastSuccessAt: overrides.lastSuccessAt ?? null,
    metadata: overrides.metadata ?? {},
    createdAt: overrides.createdAt ?? NOW,
    updatedAt: overrides.updatedAt ?? NOW,
  };
}

function createRepository(records: SchedulerTargetRecord[]): SchedulerRepository & {
  createRun: ReturnType<typeof vi.fn>;
  createTask: ReturnType<typeof vi.fn>;
  markTargetEnqueued: ReturnType<typeof vi.fn>;
} {
  return {
    listScheduledTargets: vi.fn().mockResolvedValue(records),
    listActiveRunsByTargetId: vi.fn().mockResolvedValue({}),
    createRun: vi.fn().mockImplementation(async ({ connectorInstanceId, crawlTargetId, triggerMode }) => ({
      id: `run-${crawlTargetId}`,
      connectorInstanceId,
      crawlTargetId,
      triggerMode,
    })),
    createTask: vi.fn().mockImplementation(async ({ crawlRunId, connectorInstanceId, crawlTargetId, input, availableAt, priority }) => ({
      id: `task-${crawlTargetId}`,
      crawlRunId,
      connectorInstanceId,
      crawlTargetId,
      input,
      availableAt,
      priority,
    })),
    markTargetEnqueued: vi.fn().mockResolvedValue(undefined),
  };
}

describe("jobs-platform scheduler planning", () => {
  it("enqueues due active targets into crawl_runs and crawl_tasks", async () => {
    const repository = createRepository([
      target({
        id: "target-feed",
        connector: connector({
          id: "connector-feed",
          connectorType: "public_feed",
          config: { feedUrl: "https://example.com/jobs.rss" },
        }),
        targetType: "public_feed",
        targetKey: "https://example.com/jobs.rss",
        targetUrl: "https://example.com/jobs.rss",
        refreshIntervalMinutes: 30,
        lastEnqueuedAt: "2026-04-28T08:00:00.000Z",
      }),
    ]);

    const summary = await planScheduledCrawlsWithRepository(repository, {
      now: NOW,
      limit: 25,
    });

    expect(summary.scannedTargets).toBe(1);
    expect(summary.enqueuedRuns).toBe(1);
    expect(summary.enqueuedTasks).toBe(1);
    expect(summary.skipped).toEqual({
      freshness: 0,
      rateLimited: 0,
      inactive: 0,
      unsupported: 0,
      alreadyQueued: 0,
      failed: 0,
    });
    expect(repository.createRun).toHaveBeenCalledWith(
      expect.objectContaining({
        connectorInstanceId: "connector-feed",
        crawlTargetId: "target-feed",
        triggerMode: "scheduled",
      }),
    );
    expect(repository.createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        crawlTargetId: "target-feed",
        input: expect.objectContaining({
          connectorType: "public_feed",
          targetType: "public_feed",
          targetUrl: "https://example.com/jobs.rss",
        }),
      }),
    );
    expect(repository.markTargetEnqueued).toHaveBeenCalledWith("target-feed", NOW);
  });

  it("skips targets whose freshness window has not expired yet", async () => {
    const repository = createRepository([
      target({
        id: "target-fresh",
        connector: connector({
          id: "connector-fresh",
          connectorType: "saved_search",
          config: { searchUrl: "https://example.com/search?q=product" },
        }),
        targetType: "saved_search",
        targetKey: "https://example.com/search?q=product",
        refreshIntervalMinutes: 90,
        lastEnqueuedAt: "2026-04-28T09:15:00.000Z",
      }),
    ]);

    const summary = await planScheduledCrawlsWithRepository(repository, {
      now: NOW,
      limit: 25,
    });

    expect(summary.enqueuedRuns).toBe(0);
    expect(summary.enqueuedTasks).toBe(0);
    expect(summary.skipped.freshness).toBe(1);
    expect(repository.createRun).not.toHaveBeenCalled();
    expect(repository.createTask).not.toHaveBeenCalled();
  });

  it("skips targets blocked by source rate-limit state", async () => {
    const repository = createRepository([
      target({
        id: "target-rate-limited",
        connector: connector({
          id: "connector-rate-limited",
          connectorType: "company_page",
          config: { careersUrl: "https://example.com/careers" },
        }),
        targetType: "company_page",
        targetKey: "https://example.com/careers",
        rateLimit: { blockedUntil: "2026-04-28T10:30:00.000Z" },
      }),
    ]);

    const summary = await planScheduledCrawlsWithRepository(repository, {
      now: NOW,
      limit: 25,
    });

    expect(summary.enqueuedRuns).toBe(0);
    expect(summary.skipped.rateLimited).toBe(1);
    expect(repository.createRun).not.toHaveBeenCalled();
  });

  it("skips targets that already have queued or running work", async () => {
    const repository = createRepository([
      target({
        id: "target-active-run",
        connector: connector({
          id: "connector-active-run",
          connectorType: "ats_company",
          config: { ats: "greenhouse", boardToken: "acme" },
        }),
        targetType: "greenhouse_board",
        targetKey: "greenhouse:acme",
      }),
    ]);
    repository.listActiveRunsByTargetId = vi.fn().mockResolvedValue({
      "target-active-run": 2,
    });

    const summary = await planScheduledCrawlsWithRepository(repository, {
      now: NOW,
      limit: 25,
    });

    expect(summary.enqueuedRuns).toBe(0);
    expect(summary.skipped.alreadyQueued).toBe(1);
    expect(repository.createRun).not.toHaveBeenCalled();
  });

  it("treats reserved scraping connectors as unsupported execution targets", async () => {
    const repository = createRepository([
      target({
        id: "target-browser",
        connector: connector({
          id: "connector-browser",
          connectorType: "browser_session",
          authMode: "session",
        }),
        targetType: "browser_session",
        targetKey: "session:browser",
      }),
      target({
        id: "target-auth",
        connector: connector({
          id: "connector-auth",
          connectorType: "authenticated_scrape",
          authMode: "session",
        }),
        targetType: "authenticated_scrape",
        targetKey: "session:auth",
      }),
    ]);

    const summary = await planScheduledCrawlsWithRepository(repository, {
      now: NOW,
      limit: 25,
    });

    expect(summary.enqueuedRuns).toBe(0);
    expect(summary.skipped.unsupported).toBe(2);
    expect(repository.createRun).not.toHaveBeenCalled();
  });
});
