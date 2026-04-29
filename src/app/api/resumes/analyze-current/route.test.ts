import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  analyzeWithGeminiOrFallback: vi.fn(),
}));

vi.mock("@/lib/supabase-server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));

vi.mock("@/lib/ai-adapter", () => ({
  analyzeWithGeminiOrFallback: mocks.analyzeWithGeminiOrFallback,
}));

function analysis() {
  return {
    overallScore: 82,
    summary: "Strong baseline with tighter impact quantification needed.",
    sectionScores: {
      positioning: 80,
      clarity: 84,
      impact: 76,
      credibility: 83,
      atsReadiness: 87,
    },
    strengths: ["Clear technical depth"],
    weaknesses: ["Limited quantified impact"],
    impactGaps: ["Add measurable outcomes for top projects"],
    clarityIssues: [],
    prioritizedRewriteActions: ["Add one quantified impact bullet per role"],
    atsView: {
      detectedSections: ["experience", "skills"],
      parseWarnings: [],
      plainTextPreview: "Product Engineer",
    },
  };
}

function supabaseMock(options?: { resumeText?: string; analysisInsertError?: string }) {
  const resumeText =
    options?.resumeText ??
    "Product Engineer\nExperience\nBuilt React dashboards that reduced review time by 35%.\nSkills\nReact";

  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: "user-1", email: "user@example.com" } },
        error: null,
      })),
    },
    from: vi.fn((table: string) => {
      if (table === "resumes") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: vi.fn(() => ({
                limit: vi.fn(() => ({
                  maybeSingle: vi.fn(async () => ({
                    data: { id: "resume-1", extracted_text: resumeText },
                    error: null,
                  })),
                })),
              })),
            })),
          })),
        };
      }

      if (table === "analysis_runs") {
        return {
          insert: vi.fn(async () => ({
            data: null,
            error: options?.analysisInsertError
              ? { message: options.analysisInsertError }
              : null,
          })),
        };
      }

      throw new Error(`Unexpected table requested in test: ${table}`);
    }),
  };
}

describe("POST /api/resumes/analyze-current", () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("returns analysis when generation and persistence succeed", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(supabaseMock());
    mocks.analyzeWithGeminiOrFallback.mockResolvedValue(analysis());

    const { POST } = await import("./route");
    const response = await POST();
    const body = (await response.json()) as {
      analysis?: { overallScore: number };
      warning?: string;
    };

    expect(response.status).toBe(200);
    expect(body.analysis?.overallScore).toBe(82);
    expect(body.warning).toBeUndefined();
  });

  it("returns analysis with warning when persistence fails", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(
      supabaseMock({
        analysisInsertError: "insert violates row-level security policy",
      }),
    );
    mocks.analyzeWithGeminiOrFallback.mockResolvedValue(analysis());

    const { POST } = await import("./route");
    const response = await POST();
    const body = (await response.json()) as {
      analysis?: { overallScore: number };
      warning?: string;
    };

    expect(response.status).toBe(200);
    expect(body.analysis?.overallScore).toBe(82);
    expect(body.warning).toContain("analysis history could not be stored");
  });

  it("returns a JSON 500 when analysis throws unexpectedly", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(supabaseMock());
    mocks.analyzeWithGeminiOrFallback.mockRejectedValue(new Error("upstream model timeout"));

    const { POST } = await import("./route");
    const response = await POST();
    const body = (await response.json()) as {
      error?: string;
    };

    expect(response.status).toBe(500);
    expect(body.error).toContain("Resume analysis failed: upstream model timeout");
  });
});
