import type { SupabaseClient } from "@supabase/supabase-js";
import { extractJobFromPage } from "./ai-adapter";
import { normalizeOnboardingProfile, type OnboardingProfile } from "./career-data";
import { ingestJobCapture } from "./job-ingestion";
import {
  type Opportunity,
  type OpportunityConfidence,
  type OpportunityFit,
  type OpportunityProvider,
  type OpportunityRemoteScope,
  type OpportunityRow,
  type OpportunityStatus,
  mapOpportunityRow,
} from "./opportunity-types";
import {
  sanitizeOpportunityTags,
  sanitizeOpportunityText,
  scoreOpportunityCoreFields,
  shouldAttemptOpportunityRepair,
  type OpportunityCoreFieldScore,
} from "./opportunity-parsing";

const MAX_RESULTS_PER_SOURCE = 40;
const AUTO_SAVE_CONFIDENCE_THRESHOLD = 0.5;
const MAX_AI_REPAIRS_PER_SOURCE = 5;

const INDIA_TOKENS = [
  "india",
  "bengaluru",
  "bangalore",
  "mumbai",
  "pune",
  "hyderabad",
  "chennai",
  "gurgaon",
  "noida",
  "delhi",
  "kolkata",
  "ahmedabad",
];

type JobSourceRow = {
  id: string;
  user_id: string;
  type: string;
  label: string;
  config_json: unknown;
  enabled: boolean;
  last_run_at: string | null;
};

type IngestionRunRow = { id: string };
type IngestionTaskRow = { id: string };

type OnboardingProfileRow = {
  target_roles: string[] | null;
  work_modes: string[] | null;
  locations: string[] | null;
  top_skills: string[] | null;
  dealbreakers: string[] | null;
};

type JobRow = {
  id: string;
  title: string;
  company: string;
  source_url: string | null;
};

type ApplicationRow = {
  id: string;
  job_id: string;
};

type OpportunitySourceConfig = {
  provider?: OpportunityProvider;
  query?: string;
  boardToken?: string;
  site?: string;
  url?: string;
};

export type OpportunityRefreshRun = {
  sourceId: string;
  sourceLabel: string;
  provider: OpportunityProvider;
  fetched: number;
  inserted: number;
  updated: number;
  autoSaved: number;
  status: "completed" | "failed";
  error?: string;
  runId?: string;
  taskId?: string;
};

export type OpportunityRefreshSummary = {
  sourceCount: number;
  fetched: number;
  inserted: number;
  updated: number;
  autoSaved: number;
  runs: OpportunityRefreshRun[];
};

type Candidate = {
  provider: OpportunityProvider;
  providerJobId?: string;
  sourceUrl: string;
  canonicalUrl?: string;
  sourceName?: string;
  attributionUrl?: string;
  title: string;
  company: string;
  locationText?: string;
  description: string;
  tags: string[];
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  publishedAt?: string;
  remoteScope: OpportunityRemoteScope;
  indiaEligible: boolean;
  confidence: OpportunityConfidence;
  metadata: Record<string, unknown>;
};

type CandidatePipelineResult = {
  candidate: Candidate;
  coreFieldScore: OpportunityCoreFieldScore;
  repairAttempted: boolean;
  repairApplied: boolean;
};

type ExistingOpportunityLite = {
  id: string;
  provider: OpportunityProvider;
  providerJobId?: string | null;
  canonicalUrl?: string | null;
  status: OpportunityStatus;
  savedJobId?: string | null;
  savedApplicationId?: string | null;
};

type SaveResult = {
  saved: boolean;
  opportunity: Opportunity;
  jobId?: string;
  applicationId?: string;
};

type ListOpportunitiesInput = {
  userId: string;
  q?: string;
  status?: OpportunityStatus;
  sourceId?: string;
  saved?: boolean;
  sort?: "latest" | "fit" | "confidence";
  page?: number;
  pageSize?: number;
};

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
}

