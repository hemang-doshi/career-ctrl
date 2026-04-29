import { afterEach, describe, expect, it, vi } from "vitest";
import { buildCaptureResult, normalizeSourceUrl } from "./career-data";
import { fetchJobPageText, ingestJobCapture, sanitizeJobPage } from "./job-ingestion";

describe("job ingestion", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sanitizes page chrome and script noise", () => {
    const text = sanitizeJobPage(`
      <html><body>
        <nav>Home Jobs Privacy policy</nav>
        <script>window.secret = true</script>
        <main><h1>Senior Product Engineer</h1><p>Acme is hiring for React and TypeScript work.</p></main>
      </body></html>
    `);

    expect(text).toContain("Senior Product Engineer");
    expect(text).toContain("Acme is hiring");
    expect(text).not.toContain("window.secret");
    expect(text).not.toContain("Home Jobs");
  });

  it("returns fetch failure warnings for unsupported content", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { headers: { "content-type": "application/pdf" } })),
    );

    const result = await fetchJobPageText("https://example.com/job");

    expect(result.status).toBe("failed");
    expect(result.warnings[0]).toContain("Unsupported page content type");
  });

  it("falls back to pasted text when remote content cannot be fetched", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 403 })));
    vi.stubEnv("GEMINI_API_KEY", "");

    const result = await ingestJobCapture({
      url: "https://jobs.lever.co/acme/senior-product-engineer",
      jobDescription:
        "Acme is hiring a Senior Product Engineer in Remote. This role builds React, TypeScript, Next.js, Supabase, analytics workflows, APIs, accessibility systems, and dashboard experiences for recruiting operations.",
      existingJobs: [],
    });

    expect(result.outcome).toBe("auto_created");
    expect(result.draft.extractionMetadata.fetchStatus).toBe("pasted");
    expect(result.draft.reviewRequired).toBe(false);
  });

  it("keeps weak URL-only captures in review", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("blocked", { status: 403 })));

    const result = await ingestJobCapture({
      url: "https://example.com/jobs/123",
      existingJobs: [],
    });

    expect(result.outcome).toBe("needs_review");
    expect(result.draft.extractionMetadata.reviewReasons.length).toBeGreaterThan(0);
  });
});

describe("capture result metadata", () => {
  it("detects duplicate captures by normalized URL while preserving review", () => {
    const result = buildCaptureResult({
      sourceUrl: "https://jobs.lever.co/acme/senior-product-engineer?utm_source=x",
      jobDescription:
        "Acme is hiring a Senior Product Engineer. React TypeScript Next.js Supabase dashboard APIs accessibility and analytics workflows.",
      existingJobs: [
        {
          id: "job-existing",
          title: "Senior Product Engineer",
          company: "Acme",
          location: "Remote",
          sourceUrl: "https://jobs.lever.co/acme/senior-product-engineer",
          description: "Existing role",
          confidence: {},
        },
      ],
    });

    expect(normalizeSourceUrl(result.draft.sourceUrl)).toBe(
      "https://jobs.lever.co/acme/senior-product-engineer",
    );
    expect(result.outcome).toBe("duplicate");
    expect(result.draft.reviewRequired).toBe(true);
  });
});
