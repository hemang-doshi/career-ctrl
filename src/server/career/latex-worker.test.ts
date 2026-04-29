import { describe, expect, it } from "vitest";
import { drainLatexCompileTasks } from "./latex-worker";

describe("drainLatexCompileTasks", () => {
  it("fails a compile task whose artifact owner does not match the resume owner before uploading", async () => {
    const updates: Array<Record<string, unknown>> = [];
    let uploadCalled = false;
    const supabase = {
      from(table: string) {
        if (table !== "latex_compile_artifacts") {
          throw new Error(`Unexpected table ${table}`);
        }
        return createQuery({
          data: [
            {
              id: "artifact-1",
              user_id: "attacker-user",
              resume_version_id: "resume-1",
              resume_versions: {
                id: "resume-1",
                user_id: "owner-user",
                name: "Owner resume",
                tex_source: "\\resume{}",
              },
            },
          ],
          error: null,
        }, updates);
      },
      storage: {
        createBucket: async () => null,
        from() {
          return {
            upload: async () => {
              uploadCalled = true;
              return { error: null };
            },
          };
        },
      },
    };

    const result = await drainLatexCompileTasks(supabase as never, { limit: 1 });

    expect(result.results).toEqual([
      {
        artifactId: "artifact-1",
        status: "failed",
        error: "Compile artifact owner does not match resume version owner.",
      },
    ]);
    expect(uploadCalled).toBe(false);
    expect(updates).toContainEqual(
      expect.objectContaining({
        status: "failed",
        error_summary: "Compile artifact owner does not match resume version owner.",
      }),
    );
  });
});

function createQuery(result: unknown, updates: Array<Record<string, unknown>>) {
  const query = {
    select() {
      return query;
    },
    eq() {
      return query;
    },
    order() {
      return query;
    },
    limit() {
      return query;
    },
    update(patch: Record<string, unknown>) {
      updates.push(patch);
      return query;
    },
    then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return query;
}
