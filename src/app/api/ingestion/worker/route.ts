import type { NextRequest } from "next/server";
import { handleApiError, ok, requireCronSecret } from "@/server/api";
import { drainIngestionTasks } from "@/server/career/ingestion";
import { drainLatexCompileTasks } from "@/server/career/latex-worker";
import { createSupabaseServiceRoleClient } from "@/server/supabase/clients";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    requireCronSecret(request);
    const limit = Number(request.nextUrl.searchParams.get("limit") ?? 10);
    const supabase = createSupabaseServiceRoleClient();
    const [ingestion, latex] = await Promise.all([
      drainIngestionTasks(supabase, { limit }),
      drainLatexCompileTasks(supabase, { limit: Math.min(limit, 5) }),
    ]);

    return ok({ ingestion, latex });
  } catch (error) {
    return handleApiError(error);
  }
}
