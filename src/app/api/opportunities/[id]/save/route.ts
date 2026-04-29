import { NextResponse } from "next/server";
import { saveOpportunity } from "@/lib/opportunity-ingestion";
import { jsonError, requireIngestionUser } from "../../../ingestion/_helpers";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  if (!id?.trim()) return jsonError("opportunity id is required", 400);

  try {
    const result = await saveOpportunity(auth.supabase, auth.userId, id);
    return NextResponse.json(result);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Opportunity could not be saved.", 500);
  }
}
