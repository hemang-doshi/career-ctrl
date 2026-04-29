import { NextResponse } from "next/server";
import { listGlobalJobs, type GlobalJobSort, type GlobalJobStatus } from "@/lib/jobs-platform/query-service";
import { jsonError, requireIngestionUser } from "../ingestion/_helpers";

export const runtime = "nodejs";

function parsePositiveInt(value: string | null, fallback: number, options?: { min?: number; max?: number }) {
  const parsed = Number(value ?? String(fallback));
  if (!Number.isFinite(parsed)) return fallback;

  const min = options?.min ?? Number.NEGATIVE_INFINITY;
  const max = options?.max ?? Number.POSITIVE_INFINITY;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

function parseStatus(value: string | null): GlobalJobStatus | undefined {
  return value === "open" || value === "saved" || value === "applied" || value === "dismissed"
    ? value
    : undefined;
}

function parseSort(value: string | null): GlobalJobSort | undefined {
  return value === "latest" || value === "fit" || value === "source_quality"
    ? value
    : undefined;
}

export async function GET(request: Request) {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const params = new URL(request.url).searchParams;
  const page = parsePositiveInt(params.get("page"), 1, { min: 1 });
  const pageSize = parsePositiveInt(params.get("pageSize"), 100, { min: 1, max: 100 });

  try {
    const result = await listGlobalJobs(auth.supabase, {
      userId: auth.userId,
      page,
      pageSize,
      q: params.get("q") ?? undefined,
      status: parseStatus(params.get("status")),
      sort: parseSort(params.get("sort")),
    });

    return NextResponse.json(result);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Global jobs could not be loaded.", 500);
  }
}
