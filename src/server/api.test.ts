import { afterEach, describe, expect, it } from "vitest";
import { requireCronSecret } from "./api";

const originalCronSecret = process.env.CRON_SECRET;

afterEach(() => {
  process.env.CRON_SECRET = originalCronSecret;
});

describe("requireCronSecret", () => {
  it("accepts header-based cron secrets", () => {
    process.env.CRON_SECRET = "super-secret";

    expect(() =>
      requireCronSecret(
        new Request("https://careerctrl.test/api/ingestion/cron", {
          method: "POST",
          headers: { authorization: "Bearer super-secret" },
        }),
      ),
    ).not.toThrow();

    expect(() =>
      requireCronSecret(
        new Request("https://careerctrl.test/api/ingestion/cron", {
          method: "POST",
          headers: { "x-cron-secret": "super-secret" },
        }),
      ),
    ).not.toThrow();
  });

  it("rejects query-string cron secrets", () => {
    process.env.CRON_SECRET = "super-secret";

    let error: unknown;
    try {
      requireCronSecret(
        new Request("https://careerctrl.test/api/ingestion/cron?secret=super-secret", {
          method: "POST",
        }),
      );
    } catch (caught) {
      error = caught;
    }

    expect(error).toMatchObject({
      code: "cron_forbidden",
      status: 403,
    });
  });
});
