import { GoogleGenerativeAI, SchemaType, type Schema } from "@google/generative-ai";
import { z } from "zod";
import {
  analyzeResumeStandalone,
  captureJobFromUrl,
  type CaptureDraft,
  type CaptureFetchStatus,
  emptyExtractionMetadata,
  withExtractionReview,
} from "./career-data";

const scoreSchema = z
  .number()
  .min(0)
  .max(100)
  .transform((value) => Math.round(value));

const analysisSchema = z.object({
  overallScore: scoreSchema,
  summary: z.string(),
  sectionScores: z.object({
    positioning: scoreSchema,
    clarity: scoreSchema,
    impact: scoreSchema,
    credibility: scoreSchema,
    atsReadiness: scoreSchema,
  }),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  impactGaps: z.array(z.string()),
  clarityIssues: z.array(z.string()),
  prioritizedRewriteActions: z.array(z.string()),
  atsView: z.object({
    detectedSections: z.array(z.string()),
    parseWarnings: z.array(z.string()),
    plainTextPreview: z.string(),
  }),
});

const jobExtractionSchema = z.object({
  title: z.string().min(1),
  company: z.string().min(1),
  location: z.string().optional().default(""),
  employmentType: z.string().optional().default(""),
  workMode: z.string().optional().default(""),
  description: z.string().min(40),
  responsibilities: z.array(z.string()).optional().default([]),
  requirements: z.array(z.string()).optional().default([]),
  compensation: z.string().optional().default(""),
  evidence: z.array(z.string()).optional().default([]),
  confidence: z.object({
    title: z.number().min(0).max(1),
    company: z.number().min(0).max(1),
    location: z.number().min(0).max(1),
    description: z.number().min(0).max(1),
  }),
});

const stringArraySchema: Schema = {
  type: SchemaType.ARRAY,
  items: { type: SchemaType.STRING },
};

const geminiResumeAnalysisSchema: Schema = {
  type: SchemaType.OBJECT,
  properties: {
    overallScore: { type: SchemaType.INTEGER },
    summary: { type: SchemaType.STRING },
    sectionScores: {
      type: SchemaType.OBJECT,
      properties: {
        positioning: { type: SchemaType.INTEGER },
        clarity: { type: SchemaType.INTEGER },
        impact: { type: SchemaType.INTEGER },
        credibility: { type: SchemaType.INTEGER },
        atsReadiness: { type: SchemaType.INTEGER },
      },
      required: ["positioning", "clarity", "impact", "credibility", "atsReadiness"],
    },
    strengths: stringArraySchema,
    weaknesses: stringArraySchema,
    impactGaps: stringArraySchema,
    clarityIssues: stringArraySchema,
    prioritizedRewriteActions: stringArraySchema,
    atsView: {
      type: SchemaType.OBJECT,
      properties: {
        detectedSections: stringArraySchema,
        parseWarnings: stringArraySchema,
        plainTextPreview: { type: SchemaType.STRING },
      },
      required: ["detectedSections", "parseWarnings", "plainTextPreview"],
    },
  },
  required: [
    "overallScore",
    "summary",
    "sectionScores",
    "strengths",
    "weaknesses",
    "impactGaps",
    "clarityIssues",
    "prioritizedRewriteActions",
    "atsView",
  ],
};

const geminiJobExtractionSchema: Schema = {
  type: SchemaType.OBJECT,
  properties: {
    title: { type: SchemaType.STRING },
    company: { type: SchemaType.STRING },
    location: { type: SchemaType.STRING },
    employmentType: { type: SchemaType.STRING },
    workMode: { type: SchemaType.STRING },
    description: { type: SchemaType.STRING },
    responsibilities: stringArraySchema,
    requirements: stringArraySchema,
    compensation: { type: SchemaType.STRING },
    evidence: stringArraySchema,
    confidence: {
      type: SchemaType.OBJECT,
      properties: {
        title: { type: SchemaType.NUMBER },
        company: { type: SchemaType.NUMBER },
        location: { type: SchemaType.NUMBER },
        description: { type: SchemaType.NUMBER },
      },
      required: ["title", "company", "location", "description"],
    },
  },
  required: ["title", "company", "location", "description", "confidence"],
};

function parseModelJson(raw: string) {
  return JSON.parse(raw.replace(/^```json\s*|\s*```$/g, "").trim());
}

