import { NextResponse } from "next/server";
import { enqueueBackfillForManagedTargets, syncCuratedSources, type CuratedSourceDefinition } from "@/lib/jobs-platform/provisioning";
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
    const body = (await request.json()) as {
      sources?: CuratedSourceDefinition[];
      backfill?: boolean;
    };

    const sources = Array.isArray(body.sources) ? body.sources : [];
    const syncSummary = await syncCuratedSources(supabase, sources);
    const backfillSummary = body.backfill
      ? await enqueueBackfillForManagedTargets(
          supabase,
          sources.map((source) => source.key),
        )
      : { enqueuedRuns: 0, enqueuedTasks: 0 };

    return NextResponse.json({
      ...syncSummary,
      ...backfillSummary,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Source provisioning failed.",
      },
      { status: 500 },
    );
  }
}
