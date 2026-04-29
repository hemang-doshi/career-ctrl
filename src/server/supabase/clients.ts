import "server-only";

import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

const PUBLIC_SUPABASE_ENV = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
] as const;

const SERVICE_ROLE_ENV = ["SUPABASE_SERVICE_ROLE_KEY"] as const;

export class SupabaseConfigurationError extends Error {
  readonly missing: string[];

  constructor(missing: string[]) {
    super(`Missing Supabase configuration: ${missing.join(", ")}`);
    this.name = "SupabaseConfigurationError";
    this.missing = missing;
  }
}

export function getSupabaseServerEnvStatus(options: { requireServiceRole?: boolean } = {}) {
  const required = options.requireServiceRole
    ? [...PUBLIC_SUPABASE_ENV, ...SERVICE_ROLE_ENV]
    : [...PUBLIC_SUPABASE_ENV];
  const missing = required.filter((key) => !process.env[key]);

  return {
    configured: missing.length === 0,
    missing,
    required,
  };
}

export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  const status = getSupabaseServerEnvStatus();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!status.configured || !url || !anonKey) {
    throw new SupabaseConfigurationError([...status.missing]);
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components can read but not write cookies. Route Handlers can write them.
        }
      },
    },
  }) as SupabaseClient;
}

export function createSupabaseServiceRoleClient(): SupabaseClient {
  const status = getSupabaseServerEnvStatus({ requireServiceRole: true });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!status.configured || !url || !serviceRoleKey) {
    throw new SupabaseConfigurationError([...status.missing]);
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }) as SupabaseClient;
}
