import type {
  ApiEnvelope,
  ApplyQueue,
  Checklist,
  CompileArtifact,
  CorpusHealth,
  OpportunityDetail,
  OpportunityFilters,
  OpportunityPage,
  ResumeVersion,
  ResumeVersionPage,
} from "./types";

export class CareerApiError extends Error {
  readonly code?: string;
  readonly status?: number;

  constructor(message: string, options: { code?: string; status?: number } = {}) {
    super(message);
    this.name = "CareerApiError";
    this.code = options.code;
    this.status = options.status;
  }
}

export function defaultOpportunityFilters(): OpportunityFilters {
  return {
    search: "",
    source: "all",
    freshness: "fresh",
    state: "open",
    sort: "recommended",
    cursor: null,
    limit: 25,
  };
}

export async function fetchOpportunities(filters: OpportunityFilters) {
  const params = new URLSearchParams();
  params.set("limit", String(filters.limit));
  params.set("freshness", filters.freshness);
  params.set("state", filters.state);
  params.set("sort", filters.sort);
  if (filters.search.trim()) params.set("search", filters.search.trim());
  if (filters.source !== "all") params.set("source", filters.source);
  if (filters.cursor) params.set("cursor", filters.cursor);

  return fetchJson<OpportunityPage>(`/api/opportunities?${params.toString()}`);
}

export async function fetchOpportunityDetail(id: string) {
  return fetchJson<OpportunityDetail>(`/api/opportunities/${encodeURIComponent(id)}`);
}

export async function saveOpportunity(id: string) {
  return postEmpty(`/api/opportunities/${encodeURIComponent(id)}/save`);
}

export async function dismissOpportunity(id: string) {
  return postEmpty(`/api/opportunities/${encodeURIComponent(id)}/dismiss`);
}

export async function startApplyPrep(id: string) {
  return postEmpty(`/api/opportunities/${encodeURIComponent(id)}/apply-prep`);
}

export async function fetchApplyQueue() {
  return fetchJson<ApplyQueue>("/api/apply-queue");
}

export async function updateApplicationChecklist(applicationId: string, checklist: Partial<Checklist>) {
  return fetchJson<{ applicationId: string }>(`/api/applications/${applicationId}`, {
    method: "PATCH",
    body: JSON.stringify({ checklist }),
  });
}

export async function markApplicationSubmitted(applicationId: string) {
  return postEmpty(`/api/applications/${applicationId}/mark-submitted`);
}

export async function fetchResumeVersions() {
  return fetchJson<ResumeVersionPage>("/api/resume-versions");
}

export async function createResumeVersion(input: Partial<ResumeVersion>) {
  return fetchJson<ResumeVersion>("/api/resume-versions", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateResumeVersion(id: string, input: Partial<ResumeVersion>) {
  return fetchJson<ResumeVersion>(`/api/resume-versions/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function compileResumeVersion(id: string) {
  return fetchJson<CompileArtifact>(`/api/resume-versions/${encodeURIComponent(id)}/compile`, {
    method: "POST",
  });
}

export async function selectResumeForApplication(applicationId: string, resumeVersionId: string) {
  return fetchJson<{ applicationId: string; resumeVersionId: string }>(
    `/api/applications/${applicationId}`,
    {
      method: "PATCH",
      body: JSON.stringify({ selectedResumeVersionId: resumeVersionId }),
    },
  );
}

export async function fetchCorpusHealth() {
  return fetchJson<CorpusHealth>("/api/ingestion/health");
}

async function postEmpty(path: string) {
  return fetchJson<{ ok: true }>(path, { method: "POST" });
}

async function fetchJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });

  const contentType = response.headers.get("content-type");
  const isJson = contentType?.includes("application/json");
  const payload = isJson ? ((await response.json()) as ApiEnvelope<T> | T) : null;

  if (!response.ok) {
    const message =
      isApiEnvelope<T>(payload) && !payload.ok
        ? payload.error.message
        : apiStatusMessage(path, response.status);
    const code = isApiEnvelope<T>(payload) && !payload.ok ? payload.error.code : undefined;
    throw new CareerApiError(message, { code, status: response.status });
  }

  if (isApiEnvelope<T>(payload)) {
    if (payload.ok) return payload.data;
    throw new CareerApiError(payload.error.message, { code: payload.error.code });
  }

  if (payload) return payload as T;
  throw new CareerApiError(apiStatusMessage(path, response.status), { status: response.status });
}

function apiStatusMessage(path: string, status: number) {
  if (status === 401) return "Sign in is required before this workspace data can load.";
  if (status === 403) return "Your session is not authorized for this workspace data.";
  if (status === 404) {
    return `The CareerCtrl API contract is not available yet: ${path}`;
  }
  return `CareerCtrl could not load ${path}. HTTP ${status}.`;
}

function isApiEnvelope<T>(payload: unknown): payload is ApiEnvelope<T> {
  return typeof payload === "object" && payload !== null && "ok" in payload;
}
