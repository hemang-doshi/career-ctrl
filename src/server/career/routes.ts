import { NextResponse } from "next/server";
import { handleApiError, ok, readJson, requireAuthenticatedUser } from "@/server/api";
import { SupabaseCareerRepository } from "./supabase-repository";

export async function withCareerRepository<T>(
  handler: (context: {
    repository: SupabaseCareerRepository;
    userId: string;
  }) => Promise<T>,
) {
  try {
    const { supabase, user } = await requireAuthenticatedUser();
    return ok(await handler({ repository: new SupabaseCareerRepository(supabase), userId: user.id }));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function readBody<T>(request: Request): Promise<T> {
  return readJson<T>(request);
}

export function redirectTo(url: string) {
  return NextResponse.redirect(url, { status: 303 });
}
