import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireIngestionUser: vi.fn(),
  jsonError: vi.fn((error: string, status: number) => Response.json({ error }, { status })),
  listAutoApplyRuns: vi.fn(),
  createAutoApplyRun: vi.fn(),
  approveAutoApplyRun: vi.fn(),
}));

vi.mock("../../../ingestion/_helpers", () => ({
  requireIngestionUser: mocks.requireIngestionUser,
  jsonError: mocks.jsonError,
}));

vi.mock("../../../../../ingestion/_helpers", () => ({
  requireIngestionUser: mocks.requireIngestionUser,
  jsonError: mocks.jsonError,
}));

vi.mock("@/lib/apply-prep-service", () => ({
  listAutoApplyRuns: mocks.listAutoApplyRuns,
  createAutoApplyRun: mocks.createAutoApplyRun,
  approveAutoApplyRun: mocks.approveAutoApplyRun,
}));

function auth() {
  return { supabase: { mocked: true }, userId: "user-1" };
}

describe("/api/applications/[id]/auto-apply-runs routes", () => {
  beforeEach(() => {
    mocks.jsonError.mockImplementation((error: string, status: number) =>
      Response.json({ error }, { status }),
    );
    mocks.requireIngestionUser.mockResolvedValue(auth());
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it("lists auto-apply runs", async () => {
    mocks.listAutoApplyRuns.mockResolvedValue([{ id: "run-1", status: "awaiting_approval" }]);

    const { GET } = await import("./route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ id: "app-1" }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      runs: [{ id: "run-1", status: "awaiting_approval" }],
    });
  });

  it("creates an auto-apply run", async () => {
    mocks.createAutoApplyRun.mockResolvedValue({ id: "run-2", status: "awaiting_approval" });

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ tailoredResumeVersionId: "trv-1" }),
      }),
      {
        params: Promise.resolve({ id: "app-1" }),
      },
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      run: { id: "run-2", status: "awaiting_approval" },
    });
  });

  it("approves an awaiting auto-apply run", async () => {
    mocks.approveAutoApplyRun.mockResolvedValue({ id: "run-2", status: "approved_to_submit" });

    const { POST } = await import("./[runId]/approve/route");
    const response = await POST(new Request("http://localhost", { method: "POST" }), {
      params: Promise.resolve({ id: "app-1", runId: "run-2" }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      run: { id: "run-2", status: "approved_to_submit" },
    });
  });

  it("returns 400 when create payload is missing selected version", async () => {
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({}),
      }),
      {
        params: Promise.resolve({ id: "app-1" }),
      },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "tailoredResumeVersionId is required",
    });
  });
});
