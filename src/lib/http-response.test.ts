import { describe, expect, it } from "vitest";
import { readJsonResponseSafe, resolveApiErrorMessage } from "./http-response";

describe("readJsonResponseSafe", () => {
  it("parses JSON response text", async () => {
    const response = new Response(JSON.stringify({ ok: true, value: 42 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

    const parsed = await readJsonResponseSafe<{ ok: boolean; value: number }>(response);
    expect(parsed.json).toEqual({ ok: true, value: 42 });
    expect(parsed.rawText).toContain("\"ok\":true");
  });

  it("returns null for empty response bodies", async () => {
    const response = new Response("", { status: 500 });
    const parsed = await readJsonResponseSafe(response);
    expect(parsed.json).toBeNull();
    expect(parsed.rawText).toBe("");
  });

  it("returns null for invalid JSON", async () => {
    const response = new Response("not-json", { status: 500 });
    const parsed = await readJsonResponseSafe(response);
    expect(parsed.json).toBeNull();
    expect(parsed.rawText).toBe("not-json");
  });
});

describe("resolveApiErrorMessage", () => {
  it("prefers structured error messages", () => {
    const response = new Response(null, { status: 422 });
    expect(
      resolveApiErrorMessage(response, "Resume intake failed.", { error: "Only PDF and plain text resumes are supported." }),
    ).toBe("Only PDF and plain text resumes are supported.");
  });

  it("falls back to plain text message when present", () => {
    const response = new Response(null, { status: 500 });
    expect(
      resolveApiErrorMessage(response, "Resume intake failed.", null, "Service temporarily unavailable"),
    ).toBe("Service temporarily unavailable");
  });

  it("uses fallback for HTML bodies or empty text", () => {
    const response = new Response(null, { status: 500 });
    expect(
      resolveApiErrorMessage(response, "Resume intake failed.", null, "<html>Internal Server Error</html>"),
    ).toBe("Resume intake failed. (HTTP 500)");
  });
});
