import { beforeEach, describe, expect, it, vi } from "vitest";

const createSupabaseAdminClient = vi.fn();
const syncCuratedSources = vi.fn();
const enqueueBackfillForManagedTargets = vi.fn();

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => createSupabaseAdminClient(),
}));

vi.mock("@/lib/jobs-platform/provisioning", () => ({
  syncCuratedSources: (supabase: unknown, sources: unknown) => syncCuratedSources(supabase, sources),
  enqueueBackfillForManagedTargets: (supabase: unknown, keys: unknown) => enqueueBackfillForManagedTargets(supabase, keys),
}));

describe("POST /api/ingestion/bootstrap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("provisions starter catalog and enqueues one backfill wave", async () => {
    vi.stubEnv("CRON_SECRET", "top-secret");
    createSupabaseAdminClient.mockReturnValue({ mocked: true });
    syncCuratedSources.mockResolvedValue({
      createdConnectors: 12,
      updatedConnectors: 5,
      createdTargets: 12,
      updatedTargets: 5,
      connectors: [],
    });
    enqueueBackfillForManagedTargets.mockResolvedValue({
      consideredTargets: 17,
      enqueuedRuns: 17,
      enqueuedTasks: 17,
    });

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/ingestion/bootstrap", {
        method: "POST",
        headers: {
          authorization: "Bearer top-secret",
          "content-type": "application/json",
        },
        body: JSON.stringify({}),
      }),
    );

    if (!response) throw new Error("Expected response");
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.createdConnectors).toBe(12);
    expect(payload.enqueuedTasks).toBe(17);
    expect(typeof payload.starterSourceCount).toBe("number");
  });
});