function sanitizeText(input: string, maxLength?: number) {
  return sanitizeOpportunityText(input, { maxLength });
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function normalizeUrl(rawUrl: string) {
  try {
    const url = new URL(rawUrl);
    if (!["http:", "https:"].includes(url.protocol)) return undefined;
    const removableKeys = ["gh_jid", "lever-source", "ref", "source"];
    for (const key of Array.from(url.searchParams.keys())) {
      if (key.startsWith("utm_") || removableKeys.includes(key)) {
        url.searchParams.delete(key);
      }
    }
    url.hash = "";
    url.pathname = url.pathname.replace(/\/+$/, "");
    return url.toString().replace(/\?$/, "");
  } catch {
    return undefined;
  }
}

function classifyRemoteScope(locationText: string, description: string): OpportunityRemoteScope {
  const haystack = `${locationText} ${description}`.toLowerCase();
  const hasRemote = /\bremote\b/.test(haystack);
  const hasIndia = INDIA_TOKENS.some((token) => haystack.includes(token));
  const hasApac = /\b(apac|asia|asian timezone)\b/.test(haystack);
  const hasWorldwide = /\b(worldwide|global|anywhere)\b/.test(haystack);

  if (hasIndia && hasRemote) return "india_remote";
  if (hasIndia) return "india";
  if (hasRemote && hasApac) return "apac_remote";
  if (hasRemote && hasWorldwide) return "global_remote";
  if (hasRemote) return "global_remote";
  return "unknown";
}

function isIndiaEligible(scope: OpportunityRemoteScope) {
  return scope === "india" || scope === "india_remote" || scope === "apac_remote" || scope === "global_remote";
}

function estimateConfidence({
  title,
  company,
  locationText,
  description,
  indiaEligible,
}: {
  title: string;
  company: string;
  locationText: string;
  description: string;
  indiaEligible: boolean;
}): OpportunityConfidence {
  const titleScore = title.length >= 5 ? 0.82 : 0.45;
  const companyScore = company.length >= 2 ? 0.8 : 0.42;
  const locationScore = locationText.length > 0 ? (indiaEligible ? 0.74 : 0.58) : 0.4;
  const descriptionScore =
    description.length >= 420 ? 0.87 : description.length >= 180 ? 0.72 : description.length >= 100 ? 0.55 : 0.38;
  const overall = Math.round(((titleScore + companyScore + locationScore + descriptionScore) / 4) * 1000) / 1000;
  return {
    title: titleScore,
    company: companyScore,
    location: locationScore,
    description: descriptionScore,
    overall,
  };
}

function sanitizeCandidate(candidate: Candidate): Candidate {
  return {
    ...candidate,
    sourceUrl: sanitizeText(candidate.sourceUrl, 1000),
    canonicalUrl: candidate.canonicalUrl ? sanitizeText(candidate.canonicalUrl, 1000) : undefined,
    sourceName: candidate.sourceName ? sanitizeText(candidate.sourceName, 120) : undefined,
    attributionUrl: candidate.attributionUrl ? sanitizeText(candidate.attributionUrl, 1000) : undefined,
    title: sanitizeText(candidate.title, 220),
    company: sanitizeText(candidate.company, 220),
    locationText: candidate.locationText ? sanitizeText(candidate.locationText, 220) : undefined,
    description: sanitizeText(candidate.description, 18000),
    tags: sanitizeOpportunityTags(candidate.tags),
  };
}

async function attemptAiRepair(candidate: Candidate): Promise<Candidate> {
  const pageText = [candidate.title, candidate.company, candidate.locationText ?? "", candidate.description]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 14000);
  const extracted = await extractJobFromPage(candidate.sourceUrl, pageText, {
    fetchStatus: "fallback",
    warnings: ["Structured parser detected weak core fields; attempted targeted repair."],
    fetchedTextLength: pageText.length,
  });

  const repairedTitle = sanitizeText(extracted.title, 220);
  const repairedCompany = sanitizeText(extracted.company, 220);
  const repairedLocation = sanitizeText(extracted.location, 220);
  const repairedDescription = sanitizeText(extracted.description, 18000);

  const nextTitle = candidate.title.length >= 4 ? candidate.title : repairedTitle || candidate.title;
  const nextCompany = candidate.company.length >= 2 ? candidate.company : repairedCompany || candidate.company;
  const nextLocation = candidate.locationText?.trim()
    ? candidate.locationText
    : repairedLocation || candidate.locationText;
  const nextDescription =
    candidate.description.length >= 90
      ? candidate.description
      : repairedDescription || candidate.description;

  const nextTags = sanitizeOpportunityTags([
    ...candidate.tags,
    ...extracted.extractionMetadata.requirements,
  ]);

  return {
    ...candidate,
    title: nextTitle,
    company: nextCompany,
    locationText: nextLocation,
    description: nextDescription,
    tags: nextTags,
    metadata: {
      ...candidate.metadata,
      repairReviewReasons: extracted.extractionMetadata.reviewReasons,
      repairWarnings: extracted.extractionMetadata.warnings,
    },
  };
}

async function runCandidatePipeline(
  rawCandidate: Candidate,
  options: {
    allowAiRepair: boolean;
  },
): Promise<CandidatePipelineResult> {
  const sanitized = sanitizeCandidate(rawCandidate);
  const initialScore = scoreOpportunityCoreFields({
    title: sanitized.title,
    company: sanitized.company,
    sourceUrl: sanitized.sourceUrl,
    description: sanitized.description,
    tags: sanitized.tags,
  });

  let candidate = sanitized;
  let repairAttempted = false;
  let repairApplied = false;

  if (options.allowAiRepair && shouldAttemptOpportunityRepair(initialScore)) {
    repairAttempted = true;
    const repaired = sanitizeCandidate(await attemptAiRepair(sanitized));
    const repairedScore = scoreOpportunityCoreFields({
      title: repaired.title,
      company: repaired.company,
      sourceUrl: repaired.sourceUrl,
      description: repaired.description,
      tags: repaired.tags,
    });

    if (repairedScore.overall >= initialScore.overall) {
      candidate = repaired;
      repairApplied = true;
    }
  }

  const remoteScope = classifyRemoteScope(candidate.locationText ?? "", candidate.description);
  const indiaEligible = isIndiaEligible(remoteScope);
  const finalScore = scoreOpportunityCoreFields({
    title: candidate.title,
    company: candidate.company,
    sourceUrl: candidate.sourceUrl,
    description: candidate.description,
    tags: candidate.tags,
  });

  const confidence = estimateConfidence({
    title: candidate.title,
    company: candidate.company,
    locationText: candidate.locationText ?? "",
    description: candidate.description,
    indiaEligible,
  });

  return {
    candidate: {
      ...candidate,
      remoteScope,
      indiaEligible,
      confidence,
      metadata: {
        ...candidate.metadata,
        parser: {
          stage: "layered-v1",
          coreFieldScore: finalScore,
          weakFields: finalScore.weakFields,
          repairAttempted,
          repairApplied,
          repairMode: process.env.GEMINI_API_KEY ? "ai" : "deterministic-fallback",
        },
      },
    },
    coreFieldScore: finalScore,
    repairAttempted,
    repairApplied,
  };
}

function splitTokens(value: string) {
  return value
    .toLowerCase()
    .split(/[^a-z0-9+.#-]+/)
    .filter(Boolean);
}

function scoreFit(candidate: Candidate, profile: OnboardingProfile): OpportunityFit {
  const titleTokens = new Set(splitTokens(candidate.title));
  const descriptionTokens = new Set(splitTokens(candidate.description));
  const reasons: string[] = [];
  let score = 35;

  for (const role of profile.targetRoles) {
    const roleTokens = splitTokens(role);
    if (roleTokens.some((token) => titleTokens.has(token))) {
      score += 14;
      reasons.push(`Role alignment: ${role}`);
      break;
    }
  }

  const skillHits = profile.topSkills.filter((skill) =>
    splitTokens(skill).some((token) => descriptionTokens.has(token)),
  );
  if (skillHits.length > 0) {
    score += Math.min(26, skillHits.length * 4);
    reasons.push(`Skills present: ${skillHits.slice(0, 4).join(", ")}`);
  }

  if (candidate.indiaEligible) {
    score += 10;
    reasons.push("Matches India or India-remote scope");
  }

  const hasDealbreaker = profile.dealbreakers.some((item) =>
    splitTokens(item).some((token) => descriptionTokens.has(token)),
  );
  if (hasDealbreaker) {
    score -= 16;
    reasons.push("Potential dealbreaker detected");
  }

  return {
    score: clamp(Math.round(score), 0, 100),
    reasons: reasons.slice(0, 4),
  };
}

function providerFromSource(source: JobSourceRow): OpportunityProvider | null {
  const config = asObject(source.config_json);
  const provider = typeof config.provider === "string" ? config.provider : "";
  if (provider === "adzuna") return "adzuna";
  if (provider === "remotive") return "remotive";
  if (provider === "jobicy") return "jobicy";
  if (provider === "greenhouse") return "greenhouse";
  if (provider === "lever") return "lever";
  if (provider === "career_page") return "career_page";

  if (source.type === "career_page") return "career_page";
  return null;
}

function sourceConfig(source: JobSourceRow): OpportunitySourceConfig {
  return asObject(source.config_json) as OpportunitySourceConfig;
}

function queryFromProfile(profile: OnboardingProfile) {
  return profile.targetRoles.slice(0, 3).join(" OR ") || "software engineer";
}

async function fetchJson(url: string) {
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "user-agent": "CareerCtrlOpportunityIngest/1.0",
    },
  });
  if (!response.ok) {
    throw new Error(`Source request failed with HTTP ${response.status}`);
  }
  return response.json();
}

