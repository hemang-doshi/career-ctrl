import { beforeEach, describe, expect, it, vi } from "vitest";

const requireIngestionUser = vi.fn();
const jsonError = vi.fn((message: string, status: number) =>
  Response.json({ error: message }, { status }),
);
const saveGlobalJob = vi.fn();

vi.mock("../../../ingestion/_helpers", () => ({
  requireIngestionUser,
  jsonError,
}));

vi.mock("@/lib/jobs-platform/query-service", () => ({
  saveGlobalJob: (...args: unknown[]) => saveGlobalJob(...args),
}));

describe("POST /api/jobs/[id]/save", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("saves a global job for the current user", async () => {
    requireIngestionUser.mockResolvedValue({
      userId: "user-1",
      supabase: { mocked: true },
    });
    saveGlobalJob.mockResolvedValue({
      saved: true,
      job: { id: "job-1" },
    });

    const { POST } = await import("./route");
    const response = await POST(new Request("http://localhost/api/jobs/job-1/save", { method: "POST" }), {
      params: Promise.resolve({ id: "job-1" }),
    });

    if (!response) throw new Error("Expected response");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      saved: true,
      job: { id: "job-1" },
    });
    expect(saveGlobalJob).toHaveBeenCalledWith({ mocked: true }, "user-1", "job-1");
  });
});
