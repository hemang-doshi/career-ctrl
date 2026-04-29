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

describe("POST /api/ingestion/provision", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("syncs curated sources and optionally enqueues a backfill", async () => {
    vi.stubEnv("CRON_SECRET", "top-secret");
    createSupabaseAdminClient.mockReturnValue({ mocked: true });
    syncCuratedSources.mockResolvedValue({
      createdConnectors: 1,
      updatedConnectors: 0,
      createdTargets: 1,
      updatedTargets: 0,
      connectors: [],
    });
    enqueueBackfillForManagedTargets.mockResolvedValue({
      consideredTargets: 1,
      enqueuedRuns: 1,
      enqueuedTasks: 1,
    });

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/ingestion/provision", {
        method: "POST",
        headers: {
          authorization: "Bearer top-secret",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          sources: [
            {
              key: "acme-greenhouse",
              label: "Acme Greenhouse",
              connectorType: "ats_company",
              config: { ats: "greenhouse", boardToken: "acme" },
            },
          ],
          backfill: true,
        }),
      }),
    );

    if (!response) throw new Error("Expected response");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      createdConnectors: 1,
      updatedConnectors: 0,
      createdTargets: 1,
      updatedTargets: 0,
      connectors: [],
      consideredTargets: 1,
      enqueuedRuns: 1,
      enqueuedTasks: 1,
    });
  });
});
