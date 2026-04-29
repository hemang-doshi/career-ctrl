import { beforeEach, describe, expect, it, vi } from "vitest";

const requireIngestionUser = vi.fn();
const jsonError = vi.fn((message: string, status: number) =>
  Response.json({ error: message }, { status }),
);
const listGlobalJobs = vi.fn();

vi.mock("../ingestion/_helpers", () => ({
  requireIngestionUser,
  jsonError,
}));

vi.mock("@/lib/jobs-platform/query-service", () => ({
  listGlobalJobs: (...args: unknown[]) => listGlobalJobs(...args),
}));

describe("GET /api/jobs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns paginated global jobs with current filter params", async () => {
    requireIngestionUser.mockResolvedValue({
      userId: "user-1",
      supabase: { mocked: true },
    });
    listGlobalJobs.mockResolvedValue({
      page: 2,
      pageSize: 100,
      total: 205,
      totalPages: 3,
      jobs: [{ id: "job-101" }],
    });

    const { GET } = await import("./route");
    const response = await GET(
      new Request("http://localhost/api/jobs?page=2&pageSize=100&status=open&sort=fit&q=react"),
    );

    if (!response) throw new Error("Expected response");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      page: 2,
      pageSize: 100,
      total: 205,
      totalPages: 3,
      jobs: [{ id: "job-101" }],
    });
    expect(listGlobalJobs).toHaveBeenCalledWith(
      { mocked: true },
      expect.objectContaining({
        userId: "user-1",
        page: 2,
        pageSize: 100,
        status: "open",
        sort: "fit",
        q: "react",
      }),
    );
  });

  it("clamps invalid pagination params", async () => {
    requireIngestionUser.mockResolvedValue({
      userId: "user-1",
      supabase: { mocked: true },
    });
    listGlobalJobs.mockResolvedValue({
      page: 1,
      pageSize: 100,
      total: 0,
      totalPages: 0,
      jobs: [],
    });

    const { GET } = await import("./route");
    const response = await GET(new Request("http://localhost/api/jobs?page=-4&pageSize=9999"));

    if (!response) throw new Error("Expected response");
    expect(response.status).toBe(200);
    expect(listGlobalJobs).toHaveBeenCalledWith(
      { mocked: true },
      expect.objectContaining({
        page: 1,
        pageSize: 100,
      }),
    );
  });
});
