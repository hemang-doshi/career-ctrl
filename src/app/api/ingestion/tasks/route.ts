import { NextResponse } from "next/server";
import { processIngestionTask } from "@/lib/ingestion-queue";
import { processCrawlTask, runClaimedCrawlTasks } from "@/lib/jobs-platform/worker";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { mapIngestionTaskRow, type IngestionTaskRow } from "@/lib/ingestion-types";
import { jsonError, requireIngestionUser } from "../_helpers";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const runId = new URL(request.url).searchParams.get("runId");
  let query = auth.supabase
    .from("ingestion_tasks")
    .select("id, user_id, run_id, source_id, url, status, attempts, error, locked_at, result_job_id, result_draft_id, metadata_json, created_at, updated_at")
    .eq("user_id", auth.userId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (runId) query = query.eq("run_id", runId);
  const { data, error } = await query;

  if (error) return jsonError(`Ingestion tasks could not be loaded: ${error.message}`, 500);
  return NextResponse.json({ tasks: ((data ?? []) as IngestionTaskRow[]).map(mapIngestionTaskRow) });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      crawlTaskId?: string;
      limit?: number;
      taskId?: string;
      processNow?: boolean;
    };

    const authorization = request.headers.get("authorization");
    const cronSecret = process.env.CRON_SECRET;
    const bearerSecret =
      cronSecret && authorization?.startsWith("Bearer ")
        ? authorization.slice("Bearer ".length).trim()
        : undefined;

    if (body.crawlTaskId?.trim() || (Boolean(cronSecret) && bearerSecret === cronSecret)) {
      if (!cronSecret || bearerSecret !== cronSecret) {
        return jsonError("Authorized cron secret is required for crawlTaskId processing.", 401);
      }

      const admin = createSupabaseAdminClient();
      if (!admin) return jsonError("Supabase admin client is not configured.", 503);

      const result = body.crawlTaskId
        ? await processCrawlTask({
            supabase: admin,
            taskId: body.crawlTaskId,
          })
        : await runClaimedCrawlTasks({
            supabase: admin,
            limit: typeof body.limit === "number" ? body.limit : 5,
          });

      return NextResponse.json({ result });
    }

    const auth = await requireIngestionUser();
    if ("response" in auth) return auth.response;

    if (!body.taskId?.trim()) return jsonError("taskId is required", 400);
    if (body.processNow === false) {
      return jsonError("processNow must be true to process an ingestion task.", 400);
    }

    const result = await processIngestionTask({
      userId: auth.userId,
      taskId: body.taskId,
    });

    return NextResponse.json({ result });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Task processing failed.", 500);
  }
}