async function fetchAdzunaCandidates(query: string): Promise<Candidate[]> {
  const appId = process.env.ADZUNA_APP_ID;
  const appKey = process.env.ADZUNA_APP_KEY;
  if (!appId || !appKey) return [];

  const url =
    `https://api.adzuna.com/v1/api/jobs/in/search/1?app_id=${encodeURIComponent(appId)}` +
    `&app_key=${encodeURIComponent(appKey)}` +
    `&results_per_page=${MAX_RESULTS_PER_SOURCE}` +
    `&what=${encodeURIComponent(query)}` +
    "&where=India&content-type=application/json";
  const body = (await fetchJson(url)) as {
    results?: Array<{
      id?: string;
      redirect_url?: string;
      title?: string;
      company?: { display_name?: string };
      location?: { display_name?: string };
      description?: string;
      salary_min?: number;
      salary_max?: number;
      created?: string;
      category?: { label?: string };
    }>;
  };

  const candidates: Candidate[] = [];
  for (const item of body.results ?? []) {
    const sourceUrl = normalizeUrl(item.redirect_url ?? "");
    if (!sourceUrl || !item.title || !item.company?.display_name) continue;
    const description = sanitizeText(item.description ?? "");
    const locationText = sanitizeText(item.location?.display_name ?? "India");
    const remoteScope = classifyRemoteScope(locationText, description);
    const indiaEligible = isIndiaEligible(remoteScope);
    candidates.push({
      provider: "adzuna",
      providerJobId: item.id,
      sourceUrl,
      canonicalUrl: sourceUrl,
      sourceName: "Adzuna",
      attributionUrl: "https://www.adzuna.in",
      title: sanitizeText(item.title),
      company: sanitizeText(item.company.display_name),
      locationText,
      description,
      tags: item.category?.label ? [sanitizeText(item.category.label)] : [],
      salaryMin: item.salary_min,
      salaryMax: item.salary_max,
      salaryCurrency: "INR",
      publishedAt: item.created,
      remoteScope,
      indiaEligible,
      confidence: estimateConfidence({
        title: item.title,
        company: item.company.display_name,
        locationText,
        description,
        indiaEligible,
      }),
      metadata: { source: "adzuna" },
    });
  }
  return candidates;
}

async function fetchRemotiveCandidates(query: string): Promise<Candidate[]> {
  const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}`;
  const body = (await fetchJson(url)) as {
    jobs?: Array<{
      id?: number;
      url?: string;
      title?: string;
      company_name?: string;
      candidate_required_location?: string;
      description?: string;
      tags?: string[];
      publication_date?: string;
      salary?: string;
    }>;
  };

  const candidates: Candidate[] = [];
  for (const item of (body.jobs ?? []).slice(0, MAX_RESULTS_PER_SOURCE)) {
    const sourceUrl = normalizeUrl(item.url ?? "");
    if (!sourceUrl || !item.title || !item.company_name) continue;
    const description = sanitizeText(item.description ?? "");
    const locationText = sanitizeText(item.candidate_required_location ?? "Remote");
    const remoteScope = classifyRemoteScope(locationText, description);
    const indiaEligible = isIndiaEligible(remoteScope);
    const salaryText = sanitizeText(item.salary ?? "");
    candidates.push({
      provider: "remotive",
      providerJobId: item.id ? String(item.id) : undefined,
      sourceUrl,
      canonicalUrl: sourceUrl,
      sourceName: "Remotive",
      attributionUrl: "https://remotive.com",
      title: sanitizeText(item.title),
      company: sanitizeText(item.company_name),
      locationText,
      description,
      tags: asStringList(item.tags),
      salaryCurrency: salaryText ? "USD" : undefined,
      publishedAt: item.publication_date,
      remoteScope,
      indiaEligible,
      confidence: estimateConfidence({
        title: item.title,
        company: item.company_name,
        locationText,
        description,
        indiaEligible,
      }),
      metadata: { source: "remotive", salary: salaryText },
    });
  }
  return candidates;
}

async function fetchJobicyCandidates(query: string): Promise<Candidate[]> {
  const url = `https://jobicy.com/api/v2/remote-jobs?count=${MAX_RESULTS_PER_SOURCE}&tag=${encodeURIComponent(query)}`;
  const body = (await fetchJson(url)) as {
    jobs?: Array<Record<string, unknown>>;
    data?: Array<Record<string, unknown>>;
  };
  const items = (Array.isArray(body.jobs) ? body.jobs : Array.isArray(body.data) ? body.data : []).slice(
    0,
    MAX_RESULTS_PER_SOURCE,
  );

  const candidates: Candidate[] = [];
  for (const item of items) {
    const sourceUrl = normalizeUrl(String(item.url ?? item.jobUrl ?? ""));
    const title = sanitizeText(String(item.title ?? item.jobTitle ?? ""));
    const company = sanitizeText(String(item.company ?? item.companyName ?? ""));
    if (!sourceUrl || !title || !company) continue;
    const description = sanitizeText(String(item.description ?? item.jobExcerpt ?? ""));
    const locationText = sanitizeText(String(item.location ?? item.jobGeo ?? "Remote"));
    const remoteScope = classifyRemoteScope(locationText, description);
    const indiaEligible = isIndiaEligible(remoteScope);
    candidates.push({
      provider: "jobicy",
      providerJobId: item.id ? String(item.id) : undefined,
      sourceUrl,
      canonicalUrl: sourceUrl,
      sourceName: "Jobicy",
      attributionUrl: "https://jobicy.com",
      title,
      company,
      locationText,
      description,
      tags: asStringList(item.tags ?? item.jobTags),
      publishedAt: typeof item.date === "string" ? item.date : undefined,
      remoteScope,
      indiaEligible,
      confidence: estimateConfidence({
        title,
        company,
        locationText,
        description,
        indiaEligible,
      }),
      metadata: { source: "jobicy" },
    });
  }
  return candidates;
}

