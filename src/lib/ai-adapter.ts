import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";
import { analyzeResumeAgainstJob, captureJobFromUrl } from "./career-data";

const analysisSchema = z.object({
  matchScore: z.number().min(0).max(100),
  matchedKeywords: z.array(z.string()),
  missingKeywords: z.array(z.string()),
  evidenceGaps: z.array(z.string()),
  suggestions: z.array(z.string()),
  atsView: z.object({
    detectedSections: z.array(z.string()),
    plainTextPreview: z.string(),
  }),
});

export async function extractJobFromPage(sourceUrl: string, pageText?: string) {
  const fallback = captureJobFromUrl(sourceUrl);

  if (!process.env.GEMINI_API_KEY || !pageText) {
    return fallback;
  }

  return fallback;
}

export async function analyzeWithGeminiOrFallback(input: {
  resumeText: string;
  jobDescription: string;
}) {
  if (!process.env.GEMINI_API_KEY) {
    return analyzeResumeAgainstJob(input);
  }

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
  const result = await model.generateContent([
    "Return strict JSON for resume-job fit with matchScore, matchedKeywords, missingKeywords, evidenceGaps, suggestions, and atsView.",
    `Resume:\n${input.resumeText}`,
    `Job description:\n${input.jobDescription}`,
  ]);
  const raw = result.response.text().replace(/^```json|```$/g, "").trim();

  try {
    return analysisSchema.parse(JSON.parse(raw));
  } catch {
    return analyzeResumeAgainstJob(input);
  }
}
