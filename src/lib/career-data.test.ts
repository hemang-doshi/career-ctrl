import { describe, expect, it } from "vitest";
import {
  analyzeResumeAgainstJob,
  applications,
  captureJobFromUrl,
  moveApplication,
} from "./career-data";

describe("captureJobFromUrl", () => {
  it("extracts confident job metadata from ATS URLs", () => {
    const draft = captureJobFromUrl(
      "https://boards.greenhouse.io/openai/jobs/1234567?gh_jid=1234567",
    );

    expect(draft.company).toBe("Openai");
    expect(draft.sourceType).toBe("greenhouse");
    expect(draft.confidence.company).toBeGreaterThanOrEqual(0.8);
    expect(draft.reviewRequired).toBe(true);
  });

  it("keeps low-structure form URLs as reviewable drafts", () => {
    const draft = captureJobFromUrl(
      "https://docs.google.com/forms/d/e/example/viewform",
    );

    expect(draft.sourceType).toBe("form");
    expect(draft.title).toBe("Imported application form");
    expect(draft.confidence.company).toBeLessThan(0.5);
    expect(draft.reviewRequired).toBe(true);
  });
});

describe("moveApplication", () => {
  it("returns a new list with only the selected application status changed", () => {
    const moved = moveApplication(applications, "app-1", "interview");

    expect(moved).not.toBe(applications);
    expect(moved.find((application) => application.id === "app-1")?.status).toBe(
      "interview",
    );
    expect(moved.find((application) => application.id === "app-2")?.status).toBe(
      applications.find((application) => application.id === "app-2")?.status,
    );
  });
});

describe("analyzeResumeAgainstJob", () => {
  it("scores overlap and reports missing job keywords", () => {
    const analysis = analyzeResumeAgainstJob({
      resumeText:
        "React TypeScript Supabase dashboard with CRM workflows and analytics.",
      jobDescription:
        "We need React TypeScript Next.js Supabase Postgres AI resume parsing.",
    });

    expect(analysis.matchScore).toBeGreaterThan(40);
    expect(analysis.missingKeywords).toContain("postgres");
    expect(analysis.suggestions.length).toBeGreaterThan(0);
  });
});