async function fetchGreenhouseCandidates(boardToken: string): Promise<Candidate[]> {
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs?content=true`;
  const body = (await fetchJson(url)) as {
    jobs?: Array<{
      id?: number;
      absolute_url?: string;
      title?: string;
      location?: { name?: string };
      content?: string;
      updated_at?: string;
    }>;
  };
  const candidates: Candidate[] = [];
  for (const item of (body.jobs ?? []).slice(0, MAX_RESULTS_PER_SOURCE)) {
    const sourceUrl = normalizeUrl(item.absolute_url ?? "");
    if (!sourceUrl || !item.title) continue;
    const description = sanitizeText(item.content ?? "");
    const locationText = sanitizeText(item.location?.name ?? "");
    const remoteScope = classifyRemoteScope(locationText, description);
    const indiaEligible = isIndiaEligible(remoteScope);
    candidates.push({
      provider: "greenhouse",
      providerJobId: item.id ? String(item.id) : undefined,
      sourceUrl,
      canonicalUrl: sourceUrl,
      sourceName: `Greenhouse (${boardToken})`,
      attributionUrl: `https://boards.greenhouse.io/${boardToken}`,
      title: sanitizeText(item.title),
      company: boardToken.replace(/[-_]+/g, " "),
      locationText,
      description,
      tags: ["greenhouse"],
      publishedAt: item.updated_at,
      remoteScope,
      indiaEligible,
      confidence: estimateConfidence({
        title: item.title,
        company: boardToken,
        locationText,
        description,
        indiaEligible,
      }),
      metadata: { source: "greenhouse", boardToken },
    });
  }
  return candidates;
}

async function fetchLeverCandidates(site: string): Promise<Candidate[]> {
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(site)}?mode=json`;
  const body = (await fetchJson(url)) as Array<{
    id?: string;
    hostedUrl?: string;
    text?: string;
    categories?: { location?: string };
    descriptionPlain?: string;
    lists?: Array<{ text?: string; content?: string }>;
    createdAt?: number;
  }>;

  const candidates: Candidate[] = [];
  for (const item of (body ?? []).slice(0, MAX_RESULTS_PER_SOURCE)) {
    const sourceUrl = normalizeUrl(item.hostedUrl ?? "");
    const title = sanitizeText(item.text ?? "");
    if (!sourceUrl || !title) continue;
    const description = sanitizeText(
      [item.descriptionPlain ?? "", ...(item.lists ?? []).map((list) => list.content ?? "")]
        .join(" ")
        .slice(0, 12000),
    );
    const locationText = sanitizeText(item.categories?.location ?? "");
    const remoteScope = classifyRemoteScope(locationText, description);
    const indiaEligible = isIndiaEligible(remoteScope);
    candidates.push({
      provider: "lever",
      providerJobId: item.id,
      sourceUrl,
      canonicalUrl: sourceUrl,
      sourceName: `Lever (${site})`,
      attributionUrl: `https://jobs.lever.co/${site}`,
      title,
      company: site.replace(/[-_]+/g, " "),
      locationText,
      description,
      tags: ["lever"],
      publishedAt: item.createdAt ? new Date(item.createdAt).toISOString() : undefined,
      remoteScope,
      indiaEligible,
      confidence: estimateConfidence({
        title,
        company: site,
        locationText,
        description,
        indiaEligible,
      }),
      metadata: { source: "lever", site },
    });
  }
  return candidates;
}

async function fetchCareerPageCandidate(url: string): Promise<Candidate[]> {
  const capture = await ingestJobCapture({ url, existingJobs: [] });
  if (capture.outcome === "failed") return [];
  const locationText = sanitizeText(capture.draft.location);
  const description = sanitizeText(capture.draft.description);
  const remoteScope = classifyRemoteScope(locationText, description);
  const indiaEligible = isIndiaEligible(remoteScope);
  return [
    {
      provider: "career_page",
      providerJobId: undefined,
      sourceUrl: normalizeUrl(capture.draft.sourceUrl) ?? capture.draft.sourceUrl,
      canonicalUrl: normalizeUrl(capture.draft.sourceUrl),
      sourceName: "Career page",
      attributionUrl: normalizeUrl(capture.draft.sourceUrl),
      title: sanitizeText(capture.draft.title),
      company: sanitizeText(capture.draft.company || "Unknown company"),
      locationText,
      description,
      tags: capture.draft.extractionMetadata.requirements.slice(0, 5),
      publishedAt: undefined,
      remoteScope,
      indiaEligible,
      confidence: {
        title: capture.draft.confidence.title,
        company: capture.draft.confidence.company,
        location: capture.draft.confidence.location,
        description: capture.draft.confidence.description,
        overall:
          Math.round(
            ((capture.draft.confidence.title +
              capture.draft.confidence.company +
              capture.draft.confidence.location +
              capture.draft.confidence.description) /
              4) *
              1000,
          ) / 1000,
      },
      metadata: { source: "career_page", reviewReasons: capture.draft.extractionMetadata.reviewReasons },
    },
  ];
}

