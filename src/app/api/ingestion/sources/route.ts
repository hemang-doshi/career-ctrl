import { NextResponse } from "next/server";
import { mapJobSourceRow, type JobSourceRow, type JobSourceType } from "@/lib/ingestion-types";
import { jsonError, requireIngestionUser } from "../_helpers";

export const runtime = "nodejs";

const allowedTypes = new Set<JobSourceType>(["manual", "url", "saved_search", "ats_company"]);
allowedTypes.add("public_api");
allowedTypes.add("remote_feed");
allowedTypes.add("career_page");

export async function GET() {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const { data, error } = await auth.supabase
    .from("job_sources")
    .select("id, user_id, type, label, config_json, enabled, last_run_at, created_at, updated_at")
    .eq("user_id", auth.userId)
    .order("created_at", { ascending: false });

  if (error) return jsonError(`Job sources could not be loaded: ${error.message}`, 500);
  return NextResponse.json({ sources: ((data ?? []) as JobSourceRow[]).map(mapJobSourceRow) });
}

export async function POST(request: Request) {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  const body = (await request.json()) as {
    type?: JobSourceType;
    label?: string;
    config?: Record<string, unknown>;
  };
  const type = body.type ?? "manual";
  const label = body.label?.trim() ?? "";

  if (!allowedTypes.has(type)) return jsonError("type is invalid", 400);
  if (!label) return jsonError("label is required", 400);

  const { data, error } = await auth.supabase
    .from("job_sources")
    .insert({
      user_id: auth.userId,
      type,
      label,
      config_json: body.config ?? {},
    })
    .select("id, user_id, type, label, config_json, enabled, last_run_at, created_at, updated_at")
    .single();

  if (error) return jsonError(`Job source could not be created: ${error.message}`, 500);
  return NextResponse.json({ source: mapJobSourceRow(data as JobSourceRow) });
}
