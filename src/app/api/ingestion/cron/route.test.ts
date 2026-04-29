import { beforeEach, describe, expect, it, vi } from "vitest";

const createSupabaseAdminClient = vi.fn();
const planScheduledCrawls = vi.fn();

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: (...args: unknown[]) => createSupabaseAdminClient(...args),
}));

vi.mock("@/lib/jobs-platform/scheduler", () => ({
  planScheduledCrawls: (...args: unknown[]) => planScheduledCrawls(...args),
}));

describe("GET /api/ingestion/cron", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("rejects requests with a missing or incorrect cron secret", async () => {
    vi.stubEnv("CRON_SECRET", "top-secret");

    const { GET } = await import("./route");
    const response = await GET(
      new Request("http://localhost/api/ingestion/cron", {
        headers: { authorization: "Bearer wrong-secret" },
      }),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
    expect(planScheduledCrawls).not.toHaveBeenCalled();
  });

  it("returns the scheduler summary instead of looping through legacy per-user refreshes", async () => {
    vi.stubEnv("CRON_SECRET", "top-secret");
    createSupabaseAdminClient.mockReturnValue({ mocked: true });
    planScheduledCrawls.mockResolvedValue({
      scannedTargets: 3,
      enqueuedRuns: 2,
      enqueuedTasks: 2,
      skipped: {
        freshness: 1,
        rateLimited: 0,
        inactive: 0,
        unsupported: 0,
        alreadyQueued: 0,
        failed: 0,
      },
      failures: [],
      triggerMode: "scheduled",
      requestedAt: "2026-04-28T10:00:00.000Z",
      limit: 250,
    });

    const { GET } = await import("./route");
    const response = await GET(
      new Request("http://localhost/api/ingestion/cron", {
        headers: { authorization: "Bearer top-secret" },
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      scannedTargets: 3,
      enqueuedRuns: 2,
      enqueuedTasks: 2,
      skipped: {
        freshness: 1,
        rateLimited: 0,
        inactive: 0,
        unsupported: 0,
        alreadyQueued: 0,
        failed: 0,
      },
      failures: [],
      triggerMode: "scheduled",
      requestedAt: "2026-04-28T10:00:00.000Z",
      limit: 250,
    });
    expect(planScheduledCrawls).toHaveBeenCalledWith({
      supabase: { mocked: true },
      triggerMode: "scheduled",
      limit: 250,
    });
  });

  it("returns a service-unavailable error when the admin client is not configured", async () => {
    vi.stubEnv("CRON_SECRET", "top-secret");
    createSupabaseAdminClient.mockReturnValue(null);

    const { GET } = await import("./route");
    const response = await GET(
      new Request("http://localhost/api/ingestion/cron", {
        headers: { authorization: "Bearer top-secret" },
      }),
    );

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: "Missing Supabase service role configuration for scheduled ingestion.",
    });
  });
});
