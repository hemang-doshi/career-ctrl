import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

describe("POST /api/capture", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("rejects missing URL", async () => {
    const response = await POST(
      new Request("http://localhost/api/capture", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "url is required" });
  });

  it("rejects non-http URLs", async () => {
    const response = await POST(
      new Request("http://localhost/api/capture", {
        method: "POST",
        body: JSON.stringify({ url: "file:///etc/passwd" }),
      }),
    );

    expect(response.status).toBe(400);
  });

  it("auto-creates high-confidence pasted captures", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");

    const response = await POST(
      new Request("http://localhost/api/capture", {
        method: "POST",
        body: JSON.stringify({
          url: "https://jobs.lever.co/acme/senior-product-engineer",
          jobDescription:
            "Acme is hiring a Senior Product Engineer in Remote. This role builds React, TypeScript, Next.js, Supabase, analytics workflows, APIs, accessibility systems, and dashboard experiences for recruiting operations.",
          existingJobs: [],
        }),
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.outcome).toBe("auto_created");
    expect(body.draft.extractionMetadata.fetchStatus).toBe("pasted");
  });

  it("keeps fetch failures in review when no useful text is available", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("blocked", { status: 403 })));

    const response = await POST(
      new Request("http://localhost/api/capture", {
        method: "POST",
        body: JSON.stringify({
          url: "https://example.com/jobs/123",
          existingJobs: [],
        }),
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.outcome).toBe("needs_review");
    expect(body.draft.extractionMetadata.fetchStatus).toBe("failed");
  });
});
