import { describe, expect, it } from "vitest";
import { parseArtifactToCandidate } from "./parser";

describe("jobs-platform parser", () => {
  it("parses overlapping Greenhouse and Lever postings into equivalent normalized candidates", () => {
    const greenhouse = parseArtifactToCandidate({
      rawArtifactId: "artifact-greenhouse",
      connectorInstanceId: "connector-greenhouse",
      provider: "greenhouse",
      parserVersion: "test-v1",
      rawText: JSON.stringify({
        absolute_url: "https://boards.greenhouse.io/acme/jobs/123?gh_jid=123",
        title: "Senior Product Engineer",
        location: { name: "Remote - India" },
        content:
          "<p>Build product-facing systems with React, TypeScript, and Postgres.</p><p>Full-time role.</p>",
        metadata: [{ name: "Team", value: "Engineering" }],
      }),
      metadata: {
        companyName: "Acme",
        sourceIdentifier: "gh:123",
      },
    });

    const lever = parseArtifactToCandidate({
      rawArtifactId: "artifact-lever",
      connectorInstanceId: "connector-lever",
      provider: "lever",
      parserVersion: "test-v1",
      rawText: JSON.stringify({
        hostedUrl: "https://jobs.lever.co/acme/abc123?lever-source=careers",
        text: "Senior Product Engineer",
        categories: {
          location: "Remote, India",
          commitment: "Full-time",
          team: "Engineering",
        },
        descriptionPlain:
          "Build product-facing systems with React, TypeScript, and Postgres.",
        company: "Acme",
      }),
      metadata: {
        sourceIdentifier: "lever:abc123",
      },
    });

    expect(greenhouse.title).toBe("Senior Product Engineer");
    expect(lever.title).toBe("Senior Product Engineer");
    expect(greenhouse.companyName).toBe("Acme");
    expect(lever.companyName).toBe("Acme");
    expect(greenhouse.remoteMode).toBe("remote");
    expect(lever.remoteMode).toBe("remote");
    expect(greenhouse.employmentType).toBe("full_time");
    expect(lever.employmentType).toBe("full_time");
    expect(greenhouse.fingerprint).toBe(lever.fingerprint);
  });

  it("returns a failed parse payload when artifact content is unusable", () => {
    const candidate = parseArtifactToCandidate({
      rawArtifactId: "artifact-invalid",
      connectorInstanceId: "connector-invalid",
      provider: "company_page",
      parserVersion: "test-v1",
      rawText: "",
      metadata: {},
    });

    expect(candidate.parseStatus).toBe("failed");
    expect(candidate.title).toBe("Unknown role");
    expect(candidate.companyName).toBe("Unknown company");
    expect(candidate.metadata.parseWarnings).toEqual(
      expect.arrayContaining(["Artifact content was empty."]),
    );
  });
});
