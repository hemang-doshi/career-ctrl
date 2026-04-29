import { getCorpusHealth } from "@/server/career/services";
import { withCareerRepository } from "@/server/career/routes";

export const dynamic = "force-dynamic";

export async function GET() {
  return withCareerRepository(({ repository }) => getCorpusHealth(repository));
}
