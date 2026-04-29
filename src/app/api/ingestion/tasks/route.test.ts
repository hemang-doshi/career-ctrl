import { beforeEach, describe, expect, it, vi } from "vitest";

const requireIngestionUser = vi.fn();
const jsonError = vi.fn((message: string, status: number) =>
  Response.json({ error: message }, { status }),
);
const processLegacyTask = vi.fn();
const processCrawlTask = vi.fn();
const runClaimedCrawlTasks = vi.fn();
const createSupabaseAdminClient = vi.fn();

vi.mock("../_helpers", () => ({
  requireIngestionUser: () => requireIngestionUser(),
  jsonError: (message: string, status: number) => jsonError(message, status),
}));

vi.mock("@/lib/ingestion-queue", () => ({
  processIngestionTask: (input: unknown) => processLegacyTask(input),
}));

vi.mock("@/lib/jobs-platform/worker", () => ({
  processCrawlTask: (input: unknown) => processCrawlTask(input),
  runClaimedCrawlTasks: (input: unknown) => runClaimedCrawlTasks(input),
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => createSupabaseAdminClient(),
}));

describe("POST /api/ingestion/tasks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("processes new crawl tasks through the jobs-platform worker when authorized by cron secret", async () => {
    vi.stubEnv("CRON_SECRET", "top-secret");
    createSupabaseAdminClient.mockReturnValue({ mocked: true });
    processCrawlTask.mockResolvedValue({
      taskId: "crawl-task-1",
      taskKind: "fetch",
      status: "completed",
    });

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/ingestion/tasks", {
        method: "POST",
        headers: {
          authorization: "Bearer top-secret",
          "content-type": "application/json",
        },
        body: JSON.stringify({ crawlTaskId: "crawl-task-1" }),
      }),
    );

    if (!response) throw new Error("Expected response");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      result: {
        taskId: "crawl-task-1",
        taskKind: "fetch",
        status: "completed",
      },
    });
    expect(processCrawlTask).toHaveBeenCalledWith({
      supabase: { mocked: true },
      taskId: "crawl-task-1",
    });
    expect(processLegacyTask).not.toHaveBeenCalled();
  });

  it("falls back to the legacy per-user queue for existing manual capture tasks", async () => {
    requireIngestionUser.mockResolvedValue({
      userId: "user-1",
      supabase: { mocked: true },
    });
    processLegacyTask.mockResolvedValue({
      taskId: "legacy-task-1",
      status: "completed",
    });

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/ingestion/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ taskId: "legacy-task-1", processNow: true }),
      }),
    );

    if (!response) throw new Error("Expected response");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      result: {
        taskId: "legacy-task-1",
        status: "completed",
      },
    });
    expect(processLegacyTask).toHaveBeenCalledWith({
      userId: "user-1",
      taskId: "legacy-task-1",
    });
  });

  it("processes claimed crawl tasks through the worker pass when authorized without a specific task id", async () => {
    vi.stubEnv("CRON_SECRET", "top-secret");
    createSupabaseAdminClient.mockReturnValue({ mocked: true });
    runClaimedCrawlTasks.mockResolvedValue({
      claimed: 2,
      results: [
        { taskId: "crawl-task-1", status: "completed" },
        { taskId: "crawl-task-2", status: "retryable" },
      ],
    });

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/ingestion/tasks", {
        method: "POST",
        headers: {
          authorization: "Bearer top-secret",
          "content-type": "application/json",
        },
        body: JSON.stringify({ limit: 2 }),
      }),
    );

    if (!response) throw new Error("Expected response");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      result: {
        claimed: 2,
        results: [
          { taskId: "crawl-task-1", status: "completed" },
          { taskId: "crawl-task-2", status: "retryable" },
        ],
      },
    });
    expect(runClaimedCrawlTasks).toHaveBeenCalledWith({
      supabase: { mocked: true },
      limit: 2,
    });
  });
});
