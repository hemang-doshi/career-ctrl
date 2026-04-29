import { handleApiError, ok, requireAuthenticatedUser } from "@/server/api";
import { readBody } from "@/server/career/routes";
import { SupabaseCareerRepository } from "@/server/career/supabase-repository";
import {
  getResumeVersion,
  updateResumeVersion,
  type ResumeVersionWriteInput,
} from "@/server/career/services";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireAuthenticatedUser();

    return ok(
      await getResumeVersion(new SupabaseCareerRepository(supabase), {
        userId: user.id,
        resumeVersionId: id,
      }),
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await readBody<Partial<ResumeVersionWriteInput>>(request);
    const { supabase, user } = await requireAuthenticatedUser();

    return ok(
      await updateResumeVersion(new SupabaseCareerRepository(supabase), {
        userId: user.id,
        resumeVersionId: id,
        now: new Date().toISOString(),
        ...body,
      }),
    );
  } catch (error) {
    return handleApiError(error);
  }
}
