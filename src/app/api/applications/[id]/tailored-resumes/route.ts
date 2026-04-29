import { NextResponse } from "next/server";
import {
  createTailoredResumeVersion,
  listTailoredResumeVersions,
} from "@/lib/apply-prep-service";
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
    const versions = await listTailoredResumeVersions({
      supabase: auth.supabase,
      userId: auth.userId,
      applicationId,
    });
    return NextResponse.json({ versions });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Tailored resume versions could not be loaded.",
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

  let payload: { sourceResumeId?: unknown; selectAfterCreate?: unknown } = {};
  try {
    payload = (await request.json()) as { sourceResumeId?: unknown; selectAfterCreate?: unknown };
  } catch {
    payload = {};
  }

  const sourceResumeId =
    typeof payload.sourceResumeId === "string" && payload.sourceResumeId.trim().length > 0
      ? payload.sourceResumeId
      : undefined;

  try {
    const version = await createTailoredResumeVersion({
      supabase: auth.supabase,
      userId: auth.userId,
      applicationId,
      sourceResumeId,
      selectAfterCreate: payload.selectAfterCreate === true,
    });
    return NextResponse.json({ version }, { status: 201 });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Tailored resume version could not be created.",
      500,
    );
  }
}
