import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

const DEFAULT_NEXT = "/app";

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type") as EmailOtpType | null;
  const next = requestUrl.searchParams.get("next") ?? DEFAULT_NEXT;
  const safeNext = next.startsWith("/") ? next : DEFAULT_NEXT;

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(new URL("/login?error=supabase_not_configured", request.url));
  }

  if (!tokenHash || !type) {
    return NextResponse.redirect(new URL("/login?error=missing_token", request.url));
  }

  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type,
  });

  if (error) {
    return NextResponse.redirect(new URL("/login?error=invalid_or_expired_link", request.url));
  }

  return NextResponse.redirect(new URL(safeNext, request.url));
}
