"use client";

import { useState } from "react";
import { createSupabaseBrowserClient, SupabaseSetupError } from "@/lib/supabase";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [message, setMessage] = useState("Enter your email to request a secure sign-in link.");
  const [pendingAction, setPendingAction] = useState<"send" | "verify" | null>(null);
  const isPending = pendingAction !== null;

  function handleAuthError(error: unknown, fallback: string) {
    if (error instanceof SupabaseSetupError) {
      setMessage(`Workspace setup is incomplete. Missing: ${error.missing.join(", ")}.`);
      return;
    }
    setMessage(error instanceof Error ? error.message : fallback);
  }

  async function sendMagicLink() {
    setPendingAction("send");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/confirm?next=/app`,
        },
      });

      setMessage(error ? error.message : "Sign-in link sent. Enter the one-time code from that email.");
    } catch (error) {
      handleAuthError(error, "Sign-in request failed.");
    } finally {
      setPendingAction(null);
    }
  }

  async function verifyCode() {
    setPendingAction("verify");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.verifyOtp({
        email,
        token: otp.trim(),
        type: "email",
      });

      if (error) {
        setMessage(error.message);
        return;
      }

      window.location.assign("/app");
    } catch (error) {
      handleAuthError(error, "Code verification failed.");
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <form className="mt-6 grid gap-3">
      <label className="grid gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
          Email
        </span>
        <input
          className="min-h-10 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] px-3 text-sm text-[color:var(--cc-text)] outline-none focus:border-[color:var(--cc-action)]"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          type="email"
          value={email}
        />
      </label>
      <button
        className="min-h-10 rounded-md bg-[color:var(--cc-action)] px-4 text-sm font-semibold text-black hover:bg-[color:var(--cc-action-strong)]"
        disabled={isPending || !email}
        onClick={sendMagicLink}
        type="button"
      >
        {pendingAction === "send" ? "Sending" : "Send sign-in link"}
      </button>
      <div className="grid gap-3 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-elevated)] p-3">
        <label className="grid gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
            One-time code
          </span>
          <input
            autoComplete="one-time-code"
            className="min-h-10 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] px-3 text-sm text-[color:var(--cc-text)] outline-none focus:border-[color:var(--cc-action)]"
            inputMode="numeric"
            maxLength={6}
            onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="123456"
            value={otp}
          />
        </label>
        <button
          className="min-h-10 rounded-md border border-[color:var(--cc-action)] px-4 text-sm font-semibold text-[color:var(--cc-action)] hover:bg-[color:var(--cc-action)] hover:text-black disabled:cursor-not-allowed disabled:border-[color:var(--cc-line)] disabled:text-[color:var(--cc-muted)] disabled:hover:bg-transparent"
          disabled={isPending || !email || otp.length !== 6}
          onClick={verifyCode}
          type="button"
        >
          {pendingAction === "verify" ? "Verifying" : "Verify code"}
        </button>
      </div>
      <p aria-live="polite" className="text-sm leading-6 text-[color:var(--cc-muted)]">
        {message}
      </p>
    </form>
  );
}
