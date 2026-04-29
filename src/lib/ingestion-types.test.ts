import { describe, expect, it } from "vitest";
import {
  mapIngestionRunRow,
  mapIngestionTaskRow,
  mapJobSourceRow,
  mapRawJobDocumentRow,
} from "./ingestion-types";

describe("ingestion row mappers", () => {
  it("maps job source rows to camelCase records", () => {
    expect(
      mapJobSourceRow({
        id: "source-1",
        user_id: "user-1",
        type: "manual",
        label: "Manual captures",
        config_json: { origin: "inbox" },
        enabled: true,
        last_run_at: null,
        created_at: "2026-04-26T00:00:00Z",
        updated_at: "2026-04-26T00:00:00Z",
      }),
    ).toEqual({
      id: "source-1",
      userId: "user-1",
      type: "manual",
      label: "Manual captures",
      config: { origin: "inbox" },
      enabled: true,
      lastRunAt: null,
      createdAt: "2026-04-26T00:00:00Z",
      updatedAt: "2026-04-26T00:00:00Z",
    });
  });

  it("keeps new source types instead of downgrading to manual", () => {
    expect(
      mapJobSourceRow({
        id: "source-2",
        user_id: "user-1",
        type: "public_api",
        label: "Adzuna",
        config_json: {},
        enabled: true,
        last_run_at: null,
        created_at: "2026-04-26T00:00:00Z",
        updated_at: "2026-04-26T00:00:00Z",
      }).type,
    ).toBe("public_api");
  });

  it("maps runs, tasks, and raw documents", () => {
    expect(
      mapIngestionRunRow({
        id: "run-1",
        user_id: "user-1",
        source_id: "source-1",
        status: "completed",
        started_at: "2026-04-26T00:00:00Z",
        completed_at: "2026-04-26T00:01:00Z",
        stats_json: { completed: 1 },
        error: null,
        created_at: "2026-04-26T00:00:00Z",
        updated_at: "2026-04-26T00:01:00Z",
      }).stats,
    ).toEqual({ completed: 1 });

    expect(
      mapIngestionTaskRow({
        id: "task-1",
        user_id: "user-1",
        run_id: "run-1",
        source_id: null,
        url: "https://example.com/job",
        status: "failed",
        attempts: 2,
        error: "Nope",
        locked_at: null,
        result_job_id: null,
        result_draft_id: "draft-1",
        metadata_json: { fetchStatus: "failed" },
        created_at: "2026-04-26T00:00:00Z",
        updated_at: "2026-04-26T00:01:00Z",
      }).resultDraftId,
    ).toBe("draft-1");

    expect(
      mapRawJobDocumentRow({
        id: "raw-1",
        user_id: "user-1",
        task_id: "task-1",
        source_url: "https://example.com/job",
        raw_text: "Job text",
        raw_html_storage_path: null,
        content_hash: "hash",
        fetched_at: "2026-04-26T00:00:00Z",
        metadata_json: {},
        created_at: "2026-04-26T00:00:00Z",
      }).rawText,
    ).toBe("Job text");
  });
});
