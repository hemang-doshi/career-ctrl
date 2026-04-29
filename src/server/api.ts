import { NextResponse } from "next/server";
import { CareerServiceError } from "./career/services";

export class ApiRequestError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, options: { code?: string; status?: number; details?: unknown } = {}) {
    super(message);
    this.name = "ApiRequestError";
    this.code = options.code ?? "api_request_error";
    this.status = options.status ?? 500;
    this.details = options.details;
  }
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, init);
}

export function fail(status: number, code: string, message: string, details?: unknown) {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        message,
        ...(details === undefined ? {} : { details }),
      },
    },
    { status },
  );
}

export function handleApiError(error: unknown) {
  if (error instanceof ApiRequestError || error instanceof CareerServiceError) {
    return fail(error.status, error.code, error.message, error.details);
  }
  if (isSupabaseConfigurationError(error)) {
    return fail(503, "supabase_setup_incomplete", error.message, { missing: error.missing });
  }

  return fail(
    500,
    "careerctrl_api_error",
    error instanceof Error ? error.message : "CareerCtrl API request failed.",
  );
}

function isSupabaseConfigurationError(
  error: unknown,
): error is Error & { missing: string[] } {
  return (
    error instanceof Error &&
    error.name === "SupabaseConfigurationError" &&
    Array.isArray((error as { missing?: unknown }).missing)
  );
}

export async function readJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new ApiRequestError("Request body must be valid JSON.", {
      code: "invalid_json",
      status: 400,
    });
  }
}

export async function requireAuthenticatedUser() {
  const { createSupabaseServerClient } = await import("./supabase/clients");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    throw new ApiRequestError("Sign in is required before this workspace data can load.", {
      code: "auth_required",
      status: 401,
      details: error?.message,
    });
  }

  return { supabase, user: data.user };
}

export function requireCronSecret(request: Request) {
  const configured = process.env.CRON_SECRET;
  if (!configured) {
    throw new ApiRequestError("CRON_SECRET must be configured before ingestion endpoints can run.", {
      code: "cron_secret_missing",
      status: 503,
    });
  }

  const header = request.headers.get("x-cron-secret");
  const authorization = request.headers.get("authorization");
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const supplied = header ?? bearer;

  if (supplied !== configured) {
    throw new ApiRequestError("This ingestion endpoint requires a valid cron secret.", {
      code: "cron_forbidden",
      status: 403,
    });
  }
}
