import { markApplicationSubmitted } from "@/server/career/services";
import { withCareerRepository } from "@/server/career/routes";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return withCareerRepository(({ repository, userId }) =>
    markApplicationSubmitted(repository, {
      userId,
      applicationId: id,
      now: new Date().toISOString(),
    }),
  );
}
