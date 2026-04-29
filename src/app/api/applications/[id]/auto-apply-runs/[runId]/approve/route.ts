import { NextResponse } from "next/server";
import { approveAutoApplyRun } from "@/lib/apply-prep-service";
import { jsonError, requireIngestionUser } from "../../../../../ingestion/_helpers";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string; runId: string }> },
) {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const { id: applicationId, runId } = await context.params;
  if (!applicationId?.trim()) {
    return jsonError("application id is required", 400);
  }
  if (!runId?.trim()) {
    return jsonError("auto-apply run id is required", 400);
  }

  try {
    const run = await approveAutoApplyRun({
      supabase: auth.supabase,
      userId: auth.userId,
      applicationId,
      runId,
    });
    return NextResponse.json({ run });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Auto-apply run could not be approved.",
      500,
    );
  }
}
