"use client";

import { AlertCircle, CheckCircle2, Loader2, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState, useTransition } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase";

export function isValidLoginEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function getOtpRequestErrorMessage(message: string) {
  const lowered = message.toLowerCase();
  if (lowered.includes("error sending magic link email")) {
    return "Unable to send sign-in email. For local Supabase, enable inbucket (or valid SMTP) in supabase/config.toml, restart Supabase, then try again.";
  }

  return message;
}

function isValidOtp(value: string) {
  return /^\d{6}$/.test(value.trim());
}

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [awaitingOtp, setAwaitingOtp] = useState(false);
  const [message, setMessage] = useState("Enter your email to request a 6-digit sign-in code.");
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data, error } = await supabase.auth.getUser();
        if (!active) return;
        if (!error && data.user) {
          setMessage("You are already signed in. Redirecting to your workspace...");
          setStatus("success");
          router.replace("/app");
          return;
        }
        if (error) {
          // Clear potentially invalid session tokens from storage
          await supabase.auth.signOut();
        }
      } catch (error) {
        if (active) {
          setMessage(error instanceof Error ? error.message : "Supabase login is not configured.");
          setStatus("error");
        }
      } finally {
        if (active) setIsCheckingSession(false);
      }
    }

    checkSession();
    return () => {
      active = false;
    };
  }, [router]);

  function requestOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!isValidLoginEmail(trimmedEmail)) {
      setStatus("error");
      setMessage("Enter a valid email address before requesting a code.");
      return;
    }

    startTransition(async () => {
      try {
        setStatus("idle");
        setMessage("Sending a one-time code...");
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.auth.signInWithOtp({
          email: trimmedEmail,
          options: {
            shouldCreateUser: true,
            emailRedirectTo: `${window.location.origin}/auth/confirm?next=/app`,
          },
        });

        if (error) {
          setStatus("error");
          setMessage(getOtpRequestErrorMessage(error.message));
        } else {
          setAwaitingOtp(true);
          setOtp("");
          setStatus("success");
          setMessage("Code sent. Enter the 6-digit code from your email.");
        }
      } catch (error) {
        setStatus("error");
        setMessage(error instanceof Error ? error.message : "Supabase sign-in failed.");
      }
    });
  }

  function verifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedEmail = email.trim();
    const trimmedOtp = otp.trim();

    if (!isValidLoginEmail(trimmedEmail)) {
      setStatus("error");
      setMessage("Enter a valid email address before verifying the code.");
      return;
    }

    if (!isValidOtp(trimmedOtp)) {
      setStatus("error");
      setMessage("Enter a valid 6-digit code.");
      return;
    }

    startTransition(async () => {
      try {
        setStatus("idle");
        setMessage("Verifying code...");
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.auth.verifyOtp({
          email: trimmedEmail,
          token: trimmedOtp,
          type: "email",
        });

        if (error) {
          setStatus("error");
          setMessage(error.message);
          return;
        }

        setStatus("success");
        setMessage("Verified. Redirecting to your workspace...");
        router.replace("/app");
      } catch (error) {
        setStatus("error");
        setMessage(error instanceof Error ? error.message : "Code verification failed.");
      }
    });
  }

  return (
    <form className="mt-6 grid gap-4" onSubmit={awaitingOtp ? verifyOtp : requestOtp}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="email">Email address</FieldLabel>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoComplete="email"
              className="pl-9"
              disabled={isPending || isCheckingSession}
              id="email"
              onChange={(event) => {
                setEmail(event.target.value);
                if (status === "error") {
                  setStatus("idle");
                  setMessage(awaitingOtp ? "Enter the code from your email." : "Enter your email to request a secure sign-in code.");
                }
              }}
              placeholder="you@example.com"
              type="email"
              value={email}
            />
          </div>
          <FieldDescription>We’ll send a one-time code to this inbox.</FieldDescription>
        </Field>
        {awaitingOtp && (
          <Field>
            <FieldLabel htmlFor="otp">6-digit code</FieldLabel>
            <Input
              autoComplete="one-time-code"
              disabled={isPending || isCheckingSession}
              id="otp"
              inputMode="numeric"
              maxLength={6}
              onChange={(event) => {
                const digitsOnly = event.target.value.replace(/\D/g, "");
                setOtp(digitsOnly.slice(0, 6));
                if (status === "error") {
                  setStatus("idle");
                  setMessage("Enter the code from your email.");
                }
              }}
              placeholder="123456"
              value={otp}
            />
            <FieldDescription>Use the code from the latest email. Codes are one-time use.</FieldDescription>
          </Field>
        )}
      </FieldGroup>

      <Button disabled={isPending || isCheckingSession || !email.trim() || (awaitingOtp && otp.trim().length !== 6)} type="submit">
        {(isPending || isCheckingSession) && <Loader2 data-icon="inline-start" className="animate-spin" />}
        {isCheckingSession
          ? "Checking session"
          : isPending
            ? awaitingOtp
              ? "Verifying code"
              : "Sending code"
            : awaitingOtp
              ? "Verify code"
              : "Send code"}
      </Button>

      <Alert variant={status === "error" ? "destructive" : "default"} className={status === "idle" ? "bg-muted/40" : undefined}>
        {status === "error" ? <AlertCircle /> : <CheckCircle2 />}
        <AlertTitle>{status === "success" ? "Check your inbox" : status === "error" ? "Sign-in needs attention" : "Secure email sign-in"}</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
      </Alert>
    </form>
  );
}
