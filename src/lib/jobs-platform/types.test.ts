import { describe, expect, it } from "vitest";
import {
  mapCanonicalJobRow,
  mapConnectorInstanceRow,
  mapCrawlRunRow,
  mapCrawlTaskRow,
  mapJobCandidateRow,
  mapJobProvenanceLinkRow,
  mapUserFitOverlayRow,
  mapUserJobStateRow,
} from "./types";

describe("jobs-platform row mappers", () => {
  it("maps a canonical job row and sanitizes invalid enum values", () => {
    const mapped = mapCanonicalJobRow({
      id: "job-1",
      dedupe_key: "dedupe-1",
      canonical_url: "https://example.com/jobs/1",
      title: "Senior Platform Engineer",
      company_name: "CareerCtrl",
      location_text: "Remote - India",
      description_text: "Build shared systems.",
      summary_text: "Shared systems role",
      remote_mode: "invalid",
      employment_type: "invalid",
      compensation_json: { currency: "USD", min: 100000, max: 140000 },
      tags: ["typescript", "postgres"],
      source_quality_score: 0.92,
      active: true,
      published_at: "2026-04-28T00:00:00.000Z",
      expires_at: null,
      first_seen_at: "2026-04-28T00:00:00.000Z",
      last_seen_at: "2026-04-28T01:00:00.000Z",
      metadata_json: { origin: "fixture" },
      created_at: "2026-04-28T00:00:00.000Z",
      updated_at: "2026-04-28T01:00:00.000Z",
    });

    expect(mapped.remoteMode).toBe("unknown");
    expect(mapped.employmentType).toBe("unknown");
    expect(mapped.compensation.currency).toBe("USD");
    expect(mapped.tags).toEqual(["typescript", "postgres"]);
    expect(mapped.active).toBe(true);
  });

  it("maps a job candidate and provenance row with defaults", () => {
    const candidate = mapJobCandidateRow({
      id: "candidate-1",
      raw_artifact_id: "artifact-1",
      connector_instance_id: "connector-1",
      crawl_task_id: "task-1",
      provider: "greenhouse",
      provider_job_key: "12345",
      source_url: "https://boards.greenhouse.io/example/jobs/12345",
      canonical_url: null,
      title: "Product Engineer",
      company_name: "Example",
      location_text: null,
      description_text: "Ship product.",
      remote_mode: "remote",
      employment_type: "full_time",
      compensation_json: {},
      fingerprint: "fingerprint-1",
      parse_status: "parsed",
      parser_version: "v1",
      posted_at: null,
      metadata_json: null,
      created_at: "2026-04-28T00:00:00.000Z",
      updated_at: "2026-04-28T00:00:00.000Z",
    });
    const provenance = mapJobProvenanceLinkRow({
      id: "prov-1",
      canonical_job_id: "job-1",
      job_candidate_id: "candidate-1",
      raw_artifact_id: "artifact-1",
      connector_instance_id: "connector-1",
      provider: "greenhouse",
      provider_job_key: "12345",
      source_url: "https://boards.greenhouse.io/example/jobs/12345",
      canonical_url: null,
      observed_at: "2026-04-28T00:00:00.000Z",
      is_primary: true,
      metadata_json: { source: "boards" },
      created_at: "2026-04-28T00:00:00.000Z",
    });

    expect(candidate.parseStatus).toBe("parsed");
    expect(candidate.remoteMode).toBe("remote");
    expect(provenance.isPrimary).toBe(true);
    expect(provenance.metadata.source).toBe("boards");
  });

  it("maps connector, crawl, and user overlay rows", () => {
    const connector = mapConnectorInstanceRow({
      id: "connector-1",
      owner_user_id: "user-1",
      connector_type: "saved_search",
      auth_mode: "public",
      label: "Frontend saved search",
      config_json: { query: "frontend engineer" },
      status: "paused",
      last_heartbeat_at: null,
      created_at: "2026-04-28T00:00:00.000Z",
      updated_at: "2026-04-28T00:00:00.000Z",
    });
    const run = mapCrawlRunRow({
      id: "run-1",
      connector_instance_id: "connector-1",
      crawl_target_id: "target-1",
      trigger_mode: "scheduled",
      status: "running",
      stats_json: { fetched: 12 },
      error: null,
      started_at: "2026-04-28T00:00:00.000Z",
      completed_at: null,
      created_at: "2026-04-28T00:00:00.000Z",
      updated_at: "2026-04-28T00:00:00.000Z",
    });
    const task = mapCrawlTaskRow({
      id: "task-1",
      crawl_run_id: "run-1",
      connector_instance_id: "connector-1",
      crawl_target_id: "target-1",
      task_kind: "fetch",
      status: "queued",
      priority: 10,
      attempt_count: 0,
      available_at: "2026-04-28T00:00:00.000Z",
      locked_at: null,
      raw_artifact_id: null,
      job_candidate_id: null,
      canonical_job_id: null,
      input_json: { page: 1 },
      output_json: null,
      error: null,
      created_at: "2026-04-28T00:00:00.000Z",
      updated_at: "2026-04-28T00:00:00.000Z",
    });
    const userState = mapUserJobStateRow({
      id: "state-1",
      user_id: "user-1",
      canonical_job_id: "job-1",
      shortlist: true,
      dismissed: false,
      saved: true,
      applied_application_id: "application-1",
      notes: "Strong fit",
      last_action: "save",
      shortlisted_at: "2026-04-28T00:00:00.000Z",
      dismissed_at: null,
      saved_at: "2026-04-28T00:30:00.000Z",
      created_at: "2026-04-28T00:00:00.000Z",
      updated_at: "2026-04-28T00:30:00.000Z",
    });
    const fit = mapUserFitOverlayRow({
      id: "fit-1",
      user_id: "user-1",
      canonical_job_id: "job-1",
      fit_score: 87,
      fit_band: "strong",
      reasons: ["Role match", "Stack fit"],
      profile_snapshot_json: { targetRoles: ["Product Engineer"] },
      computed_at: "2026-04-28T00:10:00.000Z",
      metadata_json: { version: "fit-v1" },
      created_at: "2026-04-28T00:10:00.000Z",
      updated_at: "2026-04-28T00:10:00.000Z",
    });

    expect(connector.connectorType).toBe("saved_search");
    expect(run.status).toBe("running");
    expect(task.taskKind).toBe("fetch");
    expect(userState.saved).toBe(true);
    expect(fit.fitBand).toBe("strong");
  });
});
