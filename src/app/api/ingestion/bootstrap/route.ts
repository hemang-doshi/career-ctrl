import { NextResponse } from "next/server";
import { enqueueBackfillForManagedTargets, syncCuratedSources } from "@/lib/jobs-platform/provisioning";
import { listTechStarterSourceKeys, TECH_STARTER_SOURCES } from "@/lib/jobs-platform/starter-catalog";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";

function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return unauthorized();
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Missing Supabase service role configuration for source provisioning." },
      { status: 503 },
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { backfill?: boolean };
    const syncSummary = await syncCuratedSources(supabase, TECH_STARTER_SOURCES);
    const backfillSummary = body.backfill === false
      ? { consideredTargets: 0, enqueuedRuns: 0, enqueuedTasks: 0 }
      : await enqueueBackfillForManagedTargets(supabase, listTechStarterSourceKeys());

    return NextResponse.json({
      starterSourceCount: TECH_STARTER_SOURCES.length,
      ...syncSummary,
      ...backfillSummary,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Starter bootstrap failed.",
      },
      { status: 500 },
    );
  }
}