export async function extractJobFromPage(
  sourceUrl: string,
  pageText?: string,
  metadata?: {
    fetchStatus?: CaptureFetchStatus;
    warnings?: string[];
    fetchedTextLength?: number;
  },
) {
  const fallback = captureJobFromUrl(sourceUrl);

  if (!process.env.GEMINI_API_KEY || !pageText) {
    const textLocation = pageText?.match(/\b(Remote|Bengaluru|Bangalore|Mumbai|Delhi|Pune|Hyderabad|Chennai|New York|San Francisco|London)\b/i)?.[1];
    return withExtractionReview({
      ...fallback,
      location: textLocation ?? fallback.location,
      sourceExcerpt: pageText?.slice(0, 420) ?? fallback.sourceExcerpt,
      description: pageText?.trim() || fallback.description,
      confidence: pageText
        ? {
            ...fallback.confidence,
            location: textLocation ? 0.76 : fallback.confidence.location,
            description: pageText.length > 80 ? 0.88 : 0.62,
          }
        : fallback.confidence,
      extractionMetadata: {
        ...fallback.extractionMetadata,
        fetchStatus: metadata?.fetchStatus ?? fallback.extractionMetadata.fetchStatus,
        warnings: metadata?.warnings ?? fallback.extractionMetadata.warnings,
        reviewReasons: pageText
          ? fallback.extractionMetadata.reviewReasons.filter(
              (reason) => reason !== "Job page content was not available.",
            )
          : fallback.extractionMetadata.reviewReasons,
        fetchedTextLength: metadata?.fetchedTextLength,
      },
    });
  }

  try {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: geminiJobExtractionSchema,
        temperature: 0.1,
      },
    });
    const result = await model.generateContent([
      "Extract a job posting from the supplied page text. Return only factual fields present in the text. Use confidence from 0 to 1 for each field. Evidence snippets must be short exact phrases from the supplied text.",
      `Source URL: ${sourceUrl}`,
      `Page text:\n${pageText.slice(0, 16000)}`,
    ]);
    const extracted = jobExtractionSchema.parse(parseModelJson(result.response.text()));

    return withExtractionReview({
      ...fallback,
      title: extracted.title,
      company: extracted.company,
      location: extracted.location,
      sourceExcerpt: extracted.evidence[0] ?? pageText.slice(0, 420),
      description: extracted.description,
      confidence: extracted.confidence,
      extractionMetadata: {
        ...emptyExtractionMetadata,
        fetchStatus: metadata?.fetchStatus ?? "fetched",
        warnings: metadata?.warnings ?? [],
        reviewReasons: [],
        employmentType: extracted.employmentType || undefined,
        workMode: extracted.workMode || undefined,
        responsibilities: extracted.responsibilities,
        requirements: extracted.requirements,
        compensation: extracted.compensation || undefined,
        evidence: extracted.evidence.slice(0, 4),
        fetchedTextLength: metadata?.fetchedTextLength ?? pageText.length,
      },
      reviewRequired: false,
    } satisfies CaptureDraft);
  } catch {
    return withExtractionReview({
      ...fallback,
      sourceExcerpt: pageText.slice(0, 420),
      description: pageText.trim() || fallback.description,
      confidence: {
        ...fallback.confidence,
        description: pageText.length > 400 ? 0.7 : fallback.confidence.description,
      },
      extractionMetadata: {
        ...fallback.extractionMetadata,
        fetchStatus: metadata?.fetchStatus ?? "fallback",
        warnings: [
          ...(metadata?.warnings ?? []),
          "AI extraction failed, so URL and text fallback were used.",
        ],
        fetchedTextLength: metadata?.fetchedTextLength ?? pageText.length,
      },
    });
  }
}

export async function analyzeWithGeminiOrFallback(input: {
  resumeText: string;
}) {
  if (!process.env.GEMINI_API_KEY) {
    return analyzeResumeStandalone(input);
  }

  try {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: geminiResumeAnalysisSchema,
        temperature: 0.2,
      },
    });
    const result = await model.generateContent([
      "Act as a senior recruiter and resume editor. Analyze this resume on its own against the ideal version of this candidate's resume. Do not compare it to a job posting. Return strict JSON only.",
      "Score recruiter readiness, positioning, clarity, impact, credibility, and ATS readability. All score fields must be 0-100 integers where 100 is ideal. Ignore dates, timelines, tenure gaps, and recency when scoring. Focus only on resume content quality, structure, evidence, and ATS readability. Give concrete, prioritized rewrite actions.",
      "For atsView.plainTextPreview, return a large normalized excerpt suitable for a scrollable ATS preview. Preserve paragraph breaks and keep as much useful resume text as practical instead of a short teaser.",
      `Resume:\n${input.resumeText}`,
    ]);
    return analysisSchema.parse(parseModelJson(result.response.text()));
  } catch {
    return analyzeResumeStandalone(input);
  }
}
