"use client";

import { useState, useTransition } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("Enter your email to request a magic link.");
  const [isPending, startTransition] = useTransition();

  function sendMagicLink() {
    startTransition(async () => {
      const supabase = createSupabaseBrowserClient();

      if (!supabase) {
        setMessage("Supabase env vars are not configured. Local demo mode remains available at /app.");
        return;
      }

      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/app`,
        },
      });

      setMessage(error ? error.message : "Magic link sent. Check your inbox.");
    });
  }

  return (
    <form className="mt-6 grid gap-3">
      <input
        className="rounded-md border border-[var(--line)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
        onChange={(event) => setEmail(event.target.value)}
        placeholder="you@example.com"
        type="email"
        value={email}
      />
      <button
        className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white"
        disabled={isPending || !email}
        onClick={sendMagicLink}
        type="button"
      >
        {isPending ? "Sending" : "Send magic link"}
      </button>
      <p className="text-sm leading-6 text-[var(--muted)]">{message}</p>
    </form>
  );
}
