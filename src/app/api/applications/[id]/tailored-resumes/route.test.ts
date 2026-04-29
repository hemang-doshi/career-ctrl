import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireIngestionUser: vi.fn(),
  jsonError: vi.fn((error: string, status: number) => Response.json({ error }, { status })),
  listTailoredResumeVersions: vi.fn(),
  createTailoredResumeVersion: vi.fn(),
  selectTailoredResumeVersion: vi.fn(),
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
  listTailoredResumeVersions: mocks.listTailoredResumeVersions,
  createTailoredResumeVersion: mocks.createTailoredResumeVersion,
  selectTailoredResumeVersion: mocks.selectTailoredResumeVersion,
}));

function auth() {
  return { supabase: { mocked: true }, userId: "user-1" };
}

describe("/api/applications/[id]/tailored-resumes routes", () => {
  beforeEach(() => {
    mocks.jsonError.mockImplementation((error: string, status: number) =>
      Response.json({ error }, { status }),
    );
    mocks.requireIngestionUser.mockResolvedValue(auth());
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it("lists tailored resume versions", async () => {
    mocks.listTailoredResumeVersions.mockResolvedValue([{ id: "trv-1", status: "ready" }]);

    const { GET } = await import("./route");
    const response = (await GET(new Request("http://localhost"), {
      params: Promise.resolve({ id: "app-1" }),
    })) as Response;

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      versions: [{ id: "trv-1", status: "ready" }],
    });
  });

  it("creates a tailored resume version", async () => {
    mocks.createTailoredResumeVersion.mockResolvedValue({ id: "trv-2", status: "ready" });

    const { POST } = await import("./route");
    const response = (await POST(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ selectAfterCreate: true }),
      }),
      {
        params: Promise.resolve({ id: "app-1" }),
      },
    )) as Response;

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      version: { id: "trv-2", status: "ready" },
    });
  });

  it("selects a tailored resume version", async () => {
    mocks.selectTailoredResumeVersion.mockResolvedValue({ id: "trv-3", isSelected: true });

    const { POST } = await import("./[versionId]/select/route");
    const response = (await POST(new Request("http://localhost", { method: "POST" }), {
      params: Promise.resolve({ id: "app-1", versionId: "trv-3" }),
    })) as Response;

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      version: { id: "trv-3", isSelected: true },
    });
  });

  it("returns an actionable migration error when tailored resume creation storage is missing", async () => {
    mocks.createTailoredResumeVersion.mockRejectedValue(
      new Error(
        "Tailored resume storage is unavailable because the tailored_resume_versions table is missing. Apply supabase/migrations/0008_tailored_resumes_auto_apply_runs.sql and rerun the migration.",
      ),
    );

    const { POST } = await import("./route");
    const response = (await POST(new Request("http://localhost", { method: "POST" }), {
      params: Promise.resolve({ id: "app-1" }),
    })) as Response;

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error:
        "Tailored resume storage is unavailable because the tailored_resume_versions table is missing. Apply supabase/migrations/0008_tailored_resumes_auto_apply_runs.sql and rerun the migration.",
    });
  });

  it("returns an actionable migration error when tailored resume selection storage is missing", async () => {
    mocks.selectTailoredResumeVersion.mockRejectedValue(
      new Error(
        "Tailored resume storage is unavailable because the tailored_resume_versions table is missing. Apply supabase/migrations/0008_tailored_resumes_auto_apply_runs.sql and rerun the migration.",
      ),
    );

    const { POST } = await import("./[versionId]/select/route");
    const response = (await POST(new Request("http://localhost", { method: "POST" }), {
      params: Promise.resolve({ id: "app-1", versionId: "trv-3" }),
    })) as Response;

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error:
        "Tailored resume storage is unavailable because the tailored_resume_versions table is missing. Apply supabase/migrations/0008_tailored_resumes_auto_apply_runs.sql and rerun the migration.",
    });
  });

  it("returns 400 when application id is missing", async () => {
    const { GET } = await import("./route");
    const response = (await GET(new Request("http://localhost"), {
      params: Promise.resolve({ id: "" }),
    })) as Response;

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "application id is required",
    });
  });
});
