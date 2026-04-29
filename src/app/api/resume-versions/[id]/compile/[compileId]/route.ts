import { handleApiError, ok, requireAuthenticatedUser } from "@/server/api";
import { SupabaseCareerRepository } from "@/server/career/supabase-repository";
import { getCompileStatus } from "@/server/career/services";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; compileId: string }> },
) {
  try {
    const { id, compileId } = await params;
    const { supabase, user } = await requireAuthenticatedUser();

    return ok(
      await getCompileStatus(new SupabaseCareerRepository(supabase), {
        userId: user.id,
        resumeVersionId: id,
        compileId,
      }),
    );
  } catch (error) {
    return handleApiError(error);
  }
}