async function fetchCandidatesForSource(
  source: JobSourceRow,
  profile: OnboardingProfile,
): Promise<{ provider: OpportunityProvider; candidates: Candidate[] }> {
  const config = sourceConfig(source);
  const provider = providerFromSource(source);
  if (!provider) throw new Error(`Unsupported source provider for ${source.label}.`);

  const query = typeof config.query === "string" && config.query.trim() ? config.query : queryFromProfile(profile);
  if (provider === "adzuna") {
    return { provider, candidates: await fetchAdzunaCandidates(query) };
  }
  if (provider === "remotive") {
    return { provider, candidates: await fetchRemotiveCandidates(query) };
  }
  if (provider === "jobicy") {
    return { provider, candidates: await fetchJobicyCandidates(query) };
  }
  if (provider === "greenhouse") {
    const boardToken = typeof config.boardToken === "string" ? config.boardToken.trim() : "";
    if (!boardToken) return { provider, candidates: [] };
    return { provider, candidates: await fetchGreenhouseCandidates(boardToken) };
  }
  if (provider === "lever") {
    const site = typeof config.site === "string" ? config.site.trim() : "";
    if (!site) return { provider, candidates: [] };
    return { provider, candidates: await fetchLeverCandidates(site) };
  }
  const url = typeof config.url === "string" ? config.url.trim() : "";
  if (!url) return { provider, candidates: [] };
  return { provider, candidates: await fetchCareerPageCandidate(url) };
}

async function loadOnboardingProfile(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from("user_onboarding_profiles")
    .select("target_roles, work_modes, locations, top_skills, dealbreakers")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) {
    return normalizeOnboardingProfile();
  }

  const row = data as OnboardingProfileRow;
  return normalizeOnboardingProfile({
    targetRoles: row.target_roles ?? [],
    workModes: row.work_modes ?? [],
    locations: row.locations ?? [],
    topSkills: row.top_skills ?? [],
    dealbreakers: row.dealbreakers ?? [],
  });
}

async function ensureDefaultSources(
  supabase: SupabaseClient,
  userId: string,
  profile: OnboardingProfile,
) {
  const { data, error } = await supabase
    .from("job_sources")
    .select("id, user_id, type, label, config_json, enabled, last_run_at")
    .eq("user_id", userId);

  if (error) throw new Error(`Default source lookup failed: ${error.message}`);
  const rows = (data ?? []) as JobSourceRow[];
  const providers = new Set(
    rows
      .map((row) => sourceConfig(row).provider)
      .filter((value): value is OpportunityProvider => typeof value === "string"),
  );
  const query = queryFromProfile(profile);

  const inserts: Array<{ type: string; label: string; config_json: Record<string, unknown> }> = [];
  if (!providers.has("adzuna")) {
    inserts.push({
      type: "public_api",
      label: "Adzuna India",
      config_json: { provider: "adzuna", query },
    });
  }
  if (!providers.has("remotive")) {
    inserts.push({
      type: "remote_feed",
      label: "Remotive feed",
      config_json: { provider: "remotive", query },
    });
  }
  if (!providers.has("jobicy")) {
    inserts.push({
      type: "remote_feed",
      label: "Jobicy feed",
      config_json: { provider: "jobicy", query },
    });
  }
  if (inserts.length === 0) return;

  const { error: insertError } = await supabase.from("job_sources").insert(
    inserts.map((item) => ({
      user_id: userId,
      type: item.type,
      label: item.label,
      config_json: item.config_json,
      enabled: true,
    })),
  );

  if (insertError) {
    throw new Error(`Default opportunity sources could not be created: ${insertError.message}`);
  }
}

