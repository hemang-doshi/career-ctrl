import { NextResponse } from "next/server";
import { runOpportunityRefresh } from "@/lib/opportunity-ingestion";
import { jsonError, requireIngestionUser } from "../../ingestion/_helpers";

export const runtime = "nodejs";

export async function POST() {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  try {
    const summary = await runOpportunityRefresh({
      supabase: auth.supabase,
      userId: auth.userId,
      reason: "manual",
      ensureDefaults: true,
    });
    return NextResponse.json(summary);
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Opportunity refresh could not be started.",
      500,
    );
  }
}
