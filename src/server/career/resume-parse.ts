import { ApiRequestError } from "../api";

export const MAX_RESUME_UPLOAD_BYTES = 2 * 1024 * 1024;

const SUPPORTED_FILE_TYPES = new Set(["text/plain", "application/pdf"]);

export function parseResumeContentLengthHeader(value: string | null) {
  if (!value || !/^(0|[1-9][0-9]*)$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function assertResumeRequestSupported(input: {
  contentType: string | null;
  contentLength: number | null;
}) {
  const contentType = input.contentType?.toLowerCase() ?? "";
  if (!contentType.startsWith("multipart/form-data")) {
    throw new ApiRequestError("Resume parsing requires a multipart form upload.", {
      code: "unsupported_resume_upload",
      status: 415,
    });
  }

  if (
    typeof input.contentLength !== "number" ||
    !Number.isFinite(input.contentLength) ||
    !Number.isInteger(input.contentLength) ||
    input.contentLength < 0
  ) {
    throw new ApiRequestError("Resume parsing requires a valid Content-Length header.", {
      code: "resume_upload_length_required",
      status: 411,
    });
  }

  if (input.contentLength > MAX_RESUME_UPLOAD_BYTES) {
    throwResumeTooLarge();
  }
}

export function assertResumeFileSupported(file: File) {
  if (!SUPPORTED_FILE_TYPES.has(file.type)) {
    throw new ApiRequestError("Only PDF and plain text resumes are supported.", {
      code: "unsupported_resume_file_type",
      status: 415,
    });
  }

  if (file.size > MAX_RESUME_UPLOAD_BYTES) {
    throwResumeTooLarge();
  }
}

function throwResumeTooLarge(): never {
  throw new ApiRequestError("Resume uploads must be 2 MB or smaller.", {
    code: "resume_upload_too_large",
    status: 413,
    details: { maxBytes: MAX_RESUME_UPLOAD_BYTES },
  });
}