async function listOpportunitySources(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from("job_sources")
    .select("id, user_id, type, label, config_json, enabled, last_run_at")
    .eq("user_id", userId)
    .eq("enabled", true)
    .in("type", ["public_api", "remote_feed", "ats_company", "career_page"])
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Opportunity sources could not be loaded: ${error.message}`);
  return (data ?? []) as JobSourceRow[];
}

function createOpportunityKeys(candidate: Candidate) {
  const providerKey = candidate.providerJobId
    ? `${candidate.provider}:${candidate.providerJobId}`
    : undefined;
  const urlKey = candidate.canonicalUrl ?? candidate.sourceUrl;
  return { providerKey, urlKey };
}

async function getExistingOpportunities(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from("opportunities")
    .select("id, provider, provider_job_id, canonical_url, status, saved_job_id, saved_application_id")
    .eq("user_id", userId);

  if (error) throw new Error(`Existing opportunities could not be loaded: ${error.message}`);
  const rows = (data ?? []) as Array<{
    id: string;
    provider: string;
    provider_job_id: string | null;
    canonical_url: string | null;
    status: string;
    saved_job_id: string | null;
    saved_application_id: string | null;
  }>;

  const byProviderId = new Map<string, ExistingOpportunityLite>();
  const byCanonicalUrl = new Map<string, ExistingOpportunityLite>();

  for (const row of rows) {
    const provider = row.provider as OpportunityProvider;
    const status = row.status as OpportunityStatus;
    const entry: ExistingOpportunityLite = {
      id: row.id,
      provider,
      providerJobId: row.provider_job_id,
      canonicalUrl: row.canonical_url,
      status,
      savedJobId: row.saved_job_id,
      savedApplicationId: row.saved_application_id,
    };
    if (row.provider_job_id) {
      byProviderId.set(`${provider}:${row.provider_job_id}`, entry);
    }
    if (row.canonical_url) {
      byCanonicalUrl.set(row.canonical_url, entry);
    }
  }

  return { byProviderId, byCanonicalUrl };
}

async function getExistingJobs(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from("jobs")
    .select("id, title, company, source_url")
    .eq("user_id", userId);
  if (error) throw new Error(`Existing jobs could not be loaded: ${error.message}`);
  return (data ?? []) as JobRow[];
}

async function getExistingApplications(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from("applications")
    .select("id, job_id")
    .eq("user_id", userId);
  if (error) throw new Error(`Existing applications could not be loaded: ${error.message}`);
  return (data ?? []) as ApplicationRow[];
}

function findDuplicateJob(candidate: Candidate, jobs: JobRow[]) {
  const normalized = normalizeUrl(candidate.sourceUrl) ?? candidate.sourceUrl;
  const byUrl = jobs.find((job) => normalizeUrl(job.source_url ?? "") === normalized);
  if (byUrl) return byUrl;
  const title = candidate.title.toLowerCase();
  const company = candidate.company.toLowerCase();
  return jobs.find(
    (job) =>
      job.title.toLowerCase() === title &&
      job.company.toLowerCase() === company &&
      title.length > 0 &&
      company.length > 0,
  );
}

function sourceTypeFromProvider(provider: OpportunityProvider) {
  if (provider === "greenhouse") return "greenhouse";
  if (provider === "lever") return "lever";
  return "generic";
}

async function hydrateOpportunityById(
  supabase: SupabaseClient,
  id: string,
  userId: string,
): Promise<Opportunity> {
  const { data, error } = await supabase
    .from("opportunities")
    .select(
      "id, user_id, source_id, provider, provider_job_id, canonical_url, source_url, source_name, attribution_url, title, company, location_text, remote_scope, india_eligible, description, tags, salary_min, salary_max, salary_currency, published_at, first_seen_at, last_seen_at, confidence_json, fit_json, status, saved_job_id, saved_application_id, metadata_json, created_at, updated_at",
    )
    .eq("id", id)
    .eq("user_id", userId)
    .single();
  if (error) throw new Error(`Opportunity could not be loaded: ${error.message}`);
  return mapOpportunityRow(data as OpportunityRow);
}

async function promoteOpportunityToTracker(input: {
  supabase: SupabaseClient;
  userId: string;
  opportunityId: string;
  candidate: Candidate;
  jobs: JobRow[];
  applications: ApplicationRow[];
}): Promise<SaveResult> {
  const duplicate = findDuplicateJob(input.candidate, input.jobs);
  let jobId = duplicate?.id;
  let applicationId =
    duplicate && input.applications.find((application) => application.job_id === duplicate.id)?.id;

  if (!jobId) {
    const { data: job, error: jobError } = await input.supabase
      .from("jobs")
      .insert({
        user_id: input.userId,
        title: input.candidate.title,
        company: input.candidate.company,
        location: input.candidate.locationText ?? "",
        source_url: input.candidate.sourceUrl,
        source_type: sourceTypeFromProvider(input.candidate.provider),
        source_excerpt: input.candidate.description.slice(0, 420),
        description: input.candidate.description,
        confidence: {
          title: input.candidate.confidence.title,
          company: input.candidate.confidence.company,
          location: input.candidate.confidence.location,
          description: input.candidate.confidence.description,
        },
        extraction_metadata: {
          fetchStatus: "fetched",
          warnings: [],
          reviewReasons: [],
          responsibilities: [],
          requirements: input.candidate.tags,
          evidence: [],
        },
        opportunity_id: input.opportunityId,
      })
      .select("id, title, company, source_url")
      .single();

    if (jobError || !job) {
      throw new Error(`Opportunity could not be promoted to jobs: ${jobError?.message ?? "Unknown error"}`);
    }

    jobId = job.id as string;
    input.jobs.push({
      id: job.id as string,
      title: job.title as string,
      company: job.company as string,
      source_url: job.source_url as string,
    });
  }

  if (!applicationId && jobId) {
    const { data: app, error: appError } = await input.supabase
      .from("applications")
      .insert({
        user_id: input.userId,
        job_id: jobId,
        status: "wishlist",
        notes: "Saved from opportunities discovery.",
      })
      .select("id, job_id")
      .single();
    if (appError || !app) {
      throw new Error(
        `Opportunity could not be promoted to applications: ${appError?.message ?? "Unknown error"}`,
      );
    }
    applicationId = app.id as string;
    input.applications.push({ id: app.id as string, job_id: app.job_id as string });
  }

  const { error: updateError } = await input.supabase
    .from("opportunities")
    .update({
      status: "saved",
      saved_job_id: jobId ?? null,
      saved_application_id: applicationId ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.opportunityId)
    .eq("user_id", input.userId);

  if (updateError) {
    throw new Error(`Opportunity save status could not be updated: ${updateError.message}`);
  }

  return {
    saved: true,
    jobId,
    applicationId,
    opportunity: await hydrateOpportunityById(input.supabase, input.opportunityId, input.userId),
  };
}

function buildOpportunityPayload(candidate: Candidate, fit: OpportunityFit, sourceId: string, status: OpportunityStatus) {
  return {
    source_id: sourceId,
    provider: candidate.provider,
    provider_job_id: candidate.providerJobId ?? null,
    canonical_url: candidate.canonicalUrl ?? null,
    source_url: candidate.sourceUrl,
    source_name: candidate.sourceName ?? null,
    attribution_url: candidate.attributionUrl ?? null,
    title: sanitizeText(candidate.title, 220),
    company: sanitizeText(candidate.company, 220),
    location_text: candidate.locationText ? sanitizeText(candidate.locationText, 220) : null,
    remote_scope: candidate.remoteScope,
    india_eligible: candidate.indiaEligible,
    description: sanitizeText(candidate.description, 18000),
    tags: sanitizeOpportunityTags(candidate.tags),
    salary_min: candidate.salaryMin ?? null,
    salary_max: candidate.salaryMax ?? null,
    salary_currency: candidate.salaryCurrency ?? null,
    published_at: candidate.publishedAt ?? null,
    last_seen_at: new Date().toISOString(),
    confidence_json: candidate.confidence,
    fit_json: fit,
    status,
    metadata_json: candidate.metadata,
    updated_at: new Date().toISOString(),
  };
}

const OPPORTUNITY_LIST_SELECT =
  "id, user_id, source_id, provider, provider_job_id, canonical_url, source_url, source_name, attribution_url, title, company, location_text, remote_scope, india_eligible, description, tags, salary_min, salary_max, salary_currency, published_at, first_seen_at, last_seen_at, confidence_json, fit_json, status, saved_job_id, saved_application_id, metadata_json, created_at, updated_at";

export async function listOpportunities(supabase: SupabaseClient, input: ListOpportunitiesInput) {
  if (!input.userId.trim()) throw new Error("userId is required");

  const page = Math.max(1, input.page ?? 1);
  const pageSize = clamp(input.pageSize ?? 40, 1, 120);
  const from = (page - 1) * pageSize;
  let countQuery = supabase
    .from("opportunities")
    .select("id", { count: "exact", head: true })
    .eq("user_id", input.userId);

  if (input.status) countQuery = countQuery.eq("status", input.status);
  if (input.sourceId) countQuery = countQuery.eq("source_id", input.sourceId);
  if (typeof input.saved === "boolean") {
    countQuery = input.saved
      ? countQuery.not("saved_job_id", "is", null)
      : countQuery.is("saved_job_id", null);
  }
  if (input.q?.trim()) {
    const q = input.q.trim().replace(/,/g, " ");
    countQuery = countQuery.or(`title.ilike.%${q}%,company.ilike.%${q}%,description.ilike.%${q}%`);
  }

  const { count, error: countError } = await countQuery;

  if (countError) {
    throw new Error(`Opportunities could not be counted: ${countError.message}`);
  }

  const total = count ?? 0;
  if (from >= total) {
    return {
      page,
      pageSize,
      total,
      hasMore: false,
      opportunities: [],
    };
  }

  const to = from + pageSize - 1;
  let dataQuery = supabase
    .from("opportunities")
    .select(OPPORTUNITY_LIST_SELECT)
    .eq("user_id", input.userId);

  if (input.status) dataQuery = dataQuery.eq("status", input.status);
  if (input.sourceId) dataQuery = dataQuery.eq("source_id", input.sourceId);
  if (typeof input.saved === "boolean") {
    dataQuery = input.saved
      ? dataQuery.not("saved_job_id", "is", null)
      : dataQuery.is("saved_job_id", null);
  }
  if (input.q?.trim()) {
    const q = input.q.trim().replace(/,/g, " ");
    dataQuery = dataQuery.or(`title.ilike.%${q}%,company.ilike.%${q}%,description.ilike.%${q}%`);
  }

  const sort = input.sort ?? "latest";
  if (sort === "fit") {
    dataQuery = dataQuery
      .order("fit_json->>score", { ascending: false })
      .order("last_seen_at", { ascending: false });
  } else if (sort === "confidence") {
    dataQuery = dataQuery
      .order("confidence_json->>overall", { ascending: false })
      .order("last_seen_at", { ascending: false });
  } else {
    dataQuery = dataQuery.order("last_seen_at", { ascending: false });
  }

  const { data, error } = await dataQuery.range(from, to);

  if (error) throw new Error(`Opportunities could not be loaded: ${error.message}`);
  return {
    page,
    pageSize,
    total,
    hasMore: from + (data?.length ?? 0) < total,
    opportunities: ((data ?? []) as OpportunityRow[]).map(mapOpportunityRow),
  };
}

export async function dismissOpportunity(supabase: SupabaseClient, userId: string, opportunityId: string) {
  const { error } = await supabase
    .from("opportunities")
    .update({
      status: "dismissed",
      updated_at: new Date().toISOString(),
    })
    .eq("id", opportunityId)
    .eq("user_id", userId);

  if (error) throw new Error(`Opportunity could not be dismissed: ${error.message}`);
  return hydrateOpportunityById(supabase, opportunityId, userId);
}

export async function saveOpportunity(
  supabase: SupabaseClient,
  userId: string,
  opportunityId: string,
): Promise<SaveResult> {
  const opportunity = await hydrateOpportunityById(supabase, opportunityId, userId);
  if (opportunity.savedJobId && opportunity.savedApplicationId) {
    return { saved: false, opportunity, jobId: opportunity.savedJobId, applicationId: opportunity.savedApplicationId };
  }

  const jobs = await getExistingJobs(supabase, userId);
  const applications = await getExistingApplications(supabase, userId);
  const candidate: Candidate = {
    provider: opportunity.provider,
    providerJobId: opportunity.providerJobId ?? undefined,
    sourceUrl: opportunity.sourceUrl,
    canonicalUrl: opportunity.canonicalUrl ?? undefined,
    sourceName: opportunity.sourceName ?? undefined,
    attributionUrl: opportunity.attributionUrl ?? undefined,
    title: opportunity.title,
    company: opportunity.company,
    locationText: opportunity.locationText ?? undefined,
    description: opportunity.description,
    tags: opportunity.tags,
    salaryMin: opportunity.salaryMin ?? undefined,
    salaryMax: opportunity.salaryMax ?? undefined,
    salaryCurrency: opportunity.salaryCurrency ?? undefined,
    publishedAt: opportunity.publishedAt ?? undefined,
    remoteScope: opportunity.remoteScope,
    indiaEligible: opportunity.indiaEligible,
    confidence: opportunity.confidence,
    metadata: opportunity.metadata,
  };

  return promoteOpportunityToTracker({
    supabase,
    userId,
    opportunityId,
    candidate,
    jobs,
    applications,
  });
}

export async function runOpportunityRefresh(input: {
  supabase: SupabaseClient;
  userId: string;
  reason: "manual" | "scheduled";
  ensureDefaults?: boolean;
}) {
  if (!input.userId.trim()) throw new Error("userId is required");

  const profile = await loadOnboardingProfile(input.supabase, input.userId);
  if (input.ensureDefaults !== false) {
    await ensureDefaultSources(input.supabase, input.userId, profile);
  }

  const sources = await listOpportunitySources(input.supabase, input.userId);
  const existing = await getExistingOpportunities(input.supabase, input.userId);
  const jobs = await getExistingJobs(input.supabase, input.userId);
  const applications = await getExistingApplications(input.supabase, input.userId);

  const summary: OpportunityRefreshSummary = {
    sourceCount: sources.length,
    fetched: 0,
    inserted: 0,
    updated: 0,
    autoSaved: 0,
    runs: [],
  };

  for (const source of sources) {
    const provider = providerFromSource(source);
    if (!provider) continue;

    const startedAt = new Date().toISOString();
    let runId: string | undefined;
    let taskId: string | undefined;
    const runStats = { fetched: 0, inserted: 0, updated: 0, autoSaved: 0 };

    try {
      const { data: runData, error: runError } = await input.supabase
        .from("ingestion_runs")
        .insert({
          user_id: input.userId,
          source_id: source.id,
          status: "running",
          started_at: startedAt,
          stats_json: { queued: 1, completed: 0, failed: 0, skipped: 0, reason: input.reason, kind: "opportunities" },
        })
        .select("id")
        .single();
      if (runError) throw new Error(`Run start failed: ${runError.message}`);
      runId = (runData as IngestionRunRow).id;

      const { data: taskData, error: taskError } = await input.supabase
        .from("ingestion_tasks")
        .insert({
          user_id: input.userId,
          run_id: runId,
          source_id: source.id,
          status: "running",
          attempts: 1,
          locked_at: startedAt,
          metadata_json: { provider, reason: input.reason, kind: "opportunities" },
        })
        .select("id")
        .single();
      if (taskError) throw new Error(`Task start failed: ${taskError.message}`);
      taskId = (taskData as IngestionTaskRow).id;

      const { candidates } = await fetchCandidatesForSource(source, profile);
      runStats.fetched = candidates.length;
      let remainingRepairBudget = MAX_AI_REPAIRS_PER_SOURCE;

      for (const rawCandidate of candidates) {
        const pipelineResult = await runCandidatePipeline(rawCandidate, {
          allowAiRepair: remainingRepairBudget > 0,
        });
        const candidate = pipelineResult.candidate;
        if (pipelineResult.repairAttempted) {
          remainingRepairBudget = Math.max(0, remainingRepairBudget - 1);
        }

        const fit = scoreFit(candidate, profile);
        const shouldReview = !candidate.indiaEligible || candidate.confidence.overall < AUTO_SAVE_CONFIDENCE_THRESHOLD;
        const status: OpportunityStatus = shouldReview ? "review" : "active";
        const payload = buildOpportunityPayload(candidate, fit, source.id, status);
        const { providerKey, urlKey } = createOpportunityKeys(candidate);
        const existingRow =
          (providerKey ? existing.byProviderId.get(providerKey) : undefined) ??
          existing.byCanonicalUrl.get(urlKey);

        let opportunityId = existingRow?.id;
        if (!opportunityId) {
          const { data, error } = await input.supabase
            .from("opportunities")
            .insert({
              user_id: input.userId,
              first_seen_at: new Date().toISOString(),
              ...payload,
            })
            .select("id")
            .single();
          if (error || !data) {
            throw new Error(`Opportunity insert failed: ${error?.message ?? "unknown error"}`);
          }
          opportunityId = (data as { id: string }).id;
          runStats.inserted += 1;
          const lite: ExistingOpportunityLite = {
            id: opportunityId,
            provider: candidate.provider,
            providerJobId: candidate.providerJobId ?? null,
            canonicalUrl: candidate.canonicalUrl ?? null,
            status,
          };
          if (providerKey) existing.byProviderId.set(providerKey, lite);
          if (candidate.canonicalUrl) existing.byCanonicalUrl.set(candidate.canonicalUrl, lite);
        } else {
          const nextStatus =
            existingRow?.status === "dismissed" || existingRow?.status === "saved"
              ? existingRow.status
              : status;
          const { error: updateError } = await input.supabase
            .from("opportunities")
            .update({ ...payload, status: nextStatus })
            .eq("id", opportunityId)
            .eq("user_id", input.userId);
          if (updateError) {
            throw new Error(`Opportunity update failed: ${updateError.message}`);
          }
          runStats.updated += 1;
        }

        if (opportunityId && candidate.indiaEligible && candidate.confidence.overall >= AUTO_SAVE_CONFIDENCE_THRESHOLD) {
          const current =
            (providerKey ? existing.byProviderId.get(providerKey) : undefined) ??
            existing.byCanonicalUrl.get(urlKey);
          if (!current?.savedJobId && current?.status !== "dismissed") {
            const saveResult = await promoteOpportunityToTracker({
              supabase: input.supabase,
              userId: input.userId,
              opportunityId,
              candidate,
              jobs,
              applications,
            });
            if (saveResult.saved) {
              runStats.autoSaved += 1;
              const nextLite: ExistingOpportunityLite = {
                id: opportunityId,
                provider: candidate.provider,
                providerJobId: candidate.providerJobId ?? null,
                canonicalUrl: candidate.canonicalUrl ?? null,
                status: "saved",
                savedJobId: saveResult.jobId,
                savedApplicationId: saveResult.applicationId,
              };
              if (providerKey) existing.byProviderId.set(providerKey, nextLite);
              if (candidate.canonicalUrl) existing.byCanonicalUrl.set(candidate.canonicalUrl, nextLite);
            }
          }
        }
      }

      const completedAt = new Date().toISOString();
      if (taskId) {
        await input.supabase
          .from("ingestion_tasks")
          .update({
            status: "completed",
            error: null,
            locked_at: null,
            metadata_json: {
              provider,
              reason: input.reason,
              kind: "opportunities",
              ...runStats,
            },
            updated_at: completedAt,
          })
          .eq("id", taskId)
          .eq("user_id", input.userId);
      }
      if (runId) {
        await input.supabase
          .from("ingestion_runs")
          .update({
            status: "completed",
            completed_at: completedAt,
            stats_json: {
              queued: 0,
              completed: runStats.fetched,
              failed: 0,
              skipped: 0,
              kind: "opportunities",
              reason: input.reason,
              ...runStats,
            },
            error: null,
            updated_at: completedAt,
          })
          .eq("id", runId)
          .eq("user_id", input.userId);
      }
      await input.supabase
        .from("job_sources")
        .update({ last_run_at: completedAt, updated_at: completedAt })
        .eq("id", source.id)
        .eq("user_id", input.userId);

      summary.fetched += runStats.fetched;
      summary.inserted += runStats.inserted;
      summary.updated += runStats.updated;
      summary.autoSaved += runStats.autoSaved;
      summary.runs.push({
        sourceId: source.id,
        sourceLabel: source.label,
        provider,
        fetched: runStats.fetched,
        inserted: runStats.inserted,
        updated: runStats.updated,
        autoSaved: runStats.autoSaved,
        status: "completed",
        runId,
        taskId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Source refresh failed.";
      const completedAt = new Date().toISOString();
      if (taskId) {
        await input.supabase
          .from("ingestion_tasks")
          .update({
            status: "failed",
            error: message,
            locked_at: null,
            metadata_json: { provider, reason: input.reason, kind: "opportunities", ...runStats },
            updated_at: completedAt,
          })
          .eq("id", taskId)
          .eq("user_id", input.userId);
      }
      if (runId) {
        await input.supabase
          .from("ingestion_runs")
          .update({
            status: "failed",
            completed_at: completedAt,
            stats_json: { queued: 0, completed: 0, failed: 1, skipped: 0, ...runStats },
            error: message,
            updated_at: completedAt,
          })
          .eq("id", runId)
          .eq("user_id", input.userId);
      }
      summary.runs.push({
        sourceId: source.id,
        sourceLabel: source.label,
        provider,
        fetched: runStats.fetched,
        inserted: runStats.inserted,
        updated: runStats.updated,
        autoSaved: runStats.autoSaved,
        status: "failed",
        error: message,
        runId,
        taskId,
      });
    }
  }

  return summary;
}
