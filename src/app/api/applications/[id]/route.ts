import { readBody, withCareerRepository } from "@/server/career/routes";
import { updateApplicationState } from "@/server/career/services";
import type { Checklist, OpportunityState } from "@/features/career/shared/types";
import { handleApiError } from "@/server/api";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await readBody<{
      checklist?: Partial<Checklist>;
      selectedResumeVersionId?: string;
      outcome?: OpportunityState;
    }>(request);

    return withCareerRepository(({ repository, userId }) =>
      updateApplicationState(repository, {
        userId,
        applicationId: id,
        checklist: body.checklist,
        selectedResumeVersionId: body.selectedResumeVersionId,
        outcome: body.outcome,
        now: new Date().toISOString(),
      }),
    );
  } catch (error) {
    return handleApiError(error);
  }
}
