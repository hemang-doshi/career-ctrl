import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createTailoredResumeVersion,
  selectTailoredResumeVersion,
} from "./apply-prep-service";

type QueryResult = {
  data?: unknown;
  error?: {
    code?: string | null;
    details?: string | null;
    hint?: string | null;
    message?: string | null;
  } | null;
  count?: number | null;
};

function createQuery(result: QueryResult) {
  const promise = Promise.resolve(result);

  return {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    order() {
      return this;
    },
    limit() {
      return this;
    },
    update() {
      return this;
    },
    insert() {
      return this;
    },
    maybeSingle() {
      return promise;
    },
    single() {
      return promise;
    },
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
    finally: promise.finally.bind(promise),
  };
}

function createSupabaseMock(expectedTables: Array<{ table: string; result: QueryResult }>) {
  const queue = [...expectedTables];

  return {
    from(table: string) {
      const next = queue.shift();
      if (!next) {
        throw new Error(`Unexpected query for table ${table}`);
      }
      expect(table).toBe(next.table);
      return createQuery(next.result);
    },
  } as unknown as SupabaseClient;
}

describe("apply-prep-service missing tailored_resume_versions table handling", () => {
  it("returns an actionable migration error when tailored resume creation hits a schema-cache miss", async () => {
    const supabase = createSupabaseMock([
      {
        table: "applications",
        result: {
          data: {
            id: "app-1",
            job_id: "job-1",
            jobs: {
              title: "Product Engineer",
              company: "CareerCtrl",
              description: "Build product features.",
            },
          },
          error: null,
        },
      },
      {
        table: "resumes",
        result: {
          data: {
            id: "resume-1",
            extracted_text: "Built systems that shipped quickly.",
            original_filename: "resume.pdf",
          },
          error: null,
        },
      },
      {
        table: "tailored_resume_versions",
        result: {
          count: 0,
          error: null,
        },
      },
      {
        table: "tailored_resume_versions",
        result: {
          error: null,
        },
      },
      {
        table: "tailored_resume_versions",
        result: {
          data: null,
          error: {
            code: "PGRST205",
            message:
              "Could not find the table 'public.tailored_resume_versions' in the schema cache",
          },
        },
      },
    ]);

    await expect(
      createTailoredResumeVersion({
        supabase,
        userId: "user-1",
        applicationId: "app-1",
      }),
    ).rejects.toThrow(
      "Tailored resume storage is unavailable because the tailored_resume_versions table is missing. Apply supabase/migrations/0008_tailored_resumes_auto_apply_runs.sql and rerun the migration.",
    );
  });

  it("returns an actionable migration error when tailored resume selection hits a missing relation", async () => {
    const supabase = createSupabaseMock([
      {
        table: "applications",
        result: {
          data: {
            id: "app-1",
            job_id: "job-1",
            jobs: {
              title: "Product Engineer",
              company: "CareerCtrl",
              description: "Build product features.",
            },
          },
          error: null,
        },
      },
      {
        table: "tailored_resume_versions",
        result: {
          error: {
            code: "42P01",
            message: 'relation "public.tailored_resume_versions" does not exist',
          },
        },
      },
    ]);

    await expect(
      selectTailoredResumeVersion({
        supabase,
        userId: "user-1",
        applicationId: "app-1",
        versionId: "trv-1",
      }),
    ).rejects.toThrow(
      "Tailored resume storage is unavailable because the tailored_resume_versions table is missing. Apply supabase/migrations/0008_tailored_resumes_auto_apply_runs.sql and rerun the migration.",
    );
  });
});
