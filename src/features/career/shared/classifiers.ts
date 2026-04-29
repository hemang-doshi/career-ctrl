export type SignalTone = "success" | "action" | "warning" | "danger" | "muted" | "info";

export type SignalClassification = {
  label: string;
  tone: SignalTone;
};

export type CompileStatus =
  | "idle"
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "stale";

export type SubmissionReadiness = {
  opportunityReviewed: boolean;
  externalApplicationOpened: boolean;
  selectedResumeVersionId?: string | null;
  selectedResumeCompileStatus?: CompileStatus | null;
};

export function classifyFit(score: number | null | undefined): SignalClassification {
  if (typeof score !== "number") return { label: "Review fit", tone: "warning" };
  if (score >= 85) return { label: "High fit", tone: "success" };
  if (score >= 70) return { label: "Good fit", tone: "action" };
  return { label: "Review fit", tone: "warning" };
}

export function classifyFreshness({
  fetchedAt,
  postedAt,
  now = new Date(),
}: {
  fetchedAt?: string | null;
  postedAt?: string | null;
  now?: Date;
}): SignalClassification {
  const sourceDate = parseDate(fetchedAt) ?? parseDate(postedAt);
  if (!sourceDate) return { label: "Stale", tone: "warning" };

  const ageInDays = Math.floor((now.getTime() - sourceDate.getTime()) / 86_400_000);
  if (ageInDays <= 3) return { label: "Fresh", tone: "success" };
  if (ageInDays <= 14) return { label: "Recent", tone: "info" };
  if (ageInDays <= 30) return { label: "Aging", tone: "warning" };
  return { label: "Stale", tone: "muted" };
}

export function classifySourceConfidence({
  sourceQuality,
  provenanceComplete,
  failureCount,
}: {
  sourceQuality?: number | null;
  provenanceComplete?: boolean | null;
  failureCount?: number | null;
}): SignalClassification {
  if (typeof sourceQuality !== "number") return { label: "Unknown", tone: "muted" };
  if ((failureCount ?? 0) > 0 || sourceQuality < 0.45) {
    return { label: "Low", tone: "danger" };
  }
  if (sourceQuality >= 0.8 && provenanceComplete) {
    return { label: "Verified", tone: "success" };
  }
  return { label: "Mixed", tone: "info" };
}

export function canMarkExternallySubmitted(readiness: SubmissionReadiness) {
  return Boolean(
    readiness.opportunityReviewed &&
      readiness.externalApplicationOpened &&
      readiness.selectedResumeVersionId &&
      readiness.selectedResumeCompileStatus === "succeeded",
  );
}

export function missingSubmissionReadinessActions(readiness: SubmissionReadiness) {
  const actions: string[] = [];
  if (!readiness.opportunityReviewed) actions.push("Review the opportunity.");
  if (!readiness.externalApplicationOpened) {
    actions.push("Open or confirm the employer application.");
  }
  if (!readiness.selectedResumeVersionId) {
    actions.push("Select a resume version.");
  } else if (readiness.selectedResumeCompileStatus !== "succeeded") {
    actions.push("Compile the selected resume PDF.");
  }
  return actions;
}

function parseDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
