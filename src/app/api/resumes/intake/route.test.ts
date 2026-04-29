import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  supabase: undefined as unknown,
  createSupabaseServerClient: vi.fn(),
  analyzeWithGeminiOrFallback: vi.fn(),
  uploadedBody: undefined as BodyInit | undefined,
}));

vi.mock("@/lib/supabase-server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));

vi.mock("@/lib/ai-adapter", () => ({
  analyzeWithGeminiOrFallback: mocks.analyzeWithGeminiOrFallback,
}));

function formRequest(file?: File) {
  const formData = new FormData();
  if (file) formData.append("file", file);

  return new Request("http://localhost/api/resumes/intake", {
    method: "POST",
    body: formData,
  });
}

function analysis() {
  return {
    overallScore: 78,
    summary: "Strong baseline with clearer impact needed.",
    sectionScores: {
      positioning: 80,
      clarity: 75,
      impact: 70,
      credibility: 82,
      atsReadiness: 85,
    },
    strengths: ["Clear technical stack"],
    weaknesses: ["Needs more quantified outcomes"],
    impactGaps: ["Add measurable product impact"],
    clarityIssues: [],
    prioritizedRewriteActions: ["Quantify the strongest project"],
    atsView: {
      detectedSections: ["experience", "skills"],
      parseWarnings: [],
      plainTextPreview: "Product Engineer",
    },
  };
}

function testPdfBytes() {
  return new TextEncoder().encode(
    [
      "%PDF-1.4",
      "1 0 obj",
      "<< /Type /Catalog /Pages 2 0 R >>",
      "endobj",
      "2 0 obj",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "endobj",
      "3 0 obj",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
      "endobj",
      "4 0 obj",
      "<< /Length 134 >>",
      "stream",
      "BT",
      "/F1 14 Tf",
      "72 720 Td",
      "(Product Engineer Resume) Tj",
      "0 -24 Td",
      "(Built React dashboards and improved workflow speed by 35 percent.) Tj",
      "ET",
      "endstream",
      "endobj",
      "5 0 obj",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
      "endobj",
      "xref",
      "0 6",
      "0000000000 65535 f ",
      "0000000009 00000 n ",
      "0000000058 00000 n ",
      "0000000115 00000 n ",
      "0000000241 00000 n ",
      "0000000426 00000 n ",
      "trailer",
      "<< /Size 6 /Root 1 0 R >>",
      "startxref",
      "496",
      "%%EOF",
      "",
    ].join("\n"),
  );
}

function supabaseMock(options?: {
  analysisInsertError?: string;
  uploadError?: string;
  previewUrlError?: string;
}) {
  let resumeRow = {
    id: "resume-1",
    original_filename: "resume.txt",
    extracted_text:
      "Product Engineer\nExperience\nBuilt React dashboards that reduced review time by 35%.\nSkills\nReact",
    parsed_json: {},
    file_path: "user-1/resume-1/current.txt" as string | null,
    mime_type: "text/plain",
  };

  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: "user-1", email: "user@example.com" } },
        error: null,
      })),
    },
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn(async (_path: string, body: BodyInit) => {
          mocks.uploadedBody = body;
          return {
            data: options?.uploadError ? null : { path: resumeRow.file_path },
            error: options?.uploadError ? { message: options.uploadError } : null,
          };
        }),
        createSignedUrl: vi.fn(async () => ({
          data: options?.previewUrlError
            ? null
            : { signedUrl: "https://storage.example/resume.txt?token=abc" },
          error: options?.previewUrlError ? { message: options.previewUrlError } : null,
        })),
      })),
    },
    from: vi.fn((table: string) => {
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

      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => ({
              limit: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({ data: null, error: null })),
              })),
            })),
          })),
        })),
        insert: vi.fn((payload: Record<string, unknown>) => {
          resumeRow = {
            id: String(payload.id ?? "resume-1"),
            original_filename: String(payload.original_filename ?? "resume.txt"),
            extracted_text: String(payload.extracted_text ?? ""),
            parsed_json: {},
            file_path:
              typeof payload.file_path === "string" ? payload.file_path : null,
            mime_type: String(payload.mime_type ?? "text/plain"),
          };

          return {
            select: vi.fn(() => ({
              single: vi.fn(async () => ({ data: resumeRow, error: null })),
            })),
          };
        }),
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              select: vi.fn(() => ({
                single: vi.fn(async () => ({ data: resumeRow, error: null })),
              })),
            })),
          })),
        })),
      };
    }),
  };
}

