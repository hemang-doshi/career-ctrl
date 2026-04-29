import { describe, expect, it } from "vitest";
import { normalizeExternalJobUrl } from "./external-url";

describe("normalizeExternalJobUrl", () => {
  it("accepts canonical absolute HTTPS URLs", () => {
    expect(normalizeExternalJobUrl("https://example.com/jobs/123?source=careerctrl#apply")).toBe(
      "https://example.com/jobs/123?source=careerctrl#apply",
    );
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "//example.com/jobs/123",
    "notaurl",
    "java\nscript:alert(1)",
    " https://example.com/jobs/123",
    "https://example.com/jobs/123 ",
    "https:\\example.com\\jobs\\123",
    "http://example.com/jobs/123",
    "ftp://example.com/jobs/123",
  ])("rejects unsafe URL value %s", (value) => {
    expect(normalizeExternalJobUrl(value)).toBeNull();
  });
});
