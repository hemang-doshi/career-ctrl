import { describe, expect, it } from "vitest";
import { filterAndSortGlobalJobRecords, parseTrackerLinkState, serializeTrackerLinkState } from "./query-service";

function record(overrides?: Partial<Parameters<typeof filterAndSortGlobalJobRecords>[0][number]>) {
  return {
    canonical: {
      id: "job-1",
      dedupeKey: "url:https://example.com/jobs/1",
      canonicalUrl: "https://example.com/jobs/1",
      title: "Senior Product Engineer",
      companyName: "Acme",
      locationText: "Remote, India",
      descriptionText: "Build product systems.",
      summaryText: null,
      remoteMode: "remote" as const,
      employmentType: "full_time" as const,
      compensation: {},
      tags: [],
      sourceQualityScore: 0.77,
      active: true,
      publishedAt: null,
      expiresAt: null,
      firstSeenAt: "2026-04-28T10:00:00.000Z",
      lastSeenAt: "2026-04-28T10:00:00.000Z",
      metadata: {},
      createdAt: "2026-04-28T10:00:00.000Z",
      updatedAt: "2026-04-28T10:00:00.000Z",
    },
    overlay: null,
    fit: null,
    sourceUrl: "https://example.com/jobs/1",
    provider: "greenhouse",
    canonicalUrl: "https://example.com/jobs/1",
    tracker: {},
    ...overrides,
  };
}

describe("jobs-platform query service helpers", () => {
  it("round-trips tracker link state through notes", () => {
    const serialized = serializeTrackerLinkState({
      trackerJobId: "tracker-1",
      applicationId: "app-1",
      noteText: "keep this",
    });

    expect(parseTrackerLinkState(serialized)).toEqual({
      trackerJobId: "tracker-1",
      applicationId: "app-1",
      noteText: "keep this",
    });
  });

  it("filters overlay statuses before pagination and sorts by fit", () => {
    const input = [
      record({
        canonical: {
          ...record().canonical,
          id: "open-1",
          lastSeenAt: "2026-04-29T10:00:00.000Z",
        },
        fit: { fitScore: 62, fitBand: "medium", reasons: [], profileSnapshot: {}, computedAt: "2026-04-28T10:00:00.000Z", metadata: {}, createdAt: "2026-04-28T10:00:00.000Z", updatedAt: "2026-04-28T10:00:00.000Z", id: "fit-1", userId: "user-1", canonicalJobId: "open-1" },
      }),
      record({
        canonical: {
          ...record().canonical,
          id: "saved-1",
          sourceQualityScore: 0.8,
        },
        overlay: {
          id: "state-1",
          userId: "user-1",
          canonicalJobId: "saved-1",
          shortlist: false,
          dismissed: false,
          saved: true,
          appliedApplicationId: null,
          notes: null,
          lastAction: "save",
          shortlistedAt: null,
          dismissedAt: null,
          savedAt: "2026-04-28T11:00:00.000Z",
          createdAt: "2026-04-28T11:00:00.000Z",
          updatedAt: "2026-04-28T11:00:00.000Z",
        },
        fit: { fitScore: 90, fitBand: "strong", reasons: [], profileSnapshot: {}, computedAt: "2026-04-28T10:00:00.000Z", metadata: {}, createdAt: "2026-04-28T10:00:00.000Z", updatedAt: "2026-04-28T10:00:00.000Z", id: "fit-2", userId: "user-1", canonicalJobId: "saved-1" },
      }),
      record({
        canonical: {
          ...record().canonical,
          id: "applied-1",
        },
        tracker: {
          applicationId: "app-1",
          applicationStatus: "applied",
        },
      }),
    ];

    const saved = filterAndSortGlobalJobRecords(input, {
      userId: "user-1",
      status: "saved",
      sort: "fit",
    });
    const open = filterAndSortGlobalJobRecords(input, {
      userId: "user-1",
      status: "open",
      sort: "latest",
    });

    expect(saved.map((item) => item.canonical.id)).toEqual(["saved-1"]);
    expect(open.map((item) => item.canonical.id)).toEqual(["open-1", "saved-1"]);
  });

  it("sorts by source quality when requested", () => {
    const sorted = filterAndSortGlobalJobRecords(
      [
        record({
          canonical: { ...record().canonical, id: "low", sourceQualityScore: 0.4 },
        }),
        record({
          canonical: { ...record().canonical, id: "high", sourceQualityScore: 0.9 },
        }),
      ],
      {
        userId: "user-1",
        sort: "source_quality",
      },
    );

    expect(sorted.map((item) => item.canonical.id)).toEqual(["high", "low"]);
  });
});
