import { handleApiError, ok, requireAuthenticatedUser } from "@/server/api";
import { SupabaseCareerRepository } from "@/server/career/supabase-repository";
import { requestResumeCompile } from "@/server/career/services";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireAuthenticatedUser();

    return ok(
      await requestResumeCompile(new SupabaseCareerRepository(supabase), {
        userId: user.id,
        resumeVersionId: id,
        now: new Date().toISOString(),
      }),
      { status: 202 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
