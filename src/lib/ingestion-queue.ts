import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CaptureResult, Job } from "./career-data";
import { ingestJobCapture } from "./job-ingestion";
import { createSupabaseServerClient } from "./supabase-server";

export type ExistingJobLike = Pick<Job, "id" | "title" | "company" | "sourceUrl"> &
  Partial<Pick<Job, "location" | "description" | "confidence">>;

type ManualCaptureInput = {
  userId: string;
  url: string;
  pageText?: string;
  jobDescription?: string;
};

export function validateManualCaptureInput(input: ManualCaptureInput): ManualCaptureInput {
  if (!input.userId.trim()) throw new Error("userId is required");
  const url = input.url.trim();
  if (!url) throw new Error("url is required");

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("A valid job URL is required.");
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only http and https URLs are supported.");
  }

  return {
    userId: input.userId,
    url: parsed.toString(),
    pageText: input.pageText?.trim() || undefined,
    jobDescription: input.jobDescription?.trim() || undefined,
  };
}

async function getSupabase() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
}

export async function enqueueManualJobCapture(input: ManualCaptureInput): Promise<{
  runId: string;
  taskId: string;
}> {
  const normalized = validateManualCaptureInput(input);
  const supabase = await getSupabase();

  const { data: source, error: sourceError } = await supabase
    .from("job_sources")
    .insert({
      user_id: normalized.userId,
      type: "manual",
      label: "Manual captures",
      config_json: {},
    })
    .select("id")
    .single();

  if (sourceError) throw new Error(`Job source could not be created: ${sourceError.message}`);

  const { data: run, error: runError } = await supabase
    .from("ingestion_runs")
    .insert({
      user_id: normalized.userId,
      source_id: source.id,
      status: "queued",
      stats_json: { queued: 1, completed: 0, failed: 0, skipped: 0 },
    })
    .select("id")
    .single();

  if (runError) throw new Error(`Ingestion run could not be created: ${runError.message}`);

  const { data: task, error: taskError } = await supabase
    .from("ingestion_tasks")
    .insert({
      user_id: normalized.userId,
      run_id: run.id,
      source_id: source.id,
      url: normalized.url,
      status: "queued",
      metadata_json: {
        pageText: normalized.pageText,
        jobDescription: normalized.jobDescription,
      },
    })
    .select("id")
    .single();

  if (taskError) throw new Error(`Ingestion task could not be created: ${taskError.message}`);

  return { runId: run.id as string, taskId: task.id as string };
}

async function listExistingJobs(
  supabase: SupabaseClient,
  userId: string,
  existingJobs?: ExistingJobLike[],
) {
  if (existingJobs) return existingJobs as Job[];

  const { data, error } = await supabase
    .from("jobs")
    .select("id, title, company, location, source_url, description, confidence")
    .eq("user_id", userId);

  if (error) throw new Error(`Existing jobs could not be loaded: ${error.message}`);

  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    company: row.company,
    location: row.location ?? "",
    sourceUrl: row.source_url ?? "",
    description: row.description ?? "",
    confidence: row.confidence ?? {},
  })) satisfies Job[];
}

async function persistCaptureResultForTask(
  supabase: SupabaseClient,
  userId: string,
  result: CaptureResult,
) {
  if (result.outcome !== "auto_created") {
    const { data, error } = await supabase
      .from("capture_drafts")
      .insert({
        user_id: userId,
        source_url: result.draft.sourceUrl,
        extracted_fields: {
          sourceType: result.draft.sourceType,
          title: result.draft.title,
          company: result.draft.company,
          location: result.draft.location,
          sourceExcerpt: result.draft.sourceExcerpt,
          description: result.draft.description,
          extractionMetadata: result.draft.extractionMetadata,
          reviewRequired: result.draft.reviewRequired,
          duplicateJobId: result.duplicateJobId,
        },
        confidence: result.draft.confidence,
        source_excerpt: result.draft.sourceExcerpt,
        extraction_metadata: result.draft.extractionMetadata,
        review_status: result.outcome === "duplicate" ? "duplicate" : "needs_review",
      })
      .select("id")
      .single();

    if (error) throw new Error(`Capture draft could not be saved: ${error.message}`);
    return { resultDraftId: data.id as string };
  }

  const { data: job, error: jobError } = await supabase
    .from("jobs")
    .insert({
      user_id: userId,
      title: result.draft.title,
      company: result.draft.company || "Unknown company",
      location: result.draft.location,
      source_url: result.draft.sourceUrl,
      source_type: result.draft.sourceType,
      source_excerpt: result.draft.sourceExcerpt,
      description: result.draft.description,
      confidence: result.draft.confidence,
      extraction_metadata: result.draft.extractionMetadata,
    })
    .select("id")
    .single();

  if (jobError) throw new Error(`Job could not be saved: ${jobError.message}`);

  const { error: applicationError } = await supabase.from("applications").insert({
    user_id: userId,
    job_id: job.id,
    status: "wishlist",
    notes: "Auto-created from queued capture. Review before applying.",
  });

  if (applicationError) {
    throw new Error(`Wishlist application could not be saved: ${applicationError.message}`);
  }

  return { resultJobId: job.id as string };
}

