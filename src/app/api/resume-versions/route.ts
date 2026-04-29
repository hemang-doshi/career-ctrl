import {
  createResumeVersion,
  listResumeVersions,
  type ResumeVersionWriteInput,
} from "@/server/career/services";
import { handleApiError, ok, requireAuthenticatedUser } from "@/server/api";
import { readBody } from "@/server/career/routes";
import { SupabaseCareerRepository } from "@/server/career/supabase-repository";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { supabase, user } = await requireAuthenticatedUser();
    return ok(await listResumeVersions(new SupabaseCareerRepository(supabase), { userId: user.id }));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readBody<Partial<ResumeVersionWriteInput>>(request);
    const { supabase, user } = await requireAuthenticatedUser();
    return ok(
      await createResumeVersion(new SupabaseCareerRepository(supabase), {
        userId: user.id,
        now: new Date().toISOString(),
        name: body.name ?? "LaTeX resume version",
        kind: body.kind ?? "tailored",
        targetRole: body.targetRole ?? null,
        targetCompany: body.targetCompany ?? null,
        notes: body.notes ?? null,
        texSource: body.texSource ?? "",
        selectedDefault: body.selectedDefault,
      }),
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
