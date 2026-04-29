import { beforeEach, describe, expect, it, vi } from "vitest";

const requireIngestionUser = vi.fn();
const jsonError = vi.fn((message: string, status: number) =>
  Response.json({ error: message }, { status }),
);
const dismissGlobalJob = vi.fn();

vi.mock("../../../ingestion/_helpers", () => ({
  requireIngestionUser,
  jsonError,
}));

vi.mock("@/lib/jobs-platform/query-service", () => ({
  dismissGlobalJob: (...args: unknown[]) => dismissGlobalJob(...args),
}));

describe("POST /api/jobs/[id]/dismiss", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("dismisses a global job for the current user", async () => {
    requireIngestionUser.mockResolvedValue({
      userId: "user-1",
      supabase: { mocked: true },
    });
    dismissGlobalJob.mockResolvedValue({
      job: { id: "job-1", status: "dismissed" },
    });

    const { POST } = await import("./route");
    const response = await POST(new Request("http://localhost/api/jobs/job-1/dismiss", { method: "POST" }), {
      params: Promise.resolve({ id: "job-1" }),
    });

    if (!response) throw new Error("Expected response");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      job: { id: "job-1", status: "dismissed" },
    });
    expect(dismissGlobalJob).toHaveBeenCalledWith({ mocked: true }, "user-1", "job-1");
  });
});
