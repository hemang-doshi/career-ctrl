import type {
  AutoApplyRunSummary,
  TailoredResumeVersionSummary,
} from "./apply-prep-types";

export const APPLICATION_STATUSES = [
  "wishlist",
  "applied",
  "interview",
  "offer",
  "rejected",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export type Job = {
  id: string;
  title: string;
  company: string;
  location: string;
  sourceUrl: string;
  sourceType?: CaptureSourceType;
  sourceExcerpt?: string;
  description: string;
  confidence: Record<string, number>;
  extractionMetadata?: JobExtractionMetadata;
};

export type Application = {
  id: string;
  jobId: string;
  status: ApplicationStatus;
  appliedDate?: string;
  notes: string;
  contact?: string;
  interviewDate?: string;
  selectedTailoredResume?: TailoredResumeVersionSummary;
  latestAutoApplyRun?: AutoApplyRunSummary;
};

export type CaptureSourceType =
  | "greenhouse"
  | "lever"
  | "workday"
  | "linkedin"
  | "form"
  | "generic"
  | "adzuna"
  | "remotive"
  | "jobicy"
  | "career_page";

export type CaptureFetchStatus = "fetched" | "pasted" | "fallback" | "failed";

export type JobExtractionMetadata = {
  fetchStatus?: CaptureFetchStatus;
  warnings: string[];
  reviewReasons: string[];
  employmentType?: string;
  workMode?: string;
  responsibilities: string[];
  requirements: string[];
  compensation?: string;
  evidence: string[];
  fetchedTextLength?: number;
};

export type CaptureDraft = {
  id: string;
  sourceUrl: string;
  sourceType: CaptureSourceType;
  title: string;
  company: string;
  location: string;
  sourceExcerpt: string;
  description: string;
  confidence: Record<"title" | "company" | "location" | "description", number>;
  extractionMetadata: JobExtractionMetadata;
  reviewRequired: boolean;
};

export type CaptureOutcome = "auto_created" | "needs_review" | "duplicate" | "failed";

export type CaptureResult = {
  outcome: CaptureOutcome;
  draft: CaptureDraft;
  duplicateJobId?: string;
  message: string;
};

export type ResumeProfile = {
  id: string;
  name: string;
  text: string;
  skills: string[];
  experience: string[];
  filePath?: string;
  previewUrl?: string;
  mimeType?: string;
  analysisStatus?: "ready" | "analyzing" | "failed" | "missing";
};

export type ResumeAnalysis = {
  overallScore: number;
  summary: string;
  sectionScores: {
    positioning: number;
    clarity: number;
    impact: number;
    credibility: number;
    atsReadiness: number;
  };
  strengths: string[];
  weaknesses: string[];
  impactGaps: string[];
  clarityIssues: string[];
  prioritizedRewriteActions: string[];
  atsView: {
    detectedSections: string[];
    parseWarnings: string[];
    plainTextPreview: string;
  };
};

export type ResumeTextDiagnostics = {
  characterCount: number;
  wordCount: number;
  lineCount: number;
  paragraphCount: number;
  detectedSections: string[];
};

export type OnboardingDefaultAnswers = {
  whyRole: string;
  whyCompany: string;
  strengths: string;
  growthArea: string;
  availability: string;
  portfolioUrl: string;
  linkedinUrl: string;
  githubUrl: string;
  websiteUrl: string;
};

export type ApplicationPreferences = {
  jobsToAvoid: string[];
  requiredHumanReview: boolean;
  neverSubmitWithoutReview: boolean;
};

export type OnboardingProfile = {
  id?: string;
  targetRoles: string[];
  seniority: string;
  industries: string[];
  companyStages: string[];
  workModes: string[];
  locations: string[];
  relocationPreference: string;
  workAuthorization: string;
  sponsorshipRequirement: string;
  noticePeriod: string;
  compensationRange: string;
  dealbreakers: string[];
  scheduleConstraints: string[];
  topSkills: string[];
  strongestStories: string[];
  leadershipExamples: string[];
  impactExamples: string[];
  defaultAnswers: OnboardingDefaultAnswers;
  applicationPreferences: ApplicationPreferences;
  completedAt?: string;
};

export type OnboardingProfileInput = Partial<
  Omit<OnboardingProfile, "defaultAnswers" | "applicationPreferences">
> & {
  defaultAnswers?: Partial<OnboardingDefaultAnswers>;
  applicationPreferences?: Partial<ApplicationPreferences>;
};

export const defaultOnboardingProfile: OnboardingProfile = {
  targetRoles: [],
  seniority: "",
  industries: [],
  companyStages: [],
  workModes: [],
  locations: [],
  relocationPreference: "",
  workAuthorization: "",
  sponsorshipRequirement: "",
  noticePeriod: "",
  compensationRange: "",
  dealbreakers: [],
  scheduleConstraints: [],
  topSkills: [],
  strongestStories: [],
  leadershipExamples: [],
  impactExamples: [],
  defaultAnswers: {
    whyRole: "",
    whyCompany: "",
    strengths: "",
    growthArea: "",
    availability: "",
    portfolioUrl: "",
    linkedinUrl: "",
    githubUrl: "",
    websiteUrl: "",
  },
  applicationPreferences: {
    jobsToAvoid: [],
    requiredHumanReview: true,
    neverSubmitWithoutReview: true,
  },
};

export const jobs: Job[] = [
  {
    id: "job-1",
    title: "Frontend Platform Engineer",
    company: "Northstar Labs",
    location: "Remote",
    sourceUrl: "https://boards.greenhouse.io/northstarlabs/jobs/59221",
    description:
      "React, TypeScript, Next.js, dashboards, Supabase, accessibility, and product engineering.",
    confidence: { title: 0.96, company: 0.95, location: 0.7, description: 0.82 },
  },
  {
    id: "job-2",
    title: "AI Product Engineer",
    company: "OrbitWorks",
    location: "Bengaluru hybrid",
    sourceUrl: "https://jobs.lever.co/orbitworks/ai-product-engineer",
    description:
      "Build AI workflows with TypeScript, Postgres, LLM evaluation, resume parsing, and CRM-style tooling.",
    confidence: { title: 0.93, company: 0.9, location: 0.74, description: 0.86 },
  },
  {
    id: "job-3",
    title: "Full Stack Developer",
    company: "CanvasGrid",
    location: "Mumbai",
    sourceUrl: "https://www.linkedin.com/jobs/view/123",
    description:
      "Own application features across Next.js, APIs, SQL, charts, and customer-facing workflows.",
    confidence: { title: 0.88, company: 0.76, location: 0.65, description: 0.78 },
  },
];

export const applications: Application[] = [
  {
    id: "app-1",
    jobId: "job-1",
    status: "applied",
    appliedDate: "2026-04-22",
    notes: "Tailor portfolio section around platform dashboard work.",
    contact: "Asha Menon",
  },
  {
    id: "app-2",
    jobId: "job-2",
    status: "interview",
    appliedDate: "2026-04-19",
    notes: "Prepare AI workflow architecture story.",
    contact: "Recruiting team",
    interviewDate: "2026-04-29",
  },
  {
    id: "app-3",
    jobId: "job-3",
    status: "wishlist",
    notes: "Needs stronger SQL project evidence before applying.",
  },
];

export const resumes: ResumeProfile[] = [
  {
    id: "resume-1",
    name: "Product Engineering Resume",
    text:
      "React TypeScript Next.js Supabase Postgres dashboards AI workflows resume parsing accessibility CRM analytics.",
    skills: ["React", "TypeScript", "Next.js", "Supabase", "Postgres", "AI workflows"],
    experience: [
      "Built dashboard workflows for high-volume operational data.",
      "Integrated LLM features with typed validation and review states.",
    ],
  },
];

const SOURCE_PATTERNS: Array<[CaptureDraft["sourceType"], RegExp]> = [
  ["greenhouse", /boards\.greenhouse\.io\/([^/?#]+)/i],
  ["lever", /jobs\.lever\.co\/([^/?#]+)/i],
  ["workday", /myworkdayjobs\.com|workdayjobs\.com/i],
  ["linkedin", /linkedin\.com\/jobs/i],
  ["form", /docs\.google\.com\/forms|forms\.gle/i],
];

export const emptyExtractionMetadata: JobExtractionMetadata = {
  warnings: [],
  reviewReasons: [],
  responsibilities: [],
  requirements: [],
  evidence: [],
};

const IMPORTANT_TERMS = [
  "react",
  "typescript",
  "next.js",
  "next",
  "supabase",
  "postgres",
  "sql",
  "ai",
  "llm",
  "resume",
  "parsing",
  "crm",
  "dashboard",
  "accessibility",
  "analytics",
  "api",
  "tailwind",
];

function titleCase(input: string) {
  return input
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .trim();
}

function detectSource(url: URL): CaptureDraft["sourceType"] {
  return SOURCE_PATTERNS.find(([, pattern]) => pattern.test(url.href))?.[0] ?? "generic";
}

function inferCompany(url: URL, sourceType: CaptureDraft["sourceType"]) {
  if (sourceType === "greenhouse") {
    const match = url.href.match(/boards\.greenhouse\.io\/([^/?#]+)/i);
    return match ? titleCase(match[1]) : "";
  }

  if (sourceType === "lever") {
    const match = url.href.match(/jobs\.lever\.co\/([^/?#]+)/i);
    return match ? titleCase(match[1]) : "";
  }

  const hostParts = url.hostname.replace(/^www\./, "").split(".");
  return hostParts.length > 1 && sourceType !== "form" ? titleCase(hostParts[0]) : "";
}

function inferTitle(url: URL, sourceType: CaptureDraft["sourceType"]) {
  if (sourceType === "form") return "Imported application form";

  const parts = url.pathname
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
  const candidate = parts.reverse().find((part) => /[a-z]/i.test(part) && !/^\d+$/.test(part));

  return candidate ? titleCase(candidate.replace(/\d+/g, "")) : "Imported job";
}

export function parseCaptureUrl(rawUrl: string) {
  try {
    const direct = new URL(rawUrl);
    if (direct.protocol !== "http:" && direct.protocol !== "https:") {
      throw new Error("Only http and https URLs are supported.");
    }
    return direct;
  } catch (error) {
    if (error instanceof Error && error.message === "Only http and https URLs are supported.") {
      throw error;
    }
    const withProtocol = new URL(`https://${rawUrl}`);
    if (withProtocol.protocol !== "http:" && withProtocol.protocol !== "https:") {
      throw new Error("Only http and https URLs are supported.");
    }
    return withProtocol;
  }
}

function inferLocationFromText(text: string) {
  const locationMatch = text.match(/\b(Remote|Bengaluru|Bangalore|Mumbai|Delhi|Pune|Hyderabad|Chennai|New York|San Francisco|London)\b/i);
  return locationMatch ? titleCase(locationMatch[1]) : "";
}

function inferTitleFromText(text: string) {
  const hiringMatch = text.match(/hiring (?:a |an |for )?([A-Z][A-Za-z0-9 .,+/#-]{3,80}?)(?: in |\.|,| at | to )/);
  if (hiringMatch) return hiringMatch[1].trim();

  const roleMatch = text.match(/\b((?:Senior|Staff|Lead|Principal|Frontend|Full Stack|AI|Product|Software)\s+[A-Za-z ]*?(?:Engineer|Developer|Manager|Designer|Analyst))\b/i);
  return roleMatch ? titleCase(roleMatch[1]) : "";
}

export function withExtractionReview(draft: CaptureDraft): CaptureDraft {
  const reviewReasons = new Set(draft.extractionMetadata.reviewReasons);

  if (draft.sourceType === "form" || draft.sourceType === "generic") {
    reviewReasons.add("Source type needs human verification.");
  }
  if (!draft.title || draft.title === "Imported job") {
    reviewReasons.add("Title is missing or generic.");
  }
  if (!draft.company) {
    reviewReasons.add("Company is missing.");
  }
  if (!draft.description || draft.description.length < 80) {
    reviewReasons.add("Description is too short to trust.");
  }
  if (draft.extractionMetadata.fetchStatus === "failed") {
    reviewReasons.add("Remote page fetch failed.");
  }

  const nextMetadata = {
    ...draft.extractionMetadata,
    reviewReasons: Array.from(reviewReasons),
  };

  return {
    ...draft,
    extractionMetadata: nextMetadata,
    reviewRequired: nextMetadata.reviewReasons.length > 0,
  };
}

function mergeDraftWithText(draft: CaptureDraft, jobDescription?: string): CaptureDraft {
  const description = jobDescription?.trim();
  if (!description) return draft;

  const textTitle = inferTitleFromText(description);
  const textLocation = inferLocationFromText(description);
  const sourceExcerpt = description.slice(0, 420);

  return withExtractionReview({
    ...draft,
    title: textTitle || draft.title,
    location: textLocation || draft.location,
    sourceExcerpt,
    description,
    confidence: {
      title: textTitle ? 0.9 : draft.confidence.title,
      company: draft.company ? Math.max(draft.confidence.company, 0.86) : draft.confidence.company,
      location: textLocation ? 0.76 : draft.confidence.location,
      description: description.length > 80 ? 0.88 : 0.62,
    },
    extractionMetadata: {
      ...draft.extractionMetadata,
      fetchStatus: "pasted",
      fetchedTextLength: description.length,
      warnings: draft.extractionMetadata.warnings.filter(
        (warning) => warning !== "Used URL metadata fallback.",
      ),
      reviewReasons: draft.extractionMetadata.reviewReasons.filter(
        (reason) => reason !== "Job page content was not available.",
      ),
    },
  });
}

function averageConfidence(draft: CaptureDraft) {
  const values = Object.values(draft.confidence);
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function findDuplicateJob(draft: CaptureDraft, existingJobs: Job[]) {
  const normalized = normalizeSourceUrl(draft.sourceUrl);
  const byUrl = existingJobs.find((job) => normalizeSourceUrl(job.sourceUrl) === normalized);
  if (byUrl) return byUrl;

  const draftTitle = draft.title.toLowerCase();
  const draftCompany = draft.company.toLowerCase();
  return existingJobs.find(
    (job) =>
      job.title.toLowerCase() === draftTitle &&
      job.company.toLowerCase() === draftCompany &&
      draftTitle !== "imported job" &&
      Boolean(draftCompany),
  );
}

function isApplicationStatus(value: unknown): value is ApplicationStatus {
  return typeof value === "string" && APPLICATION_STATUSES.includes(value as ApplicationStatus);
}

function getStringRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function getConfidence(value: unknown): CaptureDraft["confidence"] {
  const record = getStringRecord(value);
  return {
    title: typeof record.title === "number" ? record.title : 0.2,
    company: typeof record.company === "number" ? record.company : 0.2,
    location: typeof record.location === "number" ? record.location : 0.18,
    description: typeof record.description === "number" ? record.description : 0.2,
  };
}

function getString(value: unknown, fallback = "") {
  return typeof value === "string" ? value.trim() : fallback;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
}

function getSourceType(value: unknown): CaptureDraft["sourceType"] {
  return value === "greenhouse" ||
    value === "lever" ||
    value === "workday" ||
    value === "linkedin" ||
    value === "form" ||
    value === "generic" ||
    value === "adzuna" ||
    value === "remotive" ||
    value === "jobicy" ||
    value === "career_page"
    ? value
    : "generic";
}

export function normalizeSourceUrl(rawUrl: string) {
  const url = parseCaptureUrl(rawUrl);
  const removablePrefixes = ["utm_"];
  const removableKeys = ["gh_jid", "lever-source", "ref", "source"];

  for (const key of Array.from(url.searchParams.keys())) {
    if (removableKeys.includes(key) || removablePrefixes.some((prefix) => key.startsWith(prefix))) {
      url.searchParams.delete(key);
    }
  }

  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "");
  return url.toString().replace(/\?$/, "");
}

export function captureJobFromUrl(rawUrl: string): CaptureDraft {
  const url = parseCaptureUrl(rawUrl);

  const sourceType = detectSource(url);
  const company = inferCompany(url, sourceType);
  const title = inferTitle(url, sourceType);
  const lowStructure = sourceType === "form" || sourceType === "generic";
  const reviewReasons = [
    "Job page content was not available.",
    ...(lowStructure ? ["Source has low structure and needs review."] : []),
  ];

  return {
    id: `draft-${url.hostname}-${url.pathname}`.replace(/[^a-z0-9]+/gi, "-").toLowerCase(),
    sourceUrl: url.href,
    sourceType,
    title,
    company,
    location: "",
    sourceExcerpt: "",
    description:
      sourceType === "form"
        ? "Application form captured from URL. Review the form manually before adding it to the tracker."
        : "Draft created from URL metadata. Paste the full job description before running resume analysis.",
    confidence: {
      title: lowStructure ? 0.45 : 0.78,
      company: company ? (lowStructure ? 0.3 : 0.82) : 0.2,
      location: 0.18,
      description: lowStructure ? 0.28 : 0.46,
    },
    extractionMetadata: {
      ...emptyExtractionMetadata,
      fetchStatus: "fallback",
      warnings: ["Used URL metadata fallback."],
      reviewReasons,
    },
    reviewRequired: true,
  };
}

export function buildCaptureResult({
  sourceUrl,
  jobDescription,
  existingJobs,
}: {
  sourceUrl: string;
  jobDescription?: string;
  existingJobs: Job[];
}): CaptureResult {
  try {
    const draft = withExtractionReview(mergeDraftWithText(captureJobFromUrl(sourceUrl), jobDescription));
    return buildCaptureResultFromDraft({ draft, existingJobs });
  } catch {
    const fallback = captureJobFromUrl("https://invalid.local/job");
    return {
      outcome: "failed",
      draft: { ...fallback, sourceUrl, title: "Capture failed", reviewRequired: true },
      message: "CareerCtrl could not read this capture. Check the URL and pasted text.",
    };
  }
}

export function buildCaptureResultFromDraft({
  draft,
  existingJobs,
}: {
  draft: CaptureDraft;
  existingJobs: Job[];
}): CaptureResult {
  try {
    const duplicate = findDuplicateJob(draft, existingJobs);

    if (duplicate) {
      return {
        outcome: "duplicate",
        draft: { ...draft, reviewRequired: true },
        duplicateJobId: duplicate.id,
        message: "This capture appears to match an existing tracked job.",
      };
    }

    const reviewedDraft = withExtractionReview(draft);
    const highConfidence =
      averageConfidence(draft) >= 0.72 &&
      draft.confidence.title >= 0.75 &&
      draft.confidence.company >= 0.75 &&
      draft.confidence.description >= 0.75 &&
      reviewedDraft.extractionMetadata.reviewReasons.length === 0;

    return {
      outcome: highConfidence ? "auto_created" : "needs_review",
      draft: { ...reviewedDraft, reviewRequired: !highConfidence },
      message: highConfidence
        ? "High-confidence capture created an application automatically."
        : "Capture needs review before it becomes an application.",
    };
  } catch {
    const fallback = captureJobFromUrl("https://invalid.local/job");
    return {
      outcome: "failed",
      draft: { ...fallback, sourceUrl: draft.sourceUrl, title: "Capture failed", reviewRequired: true },
      message: "CareerCtrl could not read this capture. Check the URL and pasted text.",
    };
  }
}

export type ApplicationRow = {
  id: string;
  job_id: string;
  status: string;
  applied_date: string | null;
  notes: string | null;
  contact: string | null;
  interview_date: string | null;
  jobs: {
    id: string;
    title: string;
    company: string;
    location: string | null;
    source_url: string | null;
    source_type?: string | null;
    source_excerpt?: string | null;
    description: string | null;
    confidence: unknown;
    extraction_metadata?: unknown;
  } | null;
};

export function mapApplicationRow(row: ApplicationRow): { application: Application; job: Job } {
  const job = row.jobs;
  return {
    application: {
      id: row.id,
      jobId: row.job_id,
      status: isApplicationStatus(row.status) ? row.status : "wishlist",
      appliedDate: row.applied_date ?? undefined,
      notes: row.notes ?? "",
      contact: row.contact ?? undefined,
      interviewDate: row.interview_date ?? undefined,
    },
    job: {
      id: job?.id ?? row.job_id,
      title: job?.title ?? "Untitled role",
      company: job?.company ?? "Unknown company",
      location: job?.location ?? "",
      sourceUrl: job?.source_url ?? "",
      sourceType: getSourceType(job?.source_type),
      sourceExcerpt: job?.source_excerpt ?? "",
      description: job?.description ?? "",
      confidence: getStringRecord(job?.confidence) as Record<string, number>,
      extractionMetadata: getExtractionMetadata(job?.extraction_metadata),
    },
  };
}

export type CaptureDraftRow = {
  id: string;
  source_url: string;
  extracted_fields: unknown;
  confidence: unknown;
  source_excerpt?: string | null;
  extraction_metadata?: unknown;
  review_status: string;
  created_at: string;
};

export function getExtractionMetadata(value: unknown): JobExtractionMetadata {
  const record = getStringRecord(value);
  return {
    fetchStatus:
      record.fetchStatus === "fetched" ||
      record.fetchStatus === "pasted" ||
      record.fetchStatus === "fallback" ||
      record.fetchStatus === "failed"
        ? record.fetchStatus
        : undefined,
    warnings: stringList(record.warnings),
    reviewReasons: stringList(record.reviewReasons),
    employmentType: getString(record.employmentType) || undefined,
    workMode: getString(record.workMode) || undefined,
    responsibilities: stringList(record.responsibilities),
    requirements: stringList(record.requirements),
    compensation: getString(record.compensation) || undefined,
    evidence: stringList(record.evidence),
    fetchedTextLength:
      typeof record.fetchedTextLength === "number" ? record.fetchedTextLength : undefined,
  };
}

export function mapCaptureDraftRow(row: CaptureDraftRow): CaptureDraft {
  const fields = getStringRecord(row.extracted_fields);
  return {
    id: row.id,
    sourceUrl: row.source_url,
    sourceType: getSourceType(fields.sourceType),
    title: getString(fields.title, "Imported job"),
    company: getString(fields.company),
    location: getString(fields.location),
    sourceExcerpt: getString(row.source_excerpt, getString(fields.sourceExcerpt)),
    description: getString(fields.description),
    confidence: getConfidence(row.confidence),
    extractionMetadata: getExtractionMetadata(row.extraction_metadata ?? fields.extractionMetadata),
    reviewRequired:
      typeof fields.reviewRequired === "boolean"
        ? fields.reviewRequired
        : row.review_status !== "confirmed",
  };
}

export type OnboardingProfileRow = {
  id: string;
  user_id: string;
  target_roles: string[] | null;
  seniority: string | null;
  industries: string[] | null;
  company_stages: string[] | null;
  work_modes: string[] | null;
  locations: string[] | null;
  relocation_preference: string | null;
  work_authorization: string | null;
  sponsorship_requirement: string | null;
  notice_period: string | null;
  compensation_range: string | null;
  dealbreakers: string[] | null;
  schedule_constraints: string[] | null;
  top_skills: string[] | null;
  strongest_stories: string[] | null;
  leadership_examples: string[] | null;
  impact_examples: string[] | null;
  default_answers: unknown;
  application_preferences: unknown;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export function normalizeOnboardingProfile(
  input: OnboardingProfileInput = {},
): OnboardingProfile {
  const defaultAnswers = getStringRecord(input.defaultAnswers);
  const applicationPreferences = getStringRecord(input.applicationPreferences);

  return {
    id: getString(input.id) || undefined,
    targetRoles: stringList(input.targetRoles),
    seniority: getString(input.seniority),
    industries: stringList(input.industries),
    companyStages: stringList(input.companyStages),
    workModes: stringList(input.workModes),
    locations: stringList(input.locations),
    relocationPreference: getString(input.relocationPreference),
    workAuthorization: getString(input.workAuthorization),
    sponsorshipRequirement: getString(input.sponsorshipRequirement),
    noticePeriod: getString(input.noticePeriod),
    compensationRange: getString(input.compensationRange),
    dealbreakers: stringList(input.dealbreakers),
    scheduleConstraints: stringList(input.scheduleConstraints),
    topSkills: stringList(input.topSkills),
    strongestStories: stringList(input.strongestStories),
    leadershipExamples: stringList(input.leadershipExamples),
    impactExamples: stringList(input.impactExamples),
    defaultAnswers: {
      whyRole: getString(defaultAnswers.whyRole),
      whyCompany: getString(defaultAnswers.whyCompany),
      strengths: getString(defaultAnswers.strengths),
      growthArea: getString(defaultAnswers.growthArea),
      availability: getString(defaultAnswers.availability),
      portfolioUrl: getString(defaultAnswers.portfolioUrl),
      linkedinUrl: getString(defaultAnswers.linkedinUrl),
      githubUrl: getString(defaultAnswers.githubUrl),
      websiteUrl: getString(defaultAnswers.websiteUrl),
    },
    applicationPreferences: {
      jobsToAvoid: stringList(applicationPreferences.jobsToAvoid),
      requiredHumanReview:
        typeof applicationPreferences.requiredHumanReview === "boolean"
          ? applicationPreferences.requiredHumanReview
          : defaultOnboardingProfile.applicationPreferences.requiredHumanReview,
      neverSubmitWithoutReview:
        typeof applicationPreferences.neverSubmitWithoutReview === "boolean"
          ? applicationPreferences.neverSubmitWithoutReview
          : defaultOnboardingProfile.applicationPreferences.neverSubmitWithoutReview,
    },
    completedAt: getString(input.completedAt) || undefined,
  };
}

export function isOnboardingComplete(profile?: OnboardingProfile | null) {
  return Boolean(profile?.completedAt);
}

export function getOnboardingProfileGaps(profile?: OnboardingProfile | null) {
  const current = profile ?? defaultOnboardingProfile;
  const gaps: string[] = [];

  if (current.targetRoles.length === 0) gaps.push("Add at least one target role.");
  if (!current.seniority) gaps.push("Set your target seniority.");
  if (current.workModes.length === 0) gaps.push("Choose at least one preferred work mode.");
  if (current.locations.length === 0) gaps.push("Add at least one target location.");
  if (!current.workAuthorization) gaps.push("Add work authorization guidance.");

  return gaps;
}

export function getResumeTextDiagnostics(resumeText: string): ResumeTextDiagnostics {
  const trimmed = resumeText.trim();
  return {
    characterCount: resumeText.length,
    wordCount: trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0,
    lineCount: trimmed ? trimmed.split("\n").filter(Boolean).length : 0,
    paragraphCount: trimmed ? trimmed.split(/\n{2,}/).filter(Boolean).length : 0,
    detectedSections: detectedResumeSections(resumeText),
  };
}

export function mapOnboardingProfileRow(row: OnboardingProfileRow): OnboardingProfile {
  return normalizeOnboardingProfile({
    id: row.id,
    targetRoles: row.target_roles ?? [],
    seniority: row.seniority ?? "",
    industries: row.industries ?? [],
    companyStages: row.company_stages ?? [],
    workModes: row.work_modes ?? [],
    locations: row.locations ?? [],
    relocationPreference: row.relocation_preference ?? "",
    workAuthorization: row.work_authorization ?? "",
    sponsorshipRequirement: row.sponsorship_requirement ?? "",
    noticePeriod: row.notice_period ?? "",
    compensationRange: row.compensation_range ?? "",
    dealbreakers: row.dealbreakers ?? [],
    scheduleConstraints: row.schedule_constraints ?? [],
    topSkills: row.top_skills ?? [],
    strongestStories: row.strongest_stories ?? [],
    leadershipExamples: row.leadership_examples ?? [],
    impactExamples: row.impact_examples ?? [],
    defaultAnswers: getStringRecord(row.default_answers),
    applicationPreferences: getStringRecord(row.application_preferences),
    completedAt: row.completed_at ?? undefined,
  });
}

export function moveApplication(
  items: Application[],
  applicationId: string,
  nextStatus: ApplicationStatus,
) {
  return items.map((application) =>
    application.id === applicationId
      ? { ...application, status: nextStatus }
      : application,
  );
}

function scoreBound(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function hasAny(text: string, terms: string[]) {
  return terms.some((term) => text.includes(term));
}

function detectedResumeSections(text: string) {
  const lower = text.toLowerCase();
  return [
    ["contact", /@|\bphone\b|\blinkedin\b/i.test(text)],
    ["summary", /\b(summary|profile|objective)\b/.test(lower)],
    ["skills", /\b(skills|technologies|tooling)\b/.test(lower)],
    ["experience", /\b(experience|work history|employment)\b/.test(lower)],
    ["projects", /\b(projects|selected work)\b/.test(lower)],
    ["education", /\b(education|degree|university|college)\b/.test(lower)],
  ]
    .filter(([, found]) => found)
    .map(([section]) => section as string);
}

export function analyzeResumeStandalone({
  resumeText,
}: {
  resumeText: string;
}): ResumeAnalysis {
  const resume = resumeText.toLowerCase();
  const sections = detectedResumeSections(resumeText);
  const hasMetrics = /\b\d+[%+x]?\b/.test(resumeText);
  const hasAction = hasAny(resume, [
    "built",
    "led",
    "launched",
    "improved",
    "reduced",
    "increased",
    "owned",
    "designed",
    "shipped",
  ]);
  const hasScope = hasAny(resume, ["users", "customers", "team", "revenue", "workflow", "platform"]);
  const hasStack = IMPORTANT_TERMS.some((term) => resume.includes(term));
  const wordCount = resumeText.trim().split(/\s+/).filter(Boolean).length;

  const sectionScores = {
    positioning: scoreBound(45 + (sections.includes("summary") ? 20 : 0) + (hasStack ? 18 : 0)),
    clarity: scoreBound(50 + (wordCount >= 40 ? 15 : 0) + (sections.length >= 3 ? 15 : 0)),
    impact: scoreBound(42 + (hasMetrics ? 28 : 0) + (hasAction ? 18 : 0) + (hasScope ? 8 : 0)),
    credibility: scoreBound(48 + (hasAction ? 18 : 0) + (hasStack ? 16 : 0) + (hasScope ? 10 : 0)),
    atsReadiness: scoreBound(45 + (sections.includes("skills") ? 20 : 0) + (sections.includes("experience") ? 20 : 0)),
  };
  const overallScore = scoreBound(
    Object.values(sectionScores).reduce((total, score) => total + score, 0) / 5,
  );

  const impactGaps = [
    !hasMetrics ? "Add measurable outcomes to the strongest bullets." : "",
    !hasScope ? "Show scope: users, team size, business area, or system scale." : "",
    !hasAction ? "Start bullets with clear ownership verbs such as built, led, shipped, or improved." : "",
  ].filter(Boolean);

  const clarityIssues = [
    !sections.includes("summary") ? "Add a concise headline or summary that states target role and seniority." : "",
    !sections.includes("skills") ? "Add a dedicated skills section with recruiter-searchable keywords." : "",
    wordCount < 60 ? "Expand thin sections with concrete context, tools, and outcomes." : "",
  ].filter(Boolean);

  return {
    overallScore,
    summary:
      overallScore >= 75
        ? "The resume has a solid recruiter-ready foundation and needs targeted sharpening."
        : "The resume needs clearer positioning, stronger evidence, and more measurable impact.",
    sectionScores,
    strengths: [
      hasStack ? "Relevant technical keywords are visible." : "",
      hasAction ? "Experience uses ownership-oriented language." : "",
      hasMetrics ? "Some impact is quantified." : "",
    ].filter(Boolean),
    weaknesses: [
      ...impactGaps.slice(0, 2),
      ...clarityIssues.slice(0, 2),
    ].slice(0, 4),
    impactGaps,
    clarityIssues,
    prioritizedRewriteActions: [
      "Rewrite the top three experience bullets as action, scope, and measurable result.",
      "Add a recruiter-facing summary that names the target function, strongest domain, and seniority signal.",
      "Group skills by category so ATS parsing and human scanning both work.",
      "Remove vague responsibility language and replace it with shipped outcomes.",
    ],
    atsView: {
      detectedSections: sections,
      parseWarnings: [
        sections.length < 3 ? "Few standard resume sections were detected." : "",
        !sections.includes("experience") ? "Experience section was not clearly detected." : "",
      ].filter(Boolean),
      plainTextPreview: resumeText.slice(0, 8000),
    },
  };
}
