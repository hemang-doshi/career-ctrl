import { describe, expect, it } from "vitest";
import {
  MAX_RESUME_UPLOAD_BYTES,
  assertResumeFileSupported,
  assertResumeRequestSupported,
  parseResumeContentLengthHeader,
} from "./resume-parse";

describe("resume parse upload guards", () => {
  it("accepts bounded plain text and PDF files", () => {
    expect(() =>
      assertResumeRequestSupported({
        contentType: "multipart/form-data; boundary=abc",
        contentLength: MAX_RESUME_UPLOAD_BYTES,
      }),
    ).not.toThrow();
    expect(() =>
      assertResumeFileSupported(
        new File(["hello"], "resume.txt", { type: "text/plain" }),
      ),
    ).not.toThrow();
    expect(() =>
      assertResumeFileSupported(
        new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "resume.pdf", {
          type: "application/pdf",
        }),
      ),
    ).not.toThrow();
  });

  it("rejects unsupported request and file content types", () => {
    let requestError: unknown;
    try {
      assertResumeRequestSupported({
        contentType: "application/json",
        contentLength: 20,
      });
    } catch (caught) {
      requestError = caught;
    }
    expect(requestError).toMatchObject({ status: 415, code: "unsupported_resume_upload" });

    let fileError: unknown;
    try {
      assertResumeFileSupported(
        new File(["hello"], "resume.html", { type: "text/html" }),
      );
    } catch (caught) {
      fileError = caught;
    }
    expect(fileError).toMatchObject({ status: 415, code: "unsupported_resume_file_type" });
  });

  it("rejects oversized uploads before parser payload reads", () => {
    let requestError: unknown;
    try {
      assertResumeRequestSupported({
        contentType: "multipart/form-data; boundary=abc",
        contentLength: MAX_RESUME_UPLOAD_BYTES + 1,
      });
    } catch (caught) {
      requestError = caught;
    }
    expect(requestError).toMatchObject({ status: 413, code: "resume_upload_too_large" });

    let fileError: unknown;
    try {
      assertResumeFileSupported(
        new File([new Uint8Array(MAX_RESUME_UPLOAD_BYTES + 1)], "resume.pdf", {
          type: "application/pdf",
        }),
      );
    } catch (caught) {
      fileError = caught;
    }
    expect(fileError).toMatchObject({ status: 413, code: "resume_upload_too_large" });
  });

  it("requires a valid content length before multipart parsing", () => {
    for (const contentLength of [null, Number.NaN, Number.POSITIVE_INFINITY]) {
      let requestError: unknown;
      try {
        assertResumeRequestSupported({
          contentType: "multipart/form-data; boundary=abc",
          contentLength,
        });
      } catch (caught) {
        requestError = caught;
      }
      expect(requestError).toMatchObject({
        status: 411,
        code: "resume_upload_length_required",
      });
    }
  });

  it("parses only decimal Content-Length header values", () => {
    expect(parseResumeContentLengthHeader("123")).toBe(123);
    expect(parseResumeContentLengthHeader(null)).toBeNull();
    expect(parseResumeContentLengthHeader("")).toBeNull();
    expect(parseResumeContentLengthHeader("1e2")).toBeNull();
    expect(parseResumeContentLengthHeader("-1")).toBeNull();
    expect(parseResumeContentLengthHeader("12.5")).toBeNull();
    expect(parseResumeContentLengthHeader(" 12")).toBeNull();
  });
});
