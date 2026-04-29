import { handleApiError, ok, requireCronSecret } from "@/server/api";
import { provisionIngestion } from "@/server/career/ingestion";
import { createSupabaseServiceRoleClient } from "@/server/supabase/clients";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    requireCronSecret(request);
    return ok(await provisionIngestion(createSupabaseServiceRoleClient()));
  } catch (error) {
    return handleApiError(error);
  }
}
