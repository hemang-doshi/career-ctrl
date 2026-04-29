import { afterEach, describe, expect, it, vi } from "vitest";

let generatedText = "{}";
let generatedError: Error | null = null;

vi.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: class {
    getGenerativeModel() {
      return {
        generateContent: vi.fn(async () => {
          if (generatedError) throw generatedError;
          return {
            response: {
              text: () => generatedText,
            },
          };
        }),
      };
    }
  },
  SchemaType: {
    ARRAY: "array",
    BOOLEAN: "boolean",
    INTEGER: "integer",
    NUMBER: "number",
    OBJECT: "object",
    STRING: "string",
  },
}));

describe("AI adapter", () => {
  afterEach(() => {
    generatedText = "{}";
    generatedError = null;
    vi.unstubAllEnvs();
  });

  it("uses Gemini JSON extraction when page text is available", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generatedText = JSON.stringify({
      title: "Staff Platform Engineer",
      company: "Nimbus Labs",
      location: "Remote",
      description:
        "Nimbus Labs is hiring a Staff Platform Engineer to build TypeScript, React, and Supabase workflows.",
      confidence: {
        title: 0.94,
        company: 0.92,
        location: 0.8,
        description: 0.91,
      },
    });

    const { extractJobFromPage } = await import("./ai-adapter");
    const draft = await extractJobFromPage(
      "https://jobs.lever.co/nimbus/staff-platform-engineer",
      "Nimbus Labs is hiring a Staff Platform Engineer to build TypeScript, React, and Supabase workflows.",
    );

    expect(draft.title).toBe("Staff Platform Engineer");
    expect(draft.company).toBe("Nimbus Labs");
    expect(draft.description).toContain("Supabase workflows");
    expect(draft.confidence.description).toBeGreaterThan(0.9);
  });

  it("falls back to deterministic standalone resume analysis when Gemini returns invalid JSON", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generatedText = "not-json";

    const { analyzeWithGeminiOrFallback } = await import("./ai-adapter");
    const analysis = await analyzeWithGeminiOrFallback({
      resumeText:
        "Product Engineer\nExperience\nBuilt React TypeScript dashboards and improved workflow speed by 32%.\nSkills\nReact, TypeScript, Supabase",
    });

    expect(analysis.overallScore).toBeGreaterThan(0);
    expect(analysis.prioritizedRewriteActions.length).toBeGreaterThan(0);
  });

  it("falls back to deterministic standalone resume analysis when Gemini throws", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generatedError = new Error("Unexpected end of JSON input");

    const { analyzeWithGeminiOrFallback } = await import("./ai-adapter");
    const analysis = await analyzeWithGeminiOrFallback({
      resumeText:
        "Product Engineer\nExperience\nBuilt React TypeScript dashboards and improved workflow speed by 32%.\nSkills\nReact, TypeScript, Supabase",
    });

    expect(analysis.overallScore).toBeGreaterThan(0);
    expect(analysis.prioritizedRewriteActions.length).toBeGreaterThan(0);
  });
});
