import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function requireIngestionUser() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      response: jsonError("Supabase is not configured.", 503),
    };
  }

  const { data, error } = await supabase.auth.getUser();
  if (error) {
    return {
      response: jsonError(`Supabase auth check failed: ${error.message}`, 401),
    };
  }
  if (!data.user) {
    return {
      response: jsonError("Sign in before using ingestion queues.", 401),
    };
  }

  return {
    supabase,
    userId: data.user.id,
  };
}
