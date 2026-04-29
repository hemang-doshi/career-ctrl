function normalizeResumeParagraphs(input: string) {
  const normalized = input
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, " ")
    .replace(/\r\n?/g, "\n");

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .split("\n")
        .map((line) => line.replace(/[\t\f\v ]+/g, " ").trim())
        .filter(Boolean)
        .join("\n"),
    )
    .filter(Boolean);

  return paragraphs.join("\n\n").trim();
}

async function extractPdfText(bytes: ArrayBuffer) {
  await import("pdf-parse/worker");
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: bytes });
  try {
    const parsed = await parser.getText();
    return parsed.text;
  } finally {
    await parser.destroy();
  }
}

export async function extractResumeText(input: {
  mimeType: string;
  bytes: ArrayBuffer;
}) {
  const rawText =
    input.mimeType === "text/plain"
      ? new TextDecoder().decode(input.bytes)
      : await extractPdfText(input.bytes);

  return normalizeResumeParagraphs(rawText);
}

export function buildResumeTextDiagnostics(text: string) {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const lines = trimmed ? trimmed.split("\n").filter(Boolean).length : 0;
  const paragraphs = trimmed ? trimmed.split(/\n{2,}/).filter(Boolean).length : 0;

  return {
    characterCount: text.length,
    wordCount: words,
    lineCount: lines,
    paragraphCount: paragraphs,
  };
}
