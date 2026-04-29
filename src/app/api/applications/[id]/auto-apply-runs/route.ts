import { NextResponse } from "next/server";
import { createAutoApplyRun, listAutoApplyRuns } from "@/lib/apply-prep-service";
import { jsonError, requireIngestionUser } from "../../../ingestion/_helpers";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const { id: applicationId } = await context.params;
  if (!applicationId?.trim()) {
    return jsonError("application id is required", 400);
  }

  try {
    const runs = await listAutoApplyRuns({
      supabase: auth.supabase,
      userId: auth.userId,
      applicationId,
    });
    return NextResponse.json({ runs });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Auto-apply runs could not be loaded.",
      500,
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const { id: applicationId } = await context.params;
  if (!applicationId?.trim()) {
    return jsonError("application id is required", 400);
  }

  let payload: { tailoredResumeVersionId?: unknown } = {};
  try {
    payload = (await request.json()) as { tailoredResumeVersionId?: unknown };
  } catch {
    payload = {};
  }

  const tailoredResumeVersionId =
    typeof payload.tailoredResumeVersionId === "string" && payload.tailoredResumeVersionId.trim().length > 0
      ? payload.tailoredResumeVersionId
      : "";

  if (!tailoredResumeVersionId) {
    return jsonError("tailoredResumeVersionId is required", 400);
  }

  try {
    const run = await createAutoApplyRun({
      supabase: auth.supabase,
      userId: auth.userId,
      applicationId,
      tailoredResumeVersionId,
    });
    return NextResponse.json({ run }, { status: 201 });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Auto-apply run could not be created.",
      500,
    );
  }
}
