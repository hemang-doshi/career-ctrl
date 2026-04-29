import { NextResponse } from "next/server";
import { enqueueManualJobCapture, processIngestionTask } from "@/lib/ingestion-queue";
import { mapIngestionRunRow, type IngestionRunRow } from "@/lib/ingestion-types";
import { jsonError, requireIngestionUser } from "../_helpers";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const { data, error } = await auth.supabase
    .from("ingestion_runs")
    .select("id, user_id, source_id, status, started_at, completed_at, stats_json, error, created_at, updated_at")
    .eq("user_id", auth.userId)
    .order("created_at", { ascending: false })
    .limit(25);

  if (error) return jsonError(`Ingestion runs could not be loaded: ${error.message}`, 500);
  return NextResponse.json({ runs: ((data ?? []) as IngestionRunRow[]).map(mapIngestionRunRow) });
}

export async function POST(request: Request) {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  try {
    const body = (await request.json()) as {
      url?: string;
      pageText?: string;
      jobDescription?: string;
      processNow?: boolean;
    };

    if (!body.url?.trim()) return jsonError("url is required", 400);

    const queued = await enqueueManualJobCapture({
      userId: auth.userId,
      url: body.url,
      pageText: body.pageText,
      jobDescription: body.jobDescription,
    });
    const result = body.processNow
      ? await processIngestionTask({ userId: auth.userId, taskId: queued.taskId })
      : undefined;

    return NextResponse.json({ ...queued, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ingestion run could not be created.";
    return jsonError(message, message.includes("url") || message.includes("URL") ? 400 : 500);
  }
}
