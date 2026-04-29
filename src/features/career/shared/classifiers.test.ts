import { describe, expect, it } from "vitest";
import {
  canMarkExternallySubmitted,
  classifyFit,
  classifyFreshness,
  classifySourceConfidence,
  missingSubmissionReadinessActions,
} from "./classifiers";

describe("CareerCtrl UI signal classifiers", () => {
  it("classifies opportunity fit bands for dense feed chips", () => {
    expect(classifyFit(91).label).toBe("High fit");
    expect(classifyFit(73).label).toBe("Good fit");
    expect(classifyFit(52).label).toBe("Review fit");
    expect(classifyFit(null).label).toBe("Review fit");
  });

  it("classifies freshness from fetched or posted timestamps", () => {
    const now = new Date("2026-04-29T12:00:00.000Z");

    expect(
      classifyFreshness({
        fetchedAt: "2026-04-28T12:00:00.000Z",
        now,
      }).label,
    ).toBe("Fresh");
    expect(
      classifyFreshness({
        fetchedAt: "2026-04-20T12:00:00.000Z",
        now,
      }).label,
    ).toBe("Recent");
    expect(
      classifyFreshness({
        postedAt: "2026-04-08T12:00:00.000Z",
        now,
      }).label,
    ).toBe("Aging");
    expect(
      classifyFreshness({
        fetchedAt: "2026-03-01T12:00:00.000Z",
        now,
      }).label,
    ).toBe("Stale");
  });

  it("downgrades source confidence when provenance or source quality is weak", () => {
    expect(
      classifySourceConfidence({
        sourceQuality: 0.92,
        provenanceComplete: true,
        failureCount: 0,
      }).label,
    ).toBe("Verified");
    expect(
      classifySourceConfidence({
        sourceQuality: 0.62,
        provenanceComplete: false,
        failureCount: 0,
      }).label,
    ).toBe("Mixed");
    expect(
      classifySourceConfidence({
        sourceQuality: 0.84,
        provenanceComplete: true,
        failureCount: 3,
      }).label,
    ).toBe("Low");
    expect(classifySourceConfidence({}).label).toBe("Unknown");
  });
});

describe("Apply queue readiness", () => {
  it("requires review, selected compiled resume, and external page acknowledgement", () => {
    expect(
      canMarkExternallySubmitted({
        opportunityReviewed: true,
        externalApplicationOpened: true,
        selectedResumeVersionId: "resume-1",
        selectedResumeCompileStatus: "succeeded",
      }),
    ).toBe(true);

    expect(
      canMarkExternallySubmitted({
        opportunityReviewed: true,
        externalApplicationOpened: true,
        selectedResumeVersionId: "resume-1",
        selectedResumeCompileStatus: "failed",
      }),
    ).toBe(false);

    expect(
      canMarkExternallySubmitted({
        opportunityReviewed: false,
        externalApplicationOpened: true,
        selectedResumeVersionId: "resume-1",
        selectedResumeCompileStatus: "succeeded",
      }),
    ).toBe(false);
  });

  it("returns user-facing actions for missing submission readiness", () => {
    expect(
      missingSubmissionReadinessActions({
        opportunityReviewed: false,
        externalApplicationOpened: false,
        selectedResumeVersionId: null,
        selectedResumeCompileStatus: null,
      }),
    ).toEqual([
      "Review the opportunity.",
      "Open or confirm the employer application.",
      "Select a resume version.",
    ]);

    expect(
      missingSubmissionReadinessActions({
        opportunityReviewed: true,
        externalApplicationOpened: true,
        selectedResumeVersionId: "resume-1",
        selectedResumeCompileStatus: "queued",
      }),
    ).toEqual(["Compile the selected resume PDF."]);
  });
});
