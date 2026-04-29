import type { NextRequest } from "next/server";
import { handleApiError, requireAuthenticatedUser } from "@/server/api";
import { redirectTo } from "@/server/career/routes";
import { SupabaseCareerRepository } from "@/server/career/supabase-repository";
import { ApiRequestError } from "@/server/api";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const artifactId = request.nextUrl.searchParams.get("artifactId");
    if (!artifactId) {
      throw new ApiRequestError("artifactId is required.", {
        code: "artifact_id_required",
        status: 400,
      });
    }

    const { supabase, user } = await requireAuthenticatedUser();
    const url = await new SupabaseCareerRepository(supabase).createSignedPdfUrl({
      userId: user.id,
      resumeVersionId: id,
      artifactId,
    });

    return redirectTo(url);
  } catch (error) {
    return handleApiError(error);
  }
}
