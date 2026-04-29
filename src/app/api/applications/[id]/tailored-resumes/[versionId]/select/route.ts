import { NextResponse } from "next/server";
import { selectTailoredResumeVersion } from "@/lib/apply-prep-service";
import { jsonError, requireIngestionUser } from "../../../../../ingestion/_helpers";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string; versionId: string }> },
) {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const { id: applicationId, versionId } = await context.params;
  if (!applicationId?.trim()) {
    return jsonError("application id is required", 400);
  }
  if (!versionId?.trim()) {
    return jsonError("tailored resume version id is required", 400);
  }

  try {
    const version = await selectTailoredResumeVersion({
      supabase: auth.supabase,
      userId: auth.userId,
      applicationId,
      versionId,
    });
    return NextResponse.json({ version });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Tailored resume version could not be selected.",
      500,
    );
  }
}
