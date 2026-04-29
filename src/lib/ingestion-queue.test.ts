import { describe, expect, it } from "vitest";
import { validateManualCaptureInput } from "./ingestion-queue";

describe("manual ingestion queue validation", () => {
  it("rejects missing and non-http URLs", () => {
    expect(() => validateManualCaptureInput({ userId: "user-1", url: "" })).toThrow(
      "url is required",
    );
    expect(() => validateManualCaptureInput({ userId: "user-1", url: "file:///etc/passwd" })).toThrow(
      "Only http and https URLs are supported.",
    );
  });

  it("normalizes valid manual capture input", () => {
    expect(
      validateManualCaptureInput({
        userId: "user-1",
        url: " https://example.com/job ",
        pageText: " pasted ",
      }),
    ).toEqual({
      userId: "user-1",
      url: "https://example.com/job",
      pageText: "pasted",
      jobDescription: undefined,
    });
  });
});
