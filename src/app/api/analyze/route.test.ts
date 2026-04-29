import { describe, expect, it, vi } from "vitest";
import { POST } from "./route";

describe("POST /api/analyze", () => {
  it("rejects empty resume text", async () => {
    const response = await POST(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        body: JSON.stringify({ resumeText: "   " }),
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "resumeText is required",
    });
  });

  it("analyzes a resume without requiring a job description", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");

    const response = await POST(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        body: JSON.stringify({
          resumeText:
            "Product Engineer\nExperience\nBuilt React and TypeScript dashboards that reduced review time by 35%.\nSkills\nReact, TypeScript, Supabase",
        }),
      }),
    );

    const body = (await response.json()) as {
      analysis: { overallScore: number; prioritizedRewriteActions: string[] };
    };

    expect(response.status).toBe(200);
    expect(body.analysis.overallScore).toBeGreaterThan(0);
    expect(body.analysis.prioritizedRewriteActions.length).toBeGreaterThan(0);
  });
});
