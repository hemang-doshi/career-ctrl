import type { Application, CaptureDraft } from "./career-data";

export type CaptureInboxGroup =
  | "all"
  | "needs_review"
  | "duplicates"
  | "blocked"
  | "low_confidence"
  | "forms_generic";

export type ConfidenceTone = "success" | "warning" | "destructive" | "muted" | "info";

export function averageConfidence(confidence?: Record<string, number> | null) {
  const values = Object.values(confidence ?? {}).filter((value) => Number.isFinite(value));
  if (values.length === 0) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function includesAny(values: string[] | undefined, patterns: RegExp[]) {
  const haystack = (values ?? []).join(" ").toLowerCase();
  return patterns.some((pattern) => pattern.test(haystack));
}

export function getCaptureConfidenceLabel(input: {
  confidence?: number | null;
  reviewReasons?: string[];
  warnings?: string[];
  fetchStatus?: string | null;
  sourceType?: string | null;
}): {
  label: string;
  tone: ConfidenceTone;
  description: string;
} {
  const reviewReasons = input.reviewReasons ?? [];
  const warnings = input.warnings ?? [];
  const sourceType = input.sourceType ?? "";

  if (input.fetchStatus === "failed" || includesAny(warnings, [/blocked|403|failed|timed out/])) {
    return {
      label: "Page blocked",
      tone: "destructive",
      description: "The source page did not provide enough readable job text.",
    };
  }

  if (includesAny(reviewReasons, [/duplicate/])) {
    return {
      label: "Possible duplicate",
      tone: "warning",
      description: "This capture appears to match a role already in your tracker.",
    };
  }

  if (sourceType === "form" || includesAny(reviewReasons, [/generic|form/])) {
    return {
      label: "Form-ish",
      tone: "warning",
      description: "This looks more like an application form than a full job post.",
    };
  }

  if (includesAny(reviewReasons, [/missing title|missing company|missing basics|incomplete/])) {
    return {
      label: "Missing basics",
      tone: "warning",
      description: "Core role details need human confirmation.",
    };
  }

  if ((input.confidence ?? 0) >= 0.85 && reviewReasons.length === 0) {
    return {
      label: "Clean catch 🎯",
      tone: "success",
      description: "The extracted job signal looks strong.",
    };
  }

  if ((input.confidence ?? 0) >= 0.65) {
    return {
      label: "Looks decent",
      tone: "info",
      description: "The capture is usable, but still worth a quick scan.",
    };
  }

  return {
    label: "Needs human eyes 👀",
    tone: "warning",
    description: "The parser is not confident enough to trust this blindly.",
  };
}

export function getCaptureInboxGroup(draft: CaptureDraft): CaptureInboxGroup[] {
  const groups = new Set<CaptureInboxGroup>(["all"]);
  const confidence = averageConfidence(draft.confidence) ?? 0;
  const reasons = draft.extractionMetadata.reviewReasons;
  const warnings = draft.extractionMetadata.warnings;

  if (draft.reviewRequired || reasons.length > 0 || warnings.length > 0) groups.add("needs_review");
  if (includesAny(reasons, [/duplicate/])) groups.add("duplicates");
  if (
    draft.extractionMetadata.fetchStatus === "failed" ||
    includesAny(warnings, [/blocked|403|failed|timed out/])
  ) {
    groups.add("blocked");
  }
  if (confidence < 0.65) groups.add("low_confidence");
  if (draft.sourceType === "form" || includesAny(reasons, [/generic|form/])) {
    groups.add("forms_generic");
  }

  return Array.from(groups);
}

export function getApplicationNextAction(status: string): {
  label: string;
  description: string;
} {
  switch (status) {
    case "wishlist":
      return { label: "Review fit", description: "Check the role signal before applying." };
    case "applied":
      return { label: "Track response", description: "Watch for recruiter replies and follow-ups." };
    case "interview":
      return { label: "Prep talking points", description: "Turn the job signal into interview stories." };
    case "offer":
      return { label: "Compare offer", description: "Evaluate comp, scope, and tradeoffs." };
    case "rejected":
      return { label: "Log learning", description: "Capture what to improve next time." };
    default:
      return { label: "Open details", description: "Review the job and application notes." };
  }
}

export function getSourceDomain(sourceUrl?: string | null) {
  if (!sourceUrl) return "Unknown source";
  try {
    return new URL(sourceUrl).hostname.replace(/^www\./, "");
  } catch {
    return "Unknown source";
  }
}

export function buildTodaysQuest(input: {
  applications: Application[];
  captureDrafts: CaptureDraft[];
}): {
  headline: string;
  description: string;
  stats: Array<{ label: string; value: number | string }>;
  ctaLabel: string;
  targetView: string;
} {
  const wishlist = input.applications.filter((item) => item.status === "wishlist").length;
  const active = input.applications.filter((item) =>
    ["applied", "interview", "offer"].includes(item.status),
  ).length;
  const reviewDrafts = input.captureDrafts.filter((draft) =>
    getCaptureInboxGroup(draft).some((group) => group !== "all"),
  ).length;
  const missingResumePass = input.applications.filter((item) =>
    ["wishlist", "applied", "interview"].includes(item.status),
  ).length;

  const stats = [
    { label: "Wishlist", value: wishlist },
    { label: "Needs review", value: reviewDrafts },
    { label: "Active", value: active },
    { label: "Resume pass", value: missingResumePass },
  ];

  if (reviewDrafts > 0) {
    return {
      headline: "Today’s Quest",
      description: `Review ${reviewDrafts} captured job${reviewDrafts === 1 ? "" : "s"} before the pile grows.`,
      stats,
      ctaLabel: "Open inbox",
      targetView: "inbox",
    };
  }

  if (wishlist > 0) {
    return {
      headline: "Today’s Quest",
      description: "Pick one wishlist role and decide if it deserves a resume pass.",
      stats,
      ctaLabel: "Review tracker",
      targetView: "tracker",
    };
  }

  if (active > 0) {
    return {
      headline: "Today’s Quest",
      description: "Track active applications and prep the next follow-up.",
      stats,
      ctaLabel: "Check tracker",
      targetView: "tracker",
    };
  }

  return {
    headline: "Today’s Quest",
    description: "Your tracker is calm. Go catch some jobs.",
    stats,
    ctaLabel: "Capture a job",
    targetView: "inbox",
  };
}
