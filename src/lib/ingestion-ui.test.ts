import { describe, expect, it } from "vitest";
import type { Application, CaptureDraft } from "./career-data";
import {
  buildTodaysQuest,
  getApplicationNextAction,
  getCaptureConfidenceLabel,
  getCaptureInboxGroup,
  getSourceDomain,
} from "./ingestion-ui";

function draft(overrides: Partial<CaptureDraft> = {}): CaptureDraft {
  return {
    id: "draft-1",
    sourceUrl: "https://jobs.lever.co/acme/frontend-engineer",
    sourceType: "lever",
    title: "Frontend Engineer",
    company: "Acme",
    location: "Remote",
    sourceExcerpt: "Acme is hiring a Frontend Engineer.",
    description: "Build dashboards.",
    confidence: { title: 0.9, company: 0.9, location: 0.7, description: 0.8 },
    extractionMetadata: {
      fetchStatus: "pasted",
      warnings: [],
      reviewReasons: [],
      responsibilities: [],
      requirements: [],
      evidence: [],
    },
    reviewRequired: true,
    ...overrides,
  };
}

describe("capture confidence labels", () => {
  it("prioritizes blocked, duplicate, generic, missing basics, and confidence labels", () => {
    expect(getCaptureConfidenceLabel({ fetchStatus: "failed" }).label).toBe("Page blocked");
    expect(getCaptureConfidenceLabel({ reviewReasons: ["possible duplicate"] }).label).toBe(
      "Possible duplicate",
    );
    expect(getCaptureConfidenceLabel({ sourceType: "form" }).label).toBe("Form-ish");
    expect(getCaptureConfidenceLabel({ reviewReasons: ["missing title"] }).label).toBe(
      "Missing basics",
    );
    expect(getCaptureConfidenceLabel({ confidence: 0.91, reviewReasons: [] }).label).toBe(
      "Clean catch 🎯",
    );
    expect(getCaptureConfidenceLabel({ confidence: 0.7 }).label).toBe("Looks decent");
    expect(getCaptureConfidenceLabel({ confidence: 0.4 }).label).toBe("Needs human eyes 👀");
  });
});

describe("capture inbox grouping", () => {
  it("derives filter groups from draft diagnostics without mutating the draft", () => {
    const groups = getCaptureInboxGroup(
      draft({
        sourceType: "form",
        confidence: { title: 0.3, company: 0.2, location: 0.1, description: 0.4 },
        extractionMetadata: {
          fetchStatus: "failed",
          warnings: ["Remote page returned HTTP 403."],
          reviewReasons: ["possible duplicate", "generic application form"],
          responsibilities: [],
          requirements: [],
          evidence: [],
        },
      }),
    );

    expect(groups).toEqual(
      expect.arrayContaining([
        "all",
        "needs_review",
        "duplicates",
        "blocked",
        "low_confidence",
        "forms_generic",
      ]),
    );
  });
});

describe("application next action", () => {
  it("returns stable action copy for application statuses", () => {
    expect(getApplicationNextAction("wishlist").label).toBe("Review fit");
    expect(getApplicationNextAction("applied").label).toBe("Track response");
    expect(getApplicationNextAction("interview").label).toBe("Prep talking points");
    expect(getApplicationNextAction("offer").label).toBe("Compare offer");
    expect(getApplicationNextAction("rejected").label).toBe("Log learning");
    expect(getApplicationNextAction("unknown").label).toBe("Open details");
  });
});

describe("today's quest", () => {
  const applications: Application[] = [
    { id: "app-1", jobId: "job-1", status: "wishlist", notes: "" },
    { id: "app-2", jobId: "job-2", status: "interview", notes: "" },
  ];

  it("prioritizes capture drafts before wishlist and active applications", () => {
    const quest = buildTodaysQuest({
      applications,
      captureDrafts: [draft()],
    });

    expect(quest.description).toContain("Review 1 captured job");
    expect(quest.targetView).toBe("inbox");
  });

  it("handles a calm empty workspace", () => {
    const quest = buildTodaysQuest({ applications: [], captureDrafts: [] });

    expect(quest.description).toContain("calm");
    expect(quest.stats.find((stat) => stat.label === "Wishlist")?.value).toBe(0);
  });
});

describe("source domains", () => {
  it("returns a readable host without www noise", () => {
    expect(getSourceDomain("https://www.linkedin.com/jobs/view/123")).toBe("linkedin.com");
    expect(getSourceDomain("not a url")).toBe("Unknown source");
  });
});
