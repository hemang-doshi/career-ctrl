import { describe, expect, it } from "vitest";
import type { Opportunity } from "./opportunity-types";
import {
  mergeOpportunityPage,
  prependUnseenOpportunities,
  resolveSelectedOpportunityId,
  shouldRunQuietRefresh,
} from "./opportunities-ui";

function opportunity(id: string, overrides: Partial<Opportunity> = {}): Opportunity {
  return {
    id,
    userId: "user-1",
    provider: "remotive",
    sourceUrl: `https://example.com/jobs/${id}`,
    title: `Role ${id}`,
    company: "Acme",
    locationText: "Remote",
    remoteScope: "global_remote",
    indiaEligible: true,
    description: `Description for ${id}`,
    tags: [],
    firstSeenAt: "2026-04-27T00:00:00.000Z",
    lastSeenAt: "2026-04-27T00:00:00.000Z",
    confidence: {
      title: 0.9,
      company: 0.9,
      location: 0.9,
      description: 0.9,
      overall: 0.9,
    },
    fit: {
      score: 0.8,
      reasons: [],
    },
    status: "active",
    metadata: {},
    createdAt: "2026-04-27T00:00:00.000Z",
    updatedAt: "2026-04-27T00:00:00.000Z",
    ...overrides,
  };
}

describe("mergeOpportunityPage", () => {
  it("replaces page one and appends later pages without duplicating ids", () => {
    const pageOne = [opportunity("opp-1"), opportunity("opp-2")];
    const laterPage = [opportunity("opp-2"), opportunity("opp-3"), opportunity("opp-4")];

    expect(mergeOpportunityPage([], pageOne, 1).map((item) => item.id)).toEqual([
      "opp-1",
      "opp-2",
    ]);
    expect(mergeOpportunityPage(pageOne, laterPage, 2).map((item) => item.id)).toEqual([
      "opp-1",
      "opp-2",
      "opp-3",
      "opp-4",
    ]);
  });
});

describe("prependUnseenOpportunities", () => {
  it("prepends only new opportunities from refreshed page one", () => {
    const current = [opportunity("opp-2"), opportunity("opp-3")];
    const refreshedPageOne = [opportunity("opp-1"), opportunity("opp-2"), opportunity("opp-4")];

    expect(prependUnseenOpportunities(current, refreshedPageOne).map((item) => item.id)).toEqual([
      "opp-1",
      "opp-4",
      "opp-2",
      "opp-3",
    ]);
  });
});

describe("shouldRunQuietRefresh", () => {
  it("throttles refreshes inside the minimum interval", () => {
    const now = Date.parse("2026-04-27T12:10:00.000Z");
    const tenMinutes = 10 * 60 * 1000;

    expect(shouldRunQuietRefresh(undefined, now, tenMinutes)).toBe(true);
    expect(shouldRunQuietRefresh("2026-04-27T12:05:01.000Z", now, tenMinutes)).toBe(
      false,
    );
    expect(shouldRunQuietRefresh("2026-04-27T11:59:59.000Z", now, tenMinutes)).toBe(
      true,
    );
  });
});

describe("resolveSelectedOpportunityId", () => {
  it("preserves an existing selection and falls back to the first row otherwise", () => {
    const items = [opportunity("opp-1"), opportunity("opp-2")];

    expect(resolveSelectedOpportunityId(items, "opp-2")).toBe("opp-2");
    expect(resolveSelectedOpportunityId(items, "opp-x")).toBe("opp-1");
    expect(resolveSelectedOpportunityId([], "opp-x")).toBe("");
  });
});
