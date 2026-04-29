import { NextResponse } from "next/server";
import { planScheduledCrawls } from "@/lib/jobs-platform/scheduler";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";

function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return unauthorized();
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Missing Supabase service role configuration for scheduled ingestion." },
      { status: 503 },
    );
  }

  try {
    const summary = await planScheduledCrawls({
      supabase,
      triggerMode: "scheduled",
      limit: 250,
    });
    return NextResponse.json(summary);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Scheduled ingestion could not be planned.",
      },
      { status: 500 },
    );
  }
}
