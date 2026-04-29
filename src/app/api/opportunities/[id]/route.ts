import { getOpportunityDetail } from "@/server/career/services";
import { withCareerRepository } from "@/server/career/routes";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return withCareerRepository(({ repository, userId }) =>
    getOpportunityDetail(repository, { userId, globalJobId: id }),
  );
}
