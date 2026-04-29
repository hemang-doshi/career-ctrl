import { describe, expect, it } from "vitest";
import {
  mapAutoApplyRunRow,
  mapAutoApplyRunSummary,
  mapTailoredResumeVersionRow,
  mapTailoredResumeVersionSummary,
} from "./apply-prep-types";

describe("tailored resume row mappers", () => {
  it("maps full rows and defaults unknown statuses", () => {
    const mapped = mapTailoredResumeVersionRow({
      id: "trv-1",
      user_id: "user-1",
      application_id: "app-1",
      source_resume_id: null,
      generated_text: "Tailored text",
      status: "unknown",
      is_selected: true,
      generation_metadata: { source: "stub" },
      created_at: "2026-04-27T00:00:00.000Z",
      updated_at: "2026-04-27T00:00:00.000Z",
    });

    expect(mapped.status).toBe("drafting");
    expect(mapped.isSelected).toBe(true);
    expect(mapped.generatedText).toBe("Tailored text");
  });

  it("produces summary payload without generated text", () => {
    const summary = mapTailoredResumeVersionSummary({
      id: "trv-2",
      user_id: "user-1",
      application_id: "app-1",
      source_resume_id: "resume-1",
      generated_text: "A long body",
      status: "ready",
      is_selected: false,
      generation_metadata: {},
      created_at: "2026-04-27T00:00:00.000Z",
      updated_at: "2026-04-27T00:00:00.000Z",
    });

    expect(summary).not.toHaveProperty("generatedText");
    expect(summary.status).toBe("ready");
  });
});

describe("auto apply run row mappers", () => {
  it("maps run rows and defaults unknown statuses", () => {
    const mapped = mapAutoApplyRunRow({
      id: "run-1",
      user_id: "user-1",
      application_id: "app-1",
      tailored_resume_version_id: "trv-1",
      status: "invalid",
      error: null,
      run_metadata: { mode: "stub" },
      created_at: "2026-04-27T00:00:00.000Z",
      updated_at: "2026-04-27T00:00:00.000Z",
    });

    expect(mapped.status).toBe("drafting");
    expect(mapped.runMetadata).toEqual({ mode: "stub" });
  });

  it("produces summary payload without run metadata", () => {
    const summary = mapAutoApplyRunSummary({
      id: "run-2",
      user_id: "user-1",
      application_id: "app-1",
      tailored_resume_version_id: "trv-2",
      status: "awaiting_approval",
      error: "",
      created_at: "2026-04-27T00:00:00.000Z",
      updated_at: "2026-04-27T00:00:00.000Z",
    });

    expect(summary).not.toHaveProperty("runMetadata");
    expect(summary.status).toBe("awaiting_approval");
  });
});
