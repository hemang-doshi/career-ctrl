import { NextResponse } from "next/server";
import { listOpportunities } from "@/lib/opportunity-ingestion";
import type { OpportunityStatus } from "@/lib/opportunity-types";
import { jsonError, requireIngestionUser } from "../ingestion/_helpers";

export const runtime = "nodejs";

function parseBoolean(value: string | null): boolean | undefined {
  if (value === null) return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

function parseStatus(value: string | null): OpportunityStatus | undefined {
  if (
    value === "active" ||
    value === "review" ||
    value === "saved" ||
    value === "dismissed" ||
    value === "expired"
  ) {
    return value;
  }
  return undefined;
}

function parseSort(value: string | null): "latest" | "fit" | "confidence" | undefined {
  if (value === "latest" || value === "fit" || value === "confidence") return value;
  return undefined;
}

function parsePositiveInt(value: string | null, fallback: number, options?: { min?: number; max?: number }) {
  const parsed = Number(value ?? String(fallback));
  if (!Number.isFinite(parsed)) return fallback;

  const min = options?.min ?? Number.NEGATIVE_INFINITY;
  const max = options?.max ?? Number.POSITIVE_INFINITY;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

export async function GET(request: Request) {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const params = new URL(request.url).searchParams;
  const page = parsePositiveInt(params.get("page"), 1, { min: 1 });
  const pageSize = parsePositiveInt(params.get("pageSize"), 40, { min: 1, max: 120 });

  try {
    const result = await listOpportunities(auth.supabase, {
      userId: auth.userId,
      q: params.get("q") ?? undefined,
      status: parseStatus(params.get("status")),
      sourceId: params.get("sourceId") ?? undefined,
      saved: parseBoolean(params.get("saved")),
      sort: parseSort(params.get("sort")),
      page,
      pageSize,
    });
    return NextResponse.json(result);
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Opportunities could not be loaded.",
      500,
    );
  }
}
