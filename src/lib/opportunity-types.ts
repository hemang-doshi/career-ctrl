import {
  sanitizeOpportunityTags,
  sanitizeOpportunityText,
} from "./opportunity-parsing";

export type OpportunityStatus = "active" | "review" | "saved" | "dismissed" | "expired";

export type OpportunityRemoteScope =
  | "india"
  | "india_remote"
  | "apac_remote"
  | "global_remote"
  | "unknown";

export type OpportunityProvider =
  | "adzuna"
  | "remotive"
  | "jobicy"
  | "greenhouse"
  | "lever"
  | "career_page";

export type OpportunityFit = {
  score: number;
  reasons: string[];
};

export type OpportunityConfidence = {
  title: number;
  company: number;
  location: number;
  description: number;
  overall: number;
};

export interface Opportunity {
  id: string;
  userId: string;
  sourceId?: string | null;
  provider: OpportunityProvider;
  providerJobId?: string | null;
  canonicalUrl?: string | null;
  sourceUrl: string;
  sourceName?: string | null;
  attributionUrl?: string | null;
  title: string;
  company: string;
  locationText?: string | null;
  remoteScope: OpportunityRemoteScope;
  indiaEligible: boolean;
  description: string;
  tags: string[];
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  publishedAt?: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  confidence: OpportunityConfidence;
  fit: OpportunityFit;
  status: OpportunityStatus;
  savedJobId?: string | null;
  savedApplicationId?: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export type OpportunityRow = {
  id: string;
  user_id: string;
  source_id: string | null;
  provider: string;
  provider_job_id: string | null;
  canonical_url: string | null;
  source_url: string;
  source_name: string | null;
  attribution_url: string | null;
  title: string;
  company: string;
  location_text: string | null;
  remote_scope: string;
  india_eligible: boolean;
  description: string | null;
  tags: unknown;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  published_at: string | null;
  first_seen_at: string;
  last_seen_at: string;
  confidence_json: unknown;
  fit_json: unknown;
  status: string;
  saved_job_id: string | null;
  saved_application_id: string | null;
  metadata_json: unknown;
  created_at: string;
  updated_at: string;
};

export type OpportunityCardStatus = Exclude<OpportunityStatus, "review"> | "active";

const providers = new Set<OpportunityProvider>([
  "adzuna",
  "remotive",
  "jobicy",
  "greenhouse",
  "lever",
  "career_page",
]);
const statuses = new Set<OpportunityStatus>(["active", "review", "saved", "dismissed", "expired"]);
const scopes = new Set<OpportunityRemoteScope>([
  "india",
  "india_remote",
  "apac_remote",
  "global_remote",
  "unknown",
]);

function objectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function listStrings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

function confidenceFrom(value: unknown): OpportunityConfidence {
  const record = objectRecord(value);
  const title = typeof record.title === "number" ? record.title : 0.45;
  const company = typeof record.company === "number" ? record.company : 0.45;
  const location = typeof record.location === "number" ? record.location : 0.4;
  const description = typeof record.description === "number" ? record.description : 0.5;
  const overall =
    typeof record.overall === "number"
      ? record.overall
      : Math.round(((title + company + location + description) / 4) * 1000) / 1000;
  return { title, company, location, description, overall };
}

function fitFrom(value: unknown): OpportunityFit {
  const record = objectRecord(value);
  return {
    score: typeof record.score === "number" ? record.score : 0,
    reasons: listStrings(record.reasons),
  };
}

export function mapOpportunityRow(row: OpportunityRow): Opportunity {
  return {
    id: row.id,
    userId: row.user_id,
    sourceId: row.source_id,
    provider: providers.has(row.provider as OpportunityProvider)
      ? (row.provider as OpportunityProvider)
      : "career_page",
    providerJobId: row.provider_job_id,
    canonicalUrl: row.canonical_url,
    sourceUrl: row.source_url,
    sourceName: row.source_name,
    attributionUrl: row.attribution_url,
    title: row.title,
    company: row.company,
    locationText: row.location_text,
    remoteScope: scopes.has(row.remote_scope as OpportunityRemoteScope)
      ? (row.remote_scope as OpportunityRemoteScope)
      : "unknown",
    indiaEligible: row.india_eligible,
    description: sanitizeOpportunityText(row.description ?? ""),
    tags: sanitizeOpportunityTags(listStrings(row.tags)),
    salaryMin: row.salary_min,
    salaryMax: row.salary_max,
    salaryCurrency: row.salary_currency,
    publishedAt: row.published_at,
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
    confidence: confidenceFrom(row.confidence_json),
    fit: fitFrom(row.fit_json),
    status: statuses.has(row.status as OpportunityStatus) ? (row.status as OpportunityStatus) : "review",
    savedJobId: row.saved_job_id,
    savedApplicationId: row.saved_application_id,
    metadata: objectRecord(row.metadata_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapOpportunityStatusToCardStatus(status: OpportunityStatus): OpportunityCardStatus {
  return status === "review" ? "active" : status;
}
