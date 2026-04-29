import { NextResponse } from "next/server";
import { analyzeWithGeminiOrFallback } from "@/lib/ai-adapter";
import type { ResumeAnalysis, ResumeProfile } from "@/lib/career-data";
import { extractResumeText } from "@/lib/resume-text";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const runtime = "nodejs";

const RESUME_BUCKET = "resumes";
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const SUPPORTED_MIME_TYPES = new Set(["application/pdf", "text/plain"]);

type ResumeRow = {
  id: string;
  original_filename: string;
  extracted_text: string | null;
  parsed_json: { skills?: unknown; experience?: unknown } | null;
  file_path: string | null;
  mime_type: string | null;
};

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function inferMimeType(file: File) {
  if (file.type) return file.type;
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".pdf")) return "application/pdf";
  if (lowerName.endsWith(".txt")) return "text/plain";
  return "";
}

function extensionForMimeType(mimeType: string) {
  return mimeType === "application/pdf" ? "pdf" : "txt";
}

function safeFilename(filename: string) {
  const cleaned = filename
    .trim()
    .replace(/[/\\]/g, "-")
    .replace(/[^a-z0-9._-]+/gi, "-")
    .replace(/^-+|-+$/g, "");

  return cleaned || "resume";
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function mapResumeRow(row: ResumeRow, analysisStatus: ResumeProfile["analysisStatus"]): ResumeProfile {
  return {
    id: row.id,
    name: row.original_filename,
    text: row.extracted_text ?? "",
    skills: stringList(row.parsed_json?.skills),
    experience: stringList(row.parsed_json?.experience),
    filePath: row.file_path ?? undefined,
    mimeType: row.mime_type ?? undefined,
    analysisStatus,
  };
}

async function getCurrentResume(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string,
) {
  const { data, error } = await supabase
    .from("resumes")
    .select("id, original_filename, extracted_text, parsed_json, file_path, mime_type")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(`Could not read current resume: ${error.message}`);
  return data as ResumeRow | null;
}

async function createPreviewUrl(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  filePath: string,
) {
  const { data, error } = await supabase.storage
    .from(RESUME_BUCKET)
    .createSignedUrl(filePath, SIGNED_URL_TTL_SECONDS);

  if (error) {
    return {
      previewUrl: undefined,
      warning: `Resume preview could not be prepared: ${error.message}`,
    };
  }
  return {
    previewUrl: data.signedUrl,
    warning: undefined,
  };
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return jsonError("Upload a PDF or plain text resume file.", 400);
    }

    const mimeType = inferMimeType(file);
    if (!SUPPORTED_MIME_TYPES.has(mimeType)) {
      return jsonError("Only PDF and plain text resumes are supported.", 415);
    }

    const bytes = await file.arrayBuffer();
    const parseBytes = bytes.slice(0);
    const uploadBytes = bytes.slice(0);
    let text = "";
    try {
      text = await extractResumeText({ mimeType, bytes: parseBytes });
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown parse failure";
      return jsonError(`Resume text could not be extracted from this file: ${message}`, 422);
    }
    if (!text) {
      return jsonError("No readable resume text was extracted from this file.", 422);
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return jsonError("Supabase is not configured, so this resume cannot be persisted.", 503);
    }

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) {
      return jsonError(`Supabase auth check failed: ${userError.message}`, 401);
    }
    if (!userData.user) {
      return jsonError("Sign in before uploading a persistent resume.", 401);
    }

    const userId = userData.user.id;
    const currentResume = await getCurrentResume(supabase, userId);
    const resumeId = currentResume?.id ?? crypto.randomUUID();
    const filename = safeFilename(file.name);
    const filePath = `${userId}/${resumeId}/current.${extensionForMimeType(mimeType)}`;
    const uploadFile = new File([uploadBytes], filename, { type: mimeType });
    const warnings: string[] = [];

    const { error: uploadError } = await supabase.storage
      .from(RESUME_BUCKET)
      .upload(filePath, uploadFile, {
        contentType: mimeType,
        upsert: true,
      });

    let storedFilePath: string | null = filePath;
    if (uploadError) {
      const warning = `Resume file could not be stored in storage; continuing with extracted text only: ${uploadError.message}`;
      warnings.push(warning);
      storedFilePath = null;
      console.warn(`[resumes/intake] ${warning}`);
    }

    const payload = {
      user_id: userId,
      original_filename: filename,
      extracted_text: text,
      parsed_json: {},
      file_path: storedFilePath,
      mime_type: mimeType,
      updated_at: new Date().toISOString(),
    };

    const resumeMutation = currentResume
      ? supabase
          .from("resumes")
          .update(payload)
          .eq("id", resumeId)
          .eq("user_id", userId)
          .select("id, original_filename, extracted_text, parsed_json, file_path, mime_type")
          .single()
      : supabase
          .from("resumes")
          .insert({ id: resumeId, ...payload })
          .select("id, original_filename, extracted_text, parsed_json, file_path, mime_type")
          .single();

    const { data: resumeRow, error: resumeError } = await resumeMutation;
    if (resumeError) {
      return jsonError(`Resume metadata could not be saved: ${resumeError.message}`, 500);
    }

    const analysis: ResumeAnalysis = await analyzeWithGeminiOrFallback({ resumeText: text });
    const { error: analysisError } = await supabase.from("analysis_runs").insert({
      user_id: userId,
      resume_id: resumeId,
      job_id: null,
      score: analysis.overallScore,
      feedback: analysis,
      provider_metadata: { source: "careerctrl-v3-intake" },
    });
    if (analysisError) {
      const warning = `Resume was saved and analyzed, but analysis history could not be stored: ${analysisError.message}`;
      warnings.push(warning);
      console.warn(`[resumes/intake] ${warning}`);
    }

    let previewUrl: string | undefined;
    if (storedFilePath) {
      const preview = await createPreviewUrl(supabase, storedFilePath);
      previewUrl = preview.previewUrl;
      if (preview.warning) {
        warnings.push(preview.warning);
        console.warn(`[resumes/intake] ${preview.warning}`);
      }
    }
    const resume = {
      ...mapResumeRow(resumeRow as ResumeRow, "ready"),
      previewUrl,
    };
    const warning = warnings.length ? warnings.join(" ") : undefined;

    return NextResponse.json({ resume, analysis, previewUrl, warning });
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? `Resume intake failed: ${error.message}`
        : "Resume intake failed due to an unexpected server error.";
    return jsonError(message, 500);
  }
}
