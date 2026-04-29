import { createBrowserClient } from "@supabase/ssr";

const PUBLIC_SUPABASE_ENV = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
] as const;

const PUBLIC_SUPABASE_CONFIG = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
} as const;

export class SupabaseSetupError extends Error {
  readonly missing: string[];

  constructor(missing: string[]) {
    super(`Missing Supabase configuration: ${missing.join(", ")}`);
    this.name = "SupabaseSetupError";
    this.missing = missing;
  }
}

export function getSupabasePublicEnvStatus() {
  const missing = PUBLIC_SUPABASE_ENV.filter((key) => !PUBLIC_SUPABASE_CONFIG[key]);

  return {
    configured: missing.length === 0,
    missing,
    required: PUBLIC_SUPABASE_ENV,
  };
}

export function createSupabaseBrowserClient() {
  const url = PUBLIC_SUPABASE_CONFIG.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = PUBLIC_SUPABASE_CONFIG.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const status = getSupabasePublicEnvStatus();

  if (!status.configured || !url || !anonKey) {
    throw new SupabaseSetupError([...status.missing]);
  }

  return createBrowserClient(url, anonKey);
}