function hashText(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

export async function processIngestionTask(input: {
  userId: string;
  taskId: string;
  existingJobs?: ExistingJobLike[];
}): Promise<{
  taskId: string;
  status: "completed" | "failed" | "skipped";
  resultJobId?: string;
  resultDraftId?: string;
  error?: string;
}> {
  if (!input.userId.trim()) throw new Error("userId is required");
  if (!input.taskId.trim()) throw new Error("taskId is required");

  const supabase = await getSupabase();
  const { data: task, error: taskError } = await supabase
    .from("ingestion_tasks")
    .select("id, user_id, run_id, source_id, url, attempts, metadata_json")
    .eq("id", input.taskId)
    .eq("user_id", input.userId)
    .single();

  if (taskError) throw new Error(`Ingestion task could not be loaded: ${taskError.message}`);
  if (!task.url) throw new Error("Task has no URL to process.");

  const attempts = Number(task.attempts ?? 0) + 1;
  const startedAt = new Date().toISOString();
  await supabase
    .from("ingestion_tasks")
    .update({ status: "running", attempts, locked_at: startedAt, updated_at: startedAt })
    .eq("id", task.id)
    .eq("user_id", input.userId);

  if (task.run_id) {
    await supabase
      .from("ingestion_runs")
      .update({ status: "running", started_at: startedAt, updated_at: startedAt })
      .eq("id", task.run_id)
      .eq("user_id", input.userId);
  }

  try {
    const metadata =
      task.metadata_json && typeof task.metadata_json === "object"
        ? (task.metadata_json as { pageText?: string; jobDescription?: string })
        : {};
    const existingJobs = await listExistingJobs(supabase, input.userId, input.existingJobs);
    const result = await ingestJobCapture({
      url: task.url,
      pageText: metadata.pageText,
      jobDescription: metadata.jobDescription,
      existingJobs,
    });

    const rawText =
      metadata.pageText?.trim() || metadata.jobDescription?.trim() || result.draft.sourceExcerpt;
    await supabase.from("raw_job_documents").insert({
      user_id: input.userId,
      task_id: task.id,
      source_url: task.url,
      raw_text: rawText,
      content_hash: rawText ? hashText(rawText) : null,
      metadata_json: {
        fetchStatus: result.draft.extractionMetadata.fetchStatus,
        outcome: result.outcome,
      },
    });

    const persisted = await persistCaptureResultForTask(supabase, input.userId, result);
    const completedAt = new Date().toISOString();
    await supabase
      .from("ingestion_tasks")
      .update({
        status: "completed",
        error: null,
        result_job_id: persisted.resultJobId ?? null,
        result_draft_id: persisted.resultDraftId ?? null,
        metadata_json: {
          ...(task.metadata_json as Record<string, unknown> | null),
          outcome: result.outcome,
          reviewReasons: result.draft.extractionMetadata.reviewReasons,
        },
        updated_at: completedAt,
      })
      .eq("id", task.id)
      .eq("user_id", input.userId);

    if (task.run_id) {
      await supabase
        .from("ingestion_runs")
        .update({
          status: "completed",
          completed_at: completedAt,
          stats_json: { queued: 0, completed: 1, failed: 0, skipped: 0 },
          error: null,
          updated_at: completedAt,
        })
        .eq("id", task.run_id)
        .eq("user_id", input.userId);
    }

    return {
      taskId: task.id as string,
      status: "completed",
      resultJobId: persisted.resultJobId,
      resultDraftId: persisted.resultDraftId,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Task processing failed.";
    const completedAt = new Date().toISOString();
    await supabase
      .from("ingestion_tasks")
      .update({ status: "failed", error: message, updated_at: completedAt })
      .eq("id", task.id)
      .eq("user_id", input.userId);

    if (task.run_id) {
      await supabase
        .from("ingestion_runs")
        .update({
          status: "failed",
          completed_at: completedAt,
          stats_json: { queued: 0, completed: 0, failed: 1, skipped: 0 },
          error: message,
          updated_at: completedAt,
        })
        .eq("id", task.run_id)
        .eq("user_id", input.userId);
    }

    return { taskId: task.id as string, status: "failed", error: message };
  }
}
