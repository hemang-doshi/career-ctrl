import type { NextRequest } from "next/server";
import { handleApiError, ok, requireCronSecret } from "@/server/api";
import { scheduleIngestion } from "@/server/career/ingestion";
import { createSupabaseServiceRoleClient } from "@/server/supabase/clients";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  void request;
  return new Response(null, {
    status: 405,
    headers: { Allow: "POST" },
  });
}

export async function POST(request: NextRequest) {
  return schedule(request);
}

async function schedule(request: NextRequest) {
  try {
    requireCronSecret(request);
    const limit = Number(request.nextUrl.searchParams.get("limit") ?? 50);
    return ok(await scheduleIngestion(createSupabaseServiceRoleClient(), { limit }));
  } catch (error) {
    return handleApiError(error);
  }
}
