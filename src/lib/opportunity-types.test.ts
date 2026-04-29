import { describe, expect, it } from "vitest";
import {
  mapOpportunityRow,
  mapOpportunityStatusToCardStatus,
} from "./opportunity-types";

describe("opportunity row mapper", () => {
  it("maps snake_case rows and defaults invalid enums", () => {
    const mapped = mapOpportunityRow({
      id: "opp-1",
      user_id: "user-1",
      source_id: "source-1",
      provider: "unknown",
      provider_job_id: "job-1",
      canonical_url: "https://example.com/job-1",
      source_url: "https://example.com/job-1",
      source_name: "Example feed",
      attribution_url: "https://example.com",
      title: "Platform Engineer",
      company: "Example",
      location_text: "Bengaluru",
      remote_scope: "invalid",
      india_eligible: true,
      description: "<p>Great role &amp; impact</p>",
      tags: ["<b>react</b>", 1, "typescript"],
      salary_min: 10,
      salary_max: 20,
      salary_currency: "INR",
      published_at: "2026-04-26T00:00:00.000Z",
      first_seen_at: "2026-04-26T00:00:00.000Z",
      last_seen_at: "2026-04-26T00:00:00.000Z",
      confidence_json: { title: 0.8, company: 0.7, location: 0.6, description: 0.9 },
      fit_json: { score: 82, reasons: ["Role match"] },
      status: "not-real",
      saved_job_id: null,
      saved_application_id: null,
      metadata_json: { source: "fixture" },
      created_at: "2026-04-26T00:00:00.000Z",
      updated_at: "2026-04-26T00:00:00.000Z",
    });

    expect(mapped.provider).toBe("career_page");
    expect(mapped.remoteScope).toBe("unknown");
    expect(mapped.status).toBe("review");
    expect(mapped.description).toBe("Great role & impact");
    expect(mapped.tags).toEqual(["react", "typescript"]);
    expect(mapped.fit.score).toBe(82);
  });

  it("maps review status to active for compact card display", () => {
    expect(mapOpportunityStatusToCardStatus("review")).toBe("active");
    expect(mapOpportunityStatusToCardStatus("saved")).toBe("saved");
  });
});
