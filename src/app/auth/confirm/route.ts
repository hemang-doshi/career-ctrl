import { type EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/server/supabase/clients";

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const nextPath = safeNextPath(requestUrl.searchParams.get("next"));
  const successUrl = new URL(nextPath, requestUrl.origin);

  const supabase = await createSupabaseServerClient();
  const code = requestUrl.searchParams.get("code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(successUrl);
  }

  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type") as EmailOtpType | null;
  if (tokenHash?.startsWith("pkce_")) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (supabaseUrl) {
      const callbackUrl = new URL("/auth/confirm", requestUrl.origin);
      callbackUrl.searchParams.set("next", nextPath);

      const verifyUrl = new URL("/auth/v1/verify", supabaseUrl);
      verifyUrl.searchParams.set("token", tokenHash);
      verifyUrl.searchParams.set("type", "magiclink");
      verifyUrl.searchParams.set("redirect_to", callbackUrl.toString());
      return NextResponse.redirect(verifyUrl);
    }
  }

  if (tokenHash && type) {
    const otpType = type === "magiclink" ? "email" : type;
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: otpType });
    if (!error) return NextResponse.redirect(successUrl);
  }

  return NextResponse.redirect(new URL("/login?error=auth_callback_failed", requestUrl.origin));
}

function safeNextPath(value: string | null) {
  return value?.startsWith("/") ? value : "/app";
}
