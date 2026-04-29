import type { NextRequest } from "next/server";
import { listOpportunities } from "@/server/career/services";
import { withCareerRepository } from "@/server/career/routes";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;

  return withCareerRepository(({ repository, userId }) =>
    listOpportunities(repository, {
      userId,
      search: searchParams.get("search") ?? "",
      source: searchParams.get("source") ?? "all",
      freshness: parseEnum(searchParams.get("freshness"), ["fresh", "7d", "30d", "all"] as const, "fresh"),
      state: parseEnum(searchParams.get("state"), ["open", "saved", "dismissed", "apply_prep"] as const, "open"),
      sort: parseEnum(
        searchParams.get("sort"),
        ["recommended", "freshest", "source_quality"] as const,
        "recommended",
      ),
      cursor: searchParams.get("cursor"),
      limit: Number(searchParams.get("limit") ?? 25),
    }),
  );
}

function parseEnum<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}
