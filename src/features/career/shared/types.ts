import type { CompileStatus } from "./classifiers";

export type CareerModule = "opportunities" | "apply" | "resume" | "health";

export type ApiErrorPayload = {
  code?: string;
  message: string;
  details?: unknown;
};

export type ApiEnvelope<T> =
  | {
      ok: true;
      data: T;
    }
  | {
      ok: false;
      error: ApiErrorPayload;
    };

export type OpportunityState =
  | "open"
  | "saved"
  | "dismissed"
  | "apply_prep"
  | "submitted"
  | "interview"
  | "offer"
  | "rejected"
  | "closed"
  | "withdrawn"
  | "no_response";

export type SourceType = "aggregator" | "ats" | "company_feed" | "manual" | "unknown";

export type OpportunitySource = {
  id?: string;
  name: string;
  type: SourceType;
  quality?: number | null;
  confidenceScore?: number | null;
  failureCount?: number | null;
  lastSuccessAt?: string | null;
};

export type OpportunitySummary = {
  id: string;
  title: string;
  company: string;
  location?: string | null;
  workplaceType?: string | null;
  compensation?: string | null;
  postedAt?: string | null;
  fetchedAt?: string | null;
  fitScore?: number | null;
  tags?: string[];
  source: OpportunitySource;
  sourceQuality?: number | null;
  provenanceComplete?: boolean | null;
  userState?: OpportunityState | null;
  applyUrl?: string | null;
  descriptionPreview?: string | null;
};

export type OpportunityDetail = OpportunitySummary & {
  description?: string | null;
  requirements?: string[];
  seniority?: string | null;
  provenance?: Array<{
    sourceName: string;
    connectorType: SourceType;
    fetchedAt?: string | null;
    sourceQuality?: number | null;
    failureCount?: number | null;
  }>;
};

export type OpportunityFilters = {
  search: string;
  source: string;
  freshness: "fresh" | "7d" | "30d" | "all";
  state: "open" | "saved" | "dismissed" | "apply_prep";
  sort: "recommended" | "freshest" | "source_quality";
  cursor?: string | null;
  limit: number;
};

export type OpportunityPage = {
  items: OpportunitySummary[];
  nextCursor?: string | null;
  previousCursor?: string | null;
  totalEstimate?: number | null;
  activeCount?: number | null;
  sources?: Array<{ id: string; name: string; type: SourceType }>;
};

export type Checklist = {
  opportunityReviewed: boolean;
  resumeSelected: boolean;
  compiledPdfReady: boolean;
  externalApplicationOpened: boolean;
  coverNotePrepared?: boolean;
  contactNoted?: boolean;
};

export type ApplyQueueItem = {
  applicationId: string;
  opportunity: OpportunitySummary;
  state: OpportunityState;
  selectedResumeVersionId?: string | null;
  selectedResumeVersionName?: string | null;
  selectedResumeCompileStatus?: CompileStatus | null;
  checklist: Checklist;
  updatedAt?: string | null;
  outcome?: OpportunityState | null;
  notes?: string | null;
};

export type ApplyQueue = {
  items: ApplyQueueItem[];
  counts?: Partial<Record<OpportunityState, number>>;
};

export type ResumeVersionKind = "base" | "tailored" | "generated";

export type CompileArtifact = {
  id: string;
  status: CompileStatus;
  pdfUrl?: string | null;
  errorSummary?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type ResumeVersion = {
  id: string;
  name: string;
  kind: ResumeVersionKind;
  targetRole?: string | null;
  targetCompany?: string | null;
  notes?: string | null;
  texSource: string;
  updatedAt?: string | null;
  selectedDefault?: boolean;
  latestCompile?: CompileArtifact | null;
  attachedApplicationIds?: string[];
};

export type ResumeVersionPage = {
  items: ResumeVersion[];
};

export type SourceMetric = {
  id: string;
  name: string;
  type: SourceType;
  fetchedCount: number;
  acceptedCount: number;
  duplicateCount: number;
  staleCount: number;
  failureCount: number;
  lastSuccessAt?: string | null;
  quality?: number | null;
};

export type CorpusHealth = {
  activeOpportunities: number;
  freshOpportunities: number;
  failedSources: number;
  lastSuccessAt?: string | null;
  queueDepth?: number | null;
  status: "healthy" | "degraded" | "failing" | "not_provisioned";
  sources: SourceMetric[];
};

export type Loadable<T> =
  | { status: "idle" | "loading" }
  | { status: "success"; data: T }
  | { status: "error"; message: string };
