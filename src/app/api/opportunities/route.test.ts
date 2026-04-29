import { beforeEach, describe, expect, it, vi } from "vitest";

const requireIngestionUser = vi.fn();
const listOpportunities = vi.fn();
const jsonError = vi.fn((message: string, status: number) =>
  Response.json({ error: message }, { status }),
);

vi.mock("../ingestion/_helpers", () => ({
  requireIngestionUser: (...args: unknown[]) => requireIngestionUser(...args),
  jsonError: (...args: unknown[]) => jsonError(...args),
}));

vi.mock("@/lib/opportunity-ingestion", () => ({
  listOpportunities: (...args: unknown[]) => listOpportunities(...args),
}));

describe("GET /api/opportunities", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns paginated opportunities with hasMore metadata", async () => {
    requireIngestionUser.mockResolvedValue({
      userId: "user-1",
      supabase: { mocked: true },
    });
    listOpportunities.mockResolvedValue({
      page: 2,
      pageSize: 40,
      total: 95,
      hasMore: true,
      opportunities: [{ id: "opp-41" }],
    });

    const { GET } = await import("./route");
    const response = await GET(
      new Request("http://localhost/api/opportunities?page=2&pageSize=40&sort=latest"),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      page: 2,
      pageSize: 40,
      total: 95,
      hasMore: true,
      opportunities: [{ id: "opp-41" }],
    });
    expect(listOpportunities).toHaveBeenCalledWith(
      { mocked: true },
      expect.objectContaining({
        userId: "user-1",
        page: 2,
        pageSize: 40,
        sort: "latest",
      }),
    );
  });

  it("maps loader failures through jsonError", async () => {
    requireIngestionUser.mockResolvedValue({
      userId: "user-1",
      supabase: { mocked: true },
    });
    listOpportunities.mockRejectedValue(new Error("boom"));

    const { GET } = await import("./route");
    const response = await GET(new Request("http://localhost/api/opportunities"));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "boom" });
  });

  it("clamps invalid paging params before delegating", async () => {
    requireIngestionUser.mockResolvedValue({
      userId: "user-1",
      supabase: { mocked: true },
    });
    listOpportunities.mockResolvedValue({
      page: 1,
      pageSize: 120,
      total: 0,
      hasMore: false,
      opportunities: [],
    });

    const { GET } = await import("./route");
    const response = await GET(
      new Request("http://localhost/api/opportunities?page=-5&pageSize=9999&sort=latest"),
    );

    expect(response.status).toBe(200);
    expect(listOpportunities).toHaveBeenCalledWith(
      { mocked: true },
      expect.objectContaining({
        page: 1,
        pageSize: 120,
      }),
    );
  });
});
