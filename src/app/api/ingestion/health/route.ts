import { NextResponse } from "next/server";
import { getGlobalJobsDiagnostics } from "@/lib/jobs-platform/query-service";
import { jsonError, requireIngestionUser } from "../_helpers";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireIngestionUser();
  if ("response" in auth) return auth.response;

  try {
    const diagnostics = await getGlobalJobsDiagnostics(auth.supabase);
    return NextResponse.json(diagnostics);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Global jobs diagnostics could not be loaded.", 500);
  }
}
