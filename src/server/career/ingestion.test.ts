import { describe, expect, it } from "vitest";
import {
  CANONICAL_KEY_LOOKUP_CHUNK_SIZE,
  findExistingCanonicalKeys,
  normalizeGenericJob,
} from "./ingestion";

describe("ingestion dedupe lookups", () => {
  it("chunks canonical key checks so large source feeds do not create oversized PostgREST URLs", async () => {
    const queriedChunks: string[][] = [];
    const keys = Array.from(
      { length: CANONICAL_KEY_LOOKUP_CHUNK_SIZE * 2 + 5 },
      (_, index) => `greenhouse:${index}`,
    );

    const supabase = {
      from(table: string) {
        expect(table).toBe("global_jobs");
        return {
          select(columns: string) {
            expect(columns).toBe("canonical_key");
            return {
              in(column: string, chunk: string[]) {
                expect(column).toBe("canonical_key");
                queriedChunks.push(chunk);
                return Promise.resolve({
                  data: chunk.includes("greenhouse:101")
                    ? [{ canonical_key: "greenhouse:101" }]
                    : [],
                  error: null,
                });
              },
            };
          },
        };
      },
    };

    const existing = await findExistingCanonicalKeys(supabase as never, keys);

    expect(queriedChunks.length).toBe(3);
    expect(queriedChunks.every((chunk) => chunk.length <= CANONICAL_KEY_LOOKUP_CHUNK_SIZE)).toBe(
      true,
    );
    expect(existing).toEqual(new Set(["greenhouse:101"]));
  });

  it("uses numeric ATS ids for canonical keys instead of long source URLs", () => {
    const job = normalizeGenericJob(
      {
        id: 123456789,
        title: "Staff Engineer",
        company: "Acme",
        absolute_url:
          "https://boards.greenhouse.io/acme/jobs/123456789?gh_src=very-long-source-token-that-should-not-be-in-the-key",
      },
      "greenhouse",
    );

    expect(job.canonicalKey).toBe("greenhouse:123456789");
  });
});