describe("POST /api/resumes/intake", () => {
  afterEach(() => {
    mocks.uploadedBody = undefined;
    vi.resetAllMocks();
  });

  it("rejects requests without a file", async () => {
    const { POST } = await import("./route");
    const response = await POST(formRequest());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Upload a PDF or plain text resume file.",
    });
  });

  it("rejects unsupported files", async () => {
    const { POST } = await import("./route");
    const response = await POST(
      formRequest(new File(["hello"], "resume.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" })),
    );

    expect(response.status).toBe(415);
  });

  it("rejects empty extracted text", async () => {
    const { POST } = await import("./route");
    const response = await POST(formRequest(new File(["   "], "resume.txt", { type: "text/plain" })));

    expect(response.status).toBe(422);
  });

  it("saves a text resume, stores analysis, and returns a preview URL", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(supabaseMock());
    mocks.analyzeWithGeminiOrFallback.mockResolvedValue(analysis());

    const { POST } = await import("./route");
    const response = await POST(
      formRequest(
        new File(
          [
            "Product Engineer\nExperience\nBuilt React dashboards that reduced review time by 35%.\nSkills\nReact",
          ],
          "resume.txt",
          { type: "text/plain" },
        ),
      ),
    );
    const body = (await response.json()) as {
      resume: { id: string; filePath: string; previewUrl: string; analysisStatus: string };
      analysis: { overallScore: number };
      previewUrl: string;
    };

    expect(response.status).toBe(200);
    expect(body.resume.id).toMatch(/[0-9a-f-]{36}/);
    expect(body.resume.filePath).toBe(`user-1/${body.resume.id}/current.txt`);
    expect(body.resume.previewUrl).toContain("token=abc");
    expect(body.resume.analysisStatus).toBe("ready");
    expect(body.analysis.overallScore).toBe(78);
    expect(mocks.uploadedBody).toBeInstanceOf(File);
  });

  it("parses and stores a PDF resume without reusing a detached parse buffer", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(supabaseMock());
    mocks.analyzeWithGeminiOrFallback.mockResolvedValue(analysis());

    const { POST } = await import("./route");
    const response = await POST(
      formRequest(
        new File([testPdfBytes()], "resume.pdf", {
          type: "application/pdf",
        }),
      ),
    );
    const body = (await response.json()) as {
      resume: { text: string; mimeType: string; analysisStatus: string };
      analysis: { overallScore: number };
    };

    expect(response.status).toBe(200);
    expect(body.resume.text).toContain("Product Engineer Resume");
    expect(body.resume.mimeType).toBe("application/pdf");
    expect(body.resume.analysisStatus).toBe("ready");
    expect(body.analysis.overallScore).toBe(78);
    expect(mocks.uploadedBody).toBeInstanceOf(File);
    expect((mocks.uploadedBody as File).size).toBeGreaterThan(0);
  });

  it("returns JSON on unexpected server exceptions", async () => {
    mocks.createSupabaseServerClient.mockRejectedValue(new Error("database offline"));

    const { POST } = await import("./route");
    const response = await POST(
      formRequest(
        new File(
          [
            "Product Engineer\nExperience\nBuilt React dashboards that reduced review time by 35%.\nSkills\nReact",
          ],
          "resume.txt",
          { type: "text/plain" },
        ),
      ),
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Resume intake failed: database offline",
    });
  });

  it("keeps intake successful when analysis history persistence fails", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(
      supabaseMock({ analysisInsertError: "insert violates row-level security policy" }),
    );
    mocks.analyzeWithGeminiOrFallback.mockResolvedValue(analysis());

    const { POST } = await import("./route");
    const response = await POST(
      formRequest(
        new File(
          [
            "Product Engineer\nExperience\nBuilt React dashboards that reduced review time by 35%.\nSkills\nReact",
          ],
          "resume.txt",
          { type: "text/plain" },
        ),
      ),
    );
    const body = (await response.json()) as {
      resume?: { id: string; analysisStatus: string };
      analysis?: { overallScore: number };
      warning?: string;
    };

    expect(response.status).toBe(200);
    expect(body.resume?.analysisStatus).toBe("ready");
    expect(body.analysis?.overallScore).toBe(78);
    expect(body.warning).toContain("analysis history could not be stored");
  });

  it("keeps intake successful when storage upload fails", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(
      supabaseMock({ uploadError: "new row violates row-level security policy for table objects" }),
    );
    mocks.analyzeWithGeminiOrFallback.mockResolvedValue(analysis());

    const { POST } = await import("./route");
    const response = await POST(
      formRequest(
        new File(
          [
            "Product Engineer\nExperience\nBuilt React dashboards that reduced review time by 35%.\nSkills\nReact",
          ],
          "resume.txt",
          { type: "text/plain" },
        ),
      ),
    );
    const body = (await response.json()) as {
      resume?: { analysisStatus: string; filePath?: string; previewUrl?: string };
      analysis?: { overallScore: number };
      warning?: string;
      previewUrl?: string;
    };

    expect(response.status).toBe(200);
    expect(body.resume?.analysisStatus).toBe("ready");
    expect(body.resume?.filePath).toBeUndefined();
    expect(body.resume?.previewUrl).toBeUndefined();
    expect(body.previewUrl).toBeUndefined();
    expect(body.analysis?.overallScore).toBe(78);
    expect(body.warning).toContain("Resume file could not be stored in storage");
  });

  it("keeps intake successful when preview URL generation fails", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(
      supabaseMock({ previewUrlError: "Object not found" }),
    );
    mocks.analyzeWithGeminiOrFallback.mockResolvedValue(analysis());

    const { POST } = await import("./route");
    const response = await POST(
      formRequest(
        new File(
          [
            "Product Engineer\nExperience\nBuilt React dashboards that reduced review time by 35%.\nSkills\nReact",
          ],
          "resume.txt",
          { type: "text/plain" },
        ),
      ),
    );
    const body = (await response.json()) as {
      resume?: { analysisStatus: string; previewUrl?: string };
      analysis?: { overallScore: number };
      warning?: string;
      previewUrl?: string;
    };

    expect(response.status).toBe(200);
    expect(body.resume?.analysisStatus).toBe("ready");
    expect(body.resume?.previewUrl).toBeUndefined();
    expect(body.previewUrl).toBeUndefined();
    expect(body.analysis?.overallScore).toBe(78);
    expect(body.warning).toContain("Resume preview could not be prepared");
  });
});
