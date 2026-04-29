import { describe, expect, it } from "vitest";
import type { Application } from "./career-data";
import {
  canPrepareAutoApply,
  getApplicationStageCounts,
  getTrackerAutoApplyChip,
  getTrackerResumeChip,
  sortApplicationsForTracker,
} from "./tracker-ui";

function application(overrides: Partial<Application> = {}): Application {
  return {
    id: "app-1",
    jobId: "job-1",
    status: "wishlist",
    notes: "",
    ...overrides,
  };
}

describe("tracker compact chip state", () => {
  it("maps selected resume and auto-apply statuses for compact cards", () => {
    const app = application({
      selectedTailoredResume: {
        id: "trv-1",
        userId: "user-1",
        applicationId: "app-1",
        status: "ready",
        isSelected: true,
        generationMetadata: {},
        createdAt: "2026-04-27T00:00:00.000Z",
        updatedAt: "2026-04-27T00:00:00.000Z",
      },
      latestAutoApplyRun: {
        id: "run-1",
        userId: "user-1",
        applicationId: "app-1",
        status: "awaiting_approval",
        createdAt: "2026-04-27T00:00:00.000Z",
        updatedAt: "2026-04-27T00:00:00.000Z",
      },
    });

    expect(getTrackerResumeChip(app).label).toBe("Resume selected");
    expect(getTrackerAutoApplyChip(app).label).toBe("Awaiting approval");
  });

  it("keeps auto-apply gated when no tailored version is selected", () => {
    expect(canPrepareAutoApply(undefined)).toBe(false);
    expect(
      canPrepareAutoApply({
        id: "trv-1",
        userId: "user-1",
        applicationId: "app-1",
        generatedText: "x",
        status: "ready",
        isSelected: true,
        generationMetadata: {},
        createdAt: "2026-04-27T00:00:00.000Z",
        updatedAt: "2026-04-27T00:00:00.000Z",
      }),
    ).toBe(true);
  });

  it("builds sortable stage counts for the table toolbar", () => {
    const counts = getApplicationStageCounts([
      application({ id: "app-1", status: "wishlist" }),
      application({ id: "app-2", status: "applied" }),
      application({ id: "app-3", status: "applied" }),
    ]);

    expect(counts).toEqual({
      wishlist: 1,
      applied: 2,
      interview: 0,
      offer: 0,
      rejected: 0,
    });
  });

  it("sorts tracker rows by milestone and applied date", () => {
    const sorted = sortApplicationsForTracker(
      [
        application({
          id: "app-1",
          status: "wishlist",
          appliedDate: "2026-04-20",
        }),
        application({
          id: "app-2",
          status: "interview",
          appliedDate: "2026-04-18",
          interviewDate: "2026-04-29",
        }),
        application({
          id: "app-3",
          status: "applied",
          appliedDate: "2026-04-25",
        }),
      ],
      "milestone",
    );

    expect(sorted.map((item) => item.id)).toEqual(["app-2", "app-3", "app-1"]);
  });
});
