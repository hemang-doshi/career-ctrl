import { NextResponse } from "next/server";
import { analyzeWithGeminiOrFallback } from "@/lib/ai-adapter";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const runtime = "nodejs";

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return jsonError("Supabase is not configured, so resume analysis cannot be persisted.", 503);
    }

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) {
      return jsonError(`Supabase auth check failed: ${userError.message}`, 401);
    }
    if (!userData.user) {
      return jsonError("Sign in before preparing resume analysis.", 401);
    }

    const { data: resume, error: resumeError } = await supabase
      .from("resumes")
      .select("id, extracted_text")
      .eq("user_id", userData.user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (resumeError) {
      return jsonError(`Could not load current resume: ${resumeError.message}`, 500);
    }
    if (!resume?.extracted_text?.trim()) {
      return jsonError("Upload a resume before preparing analysis.", 404);
    }

    const analysis = await analyzeWithGeminiOrFallback({ resumeText: resume.extracted_text.trim() });
    const { error: analysisError } = await supabase.from("analysis_runs").insert({
      user_id: userData.user.id,
      resume_id: resume.id,
      job_id: null,
      score: analysis.overallScore,
      feedback: analysis,
      provider_metadata: { source: "careerctrl-v3-auto-analysis" },
    });

    const warning = analysisError
      ? `Resume analysis is ready, but analysis history could not be stored: ${analysisError.message}`
      : undefined;
    if (analysisError) {
      console.warn(`[resumes/analyze-current] ${warning}`);
    }

    return NextResponse.json({ analysis, warning });
  }
  catch (error) {
    const message =
      error instanceof Error && error.message
        ? `Resume analysis failed: ${error.message}`
        : "Resume analysis failed due to an unexpected server error.";
    return jsonError(message, 500);
  }
}
