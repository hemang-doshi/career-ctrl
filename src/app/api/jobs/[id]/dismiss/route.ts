import { NextResponse } from "next/server";
import { dismissGlobalJob } from "@/lib/jobs-platform/query-service";
import { jsonError, requireIngestionUser } from "../../../ingestion/_helpers";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  if (!id?.trim()) return jsonError("job id is required", 400);

  try {
    return NextResponse.json(await dismissGlobalJob(auth.supabase, auth.userId, id));
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Global job could not be dismissed.", 500);
  }
}
