import { afterEach, describe, expect, it, vi } from "vitest";
import { isMissingOpportunitiesTableError } from "./career-store";
import { createSupabaseBrowserClient } from "./supabase";

describe("workspace live-mode configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("throws instead of entering demo fallback when Supabase env is missing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    expect(() => createSupabaseBrowserClient()).toThrow(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY",
    );
  });
});

describe("isMissingOpportunitiesTableError", () => {
  it("detects PostgREST schema-cache misses for public.opportunities", () => {
    expect(
      isMissingOpportunitiesTableError({
        code: "PGRST205",
        message: "Could not find the table 'public.opportunities' in the schema cache",
      }),
    ).toBe(true);
  });

  it("detects postgres relation-does-not-exist for opportunities", () => {
    expect(
      isMissingOpportunitiesTableError({
        code: "42P01",
        message: "relation \"public.opportunities\" does not exist",
      }),
    ).toBe(true);
  });

  it("does not hide unrelated query failures", () => {
    expect(
      isMissingOpportunitiesTableError({
        code: "PGRST205",
        message: "Could not find the table 'public.jobs' in the schema cache",
      }),
    ).toBe(false);
    expect(
      isMissingOpportunitiesTableError({
        code: "42501",
        message: "permission denied for table opportunities",
      }),
    ).toBe(false);
  });
});
