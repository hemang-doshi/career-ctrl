import { extractJobFromPage } from "./ai-adapter";
import {
  type CaptureDraft,
  type CaptureFetchStatus,
  type Job,
  buildCaptureResultFromDraft,
  captureJobFromUrl,
  parseCaptureUrl,
  withExtractionReview,
} from "./career-data";

const MAX_CAPTURE_BYTES = 900_000;
const MIN_USEFUL_TEXT_LENGTH = 180;
const FETCH_TIMEOUT_MS = 8000;

export type PageFetchResult = {
  status: CaptureFetchStatus;
  text: string;
  warnings: string[];
  fetchedTextLength?: number;
};

function stripHtml(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<(nav|header|footer|aside)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeJobPage(input: string) {
  const text = /<html|<body|<main|<section|<div/i.test(input) ? stripHtml(input) : input;
  return text
    .replace(/\b(privacy policy|cookie policy|terms of use)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchJobPageText(sourceUrl: string): Promise<PageFetchResult> {
  const url = parseCaptureUrl(sourceUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: {
        accept: "text/html, text/plain;q=0.9",
        "user-agent": "CareerCtrlJobIngest/1.0",
      },
      redirect: "follow",
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        status: "failed",
        text: "",
        warnings: [`Remote page returned HTTP ${response.status}.`],
      };
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!/text\/html|text\/plain|application\/json/i.test(contentType)) {
      return {
        status: "failed",
        text: "",
        warnings: [`Unsupported page content type: ${contentType || "unknown"}.`],
      };
    }

    const raw = await response.text();
    const bounded = raw.slice(0, MAX_CAPTURE_BYTES);
    const text = sanitizeJobPage(bounded);

    return {
      status: text.length >= MIN_USEFUL_TEXT_LENGTH ? "fetched" : "failed",
      text,
      fetchedTextLength: text.length,
      warnings:
        text.length >= MIN_USEFUL_TEXT_LENGTH
          ? []
          : ["Remote page did not contain enough readable job text."],
    };
  } catch (error) {
    return {
      status: "failed",
      text: "",
      warnings: [
        error instanceof Error && error.name === "AbortError"
          ? "Remote page fetch timed out."
          : "Remote page could not be fetched.",
      ],
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function ingestJobCapture(input: {
  url: string;
  pageText?: string;
  jobDescription?: string;
  existingJobs?: Job[];
}) {
  const parsedUrl = parseCaptureUrl(input.url);
  const pastedText = (input.pageText ?? input.jobDescription ?? "").trim();
  const fetched = pastedText
    ? ({
        status: "pasted",
        text: sanitizeJobPage(pastedText),
        fetchedTextLength: pastedText.length,
        warnings: [],
      } satisfies PageFetchResult)
    : await fetchJobPageText(parsedUrl.toString());

  const sourceText = fetched.text.length >= MIN_USEFUL_TEXT_LENGTH ? fetched.text : pastedText;
  const fetchStatus =
    fetched.status === "fetched" || fetched.status === "pasted"
      ? fetched.status
      : sourceText.length >= MIN_USEFUL_TEXT_LENGTH
        ? "pasted"
        : "failed";

  const fallback = captureJobFromUrl(parsedUrl.toString());
  let draft: CaptureDraft;

  if (sourceText.length >= MIN_USEFUL_TEXT_LENGTH) {
    draft = await extractJobFromPage(parsedUrl.toString(), sourceText, {
      fetchStatus,
      fetchedTextLength: fetched.fetchedTextLength ?? sourceText.length,
      warnings: fetched.warnings,
    });
  } else {
    draft = {
      ...fallback,
      extractionMetadata: {
        ...fallback.extractionMetadata,
        fetchStatus: "failed",
        warnings: [...fallback.extractionMetadata.warnings, ...fetched.warnings],
      },
    };
  }

  const reviewedDraft = withExtractionReview(draft);
  return buildCaptureResultFromDraft({
    draft: reviewedDraft,
    existingJobs: input.existingJobs ?? [],
  });
}
