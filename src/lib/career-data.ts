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
  description: string;
  confidence: Record<string, number>;
};

export type Application = {
  id: string;
  jobId: string;
  status: ApplicationStatus;
  appliedDate?: string;
  notes: string;
  contact?: string;
  interviewDate?: string;
};

export type CaptureDraft = {
  id: string;
  sourceUrl: string;
  sourceType: "greenhouse" | "lever" | "workday" | "linkedin" | "form" | "generic";
  title: string;
  company: string;
  location: string;
  description: string;
  confidence: Record<"title" | "company" | "location" | "description", number>;
  reviewRequired: boolean;
};

export type ResumeProfile = {
  id: string;
  name: string;
  text: string;
  skills: string[];
  experience: string[];
};

export type ResumeAnalysis = {
  matchScore: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  evidenceGaps: string[];
  suggestions: string[];
  atsView: {
    detectedSections: string[];
    plainTextPreview: string;
  };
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

export function captureJobFromUrl(rawUrl: string): CaptureDraft {
  let url: URL;

  try {
    url = new URL(rawUrl);
  } catch {
    url = new URL(`https://${rawUrl}`);
  }

  const sourceType = detectSource(url);
  const company = inferCompany(url, sourceType);
  const title = inferTitle(url, sourceType);
  const lowStructure = sourceType === "form" || sourceType === "generic";

  return {
    id: `draft-${url.hostname}-${url.pathname}`.replace(/[^a-z0-9]+/gi, "-").toLowerCase(),
    sourceUrl: url.href,
    sourceType,
    title,
    company,
    location: "",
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
    reviewRequired: true,
  };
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

export function analyzeResumeAgainstJob({
  resumeText,
  jobDescription,
}: {
  resumeText: string;
  jobDescription: string;
}): ResumeAnalysis {
  const resume = resumeText.toLowerCase();
  const job = jobDescription.toLowerCase();
  const jobKeywords = IMPORTANT_TERMS.filter((term) => job.includes(term));
  const matchedKeywords = jobKeywords.filter((term) => resume.includes(term));
  const missingKeywords = jobKeywords.filter((term) => !resume.includes(term));
  const matchScore =
    jobKeywords.length === 0
      ? 35
      : Math.min(96, Math.round(20 + (matchedKeywords.length / jobKeywords.length) * 80));

  return {
    matchScore,
    matchedKeywords,
    missingKeywords,
    evidenceGaps: missingKeywords.slice(0, 4).map((term) => `Add concrete evidence for ${term}.`),
    suggestions: [
      "Mirror the highest-signal job keywords in your summary and recent experience.",
      "Convert responsibilities into impact bullets with scope, action, and measurable result.",
      "Add a short project note that connects your strongest shipped work to this role.",
    ],
    atsView: {
      detectedSections: ["contact", "skills", "experience", "projects"],
      plainTextPreview: resumeText.slice(0, 260),
    },
  };
}
