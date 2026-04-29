import { dismissOpportunity } from "@/server/career/services";
import { withCareerRepository } from "@/server/career/routes";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return withCareerRepository(({ repository, userId }) =>
    dismissOpportunity(repository, { userId, globalJobId: id, now: new Date().toISOString() }),
  );
}
