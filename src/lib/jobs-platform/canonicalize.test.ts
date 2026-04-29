import { describe, expect, it } from "vitest";
import {
  buildCanonicalJobUpsert,
  buildJobProvenanceRecord,
  deriveCanonicalDedupeKey,
} from "./canonicalize";
import type { JobCandidate } from "./types";

const NOW = "2026-04-28T10:00:00.000Z";

function candidate(overrides: Partial<JobCandidate> & Pick<JobCandidate, "id" | "sourceUrl">): JobCandidate {
  return {
    id: overrides.id,
    rawArtifactId: overrides.rawArtifactId ?? `artifact-${overrides.id}`,
    connectorInstanceId: overrides.connectorInstanceId ?? "connector-1",
    crawlTaskId: overrides.crawlTaskId ?? "task-1",
    provider: overrides.provider ?? "greenhouse",
    providerJobKey: overrides.providerJobKey ?? "job-1",
    sourceUrl: overrides.sourceUrl,
    canonicalUrl: overrides.canonicalUrl ?? overrides.sourceUrl,
    title: overrides.title ?? "Senior Product Engineer",
    companyName: overrides.companyName ?? "Acme",
    locationText: overrides.locationText ?? "Remote, India",
    descriptionText:
      overrides.descriptionText ??
      "Build product-facing systems with React, TypeScript, and Postgres.",
    remoteMode: overrides.remoteMode ?? "remote",
    employmentType: overrides.employmentType ?? "full_time",
    compensation: overrides.compensation ?? {},
    fingerprint: overrides.fingerprint ?? "fingerprint-1",
    parseStatus: overrides.parseStatus ?? "parsed",
    parserVersion: overrides.parserVersion ?? "test-v1",
    postedAt: overrides.postedAt ?? NOW,
    metadata: overrides.metadata ?? {},
    createdAt: overrides.createdAt ?? NOW,
    updatedAt: overrides.updatedAt ?? NOW,
  };
}

describe("jobs-platform canonicalization", () => {
  it("uses canonical URLs first when deriving dedupe keys", () => {
    const dedupeKey = deriveCanonicalDedupeKey(
      candidate({
        id: "candidate-1",
        sourceUrl: "https://boards.greenhouse.io/acme/jobs/123?gh_jid=123",
        canonicalUrl: "https://jobs.acme.com/roles/senior-product-engineer",
      }),
    );

    expect(dedupeKey).toBe("url:https://jobs.acme.com/roles/senior-product-engineer");
  });

  it("falls back to normalized company-title-location fingerprints when URLs differ", () => {
    const left = candidate({
      id: "candidate-1",
      sourceUrl: "https://boards.greenhouse.io/acme/jobs/123",
      canonicalUrl: null,
    });
    const right = candidate({
      id: "candidate-2",
      provider: "lever",
      providerJobKey: "abc123",
      sourceUrl: "https://jobs.lever.co/acme/abc123",
      canonicalUrl: null,
    });

    expect(deriveCanonicalDedupeKey(left)).toBe(deriveCanonicalDedupeKey(right));
  });

  it("merges candidate freshness and provenance into the canonical record payload", () => {
    const jobCandidate = candidate({
      id: "candidate-1",
      sourceUrl: "https://boards.greenhouse.io/acme/jobs/123",
      metadata: { tags: ["React", "TypeScript"] },
    });

    const upsert = buildCanonicalJobUpsert(jobCandidate, { now: NOW });
    const provenance = buildJobProvenanceRecord(jobCandidate, "canonical-1", { now: NOW });

    expect(upsert.dedupe_key).toContain("url:");
    expect(upsert.last_seen_at).toBe(NOW);
    expect(upsert.source_quality_score).toBeGreaterThan(0);
    expect(provenance.canonical_job_id).toBe("canonical-1");
    expect(provenance.job_candidate_id).toBe("candidate-1");
    expect(provenance.is_primary).toBe(true);
  });
});
