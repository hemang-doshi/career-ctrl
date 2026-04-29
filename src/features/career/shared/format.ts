import type { OpportunityState, SourceType } from "./types";

const stateLabels: Record<OpportunityState, string> = {
  open: "Open",
  saved: "Saved",
  dismissed: "Dismissed",
  apply_prep: "In prep",
  submitted: "Submitted",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
  closed: "Closed",
  withdrawn: "Withdrawn",
  no_response: "No response",
};

const sourceTypeLabels: Record<SourceType, string> = {
  aggregator: "Aggregator",
  ats: "ATS",
  company_feed: "Company feed",
  manual: "Manual",
  unknown: "Unknown",
};

export function formatDateTime(value: string | null | undefined) {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";

  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatRelativeAge(value: string | null | undefined) {
  if (!value) return "No timestamp";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No timestamp";

  const diffMs = Date.now() - date.getTime();
  const days = Math.max(0, Math.floor(diffMs / 86_400_000));
  if (days === 0) return "Today";
  if (days === 1) return "1 day ago";
  return `${days} days ago`;
}

export function formatPercent(value: number | null | undefined) {
  if (typeof value !== "number") return "Unknown";
  return `${Math.round(value * 100)}%`;
}

export function stateLabel(state: OpportunityState | null | undefined) {
  return state ? stateLabels[state] : "Open";
}

export function sourceTypeLabel(type: SourceType | null | undefined) {
  return sourceTypeLabels[type ?? "unknown"];
}
