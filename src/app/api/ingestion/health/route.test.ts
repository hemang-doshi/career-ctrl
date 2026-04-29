import { beforeEach, describe, expect, it, vi } from "vitest";

const requireIngestionUser = vi.fn();
const jsonError = vi.fn((message: string, status: number) =>
  Response.json({ error: message }, { status }),
);
const getGlobalJobsDiagnostics = vi.fn();

vi.mock("../_helpers", () => ({
  requireIngestionUser: () => requireIngestionUser(),
  jsonError: (message: string, status: number) => jsonError(message, status),
}));

vi.mock("@/lib/jobs-platform/query-service", () => ({
  getGlobalJobsDiagnostics: (supabase: unknown) => getGlobalJobsDiagnostics(supabase),
}));

describe("GET /api/ingestion/health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns shared corpus diagnostics for the dashboard", async () => {
    requireIngestionUser.mockResolvedValue({
      userId: "user-1",
      supabase: { mocked: true },
    });
    getGlobalJobsDiagnostics.mockResolvedValue({
      canonicalTotal: 20,
      activeCanonicalTotal: 17,
      queuedTaskCount: 0,
      runningTaskCount: 0,
      connectorInstanceCount: 0,
      enabledTargetCount: 0,
      activeRunCount: 0,
      lastSuccessfulCrawlAt: null,
      starterSourceCount: 17,
      managedStarterConnectorCount: 0,
      sourceTypeContributions: {},
      missingWorkerConfig: ["SUPABASE_SERVICE_ROLE_KEY", "CRON_SECRET"],
      corpusInitialized: false,
    });

    const { GET } = await import("./route");
    const response = await GET();

    if (!response) throw new Error("Expected response");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      canonicalTotal: 20,
      activeCanonicalTotal: 17,
      queuedTaskCount: 0,
      runningTaskCount: 0,
      connectorInstanceCount: 0,
      enabledTargetCount: 0,
      activeRunCount: 0,
      lastSuccessfulCrawlAt: null,
      starterSourceCount: 17,
      managedStarterConnectorCount: 0,
      sourceTypeContributions: {},
      missingWorkerConfig: ["SUPABASE_SERVICE_ROLE_KEY", "CRON_SECRET"],
      corpusInitialized: false,
    });
  });
});
