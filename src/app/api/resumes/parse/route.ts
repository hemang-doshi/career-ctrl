import { NextResponse } from "next/server";
import { handleApiError, requireAuthenticatedUser } from "@/server/api";
import {
  assertResumeFileSupported,
  assertResumeRequestSupported,
  parseResumeContentLengthHeader,
} from "@/server/career/resume-parse";

export async function POST(request: Request) {
  try {
    await requireAuthenticatedUser();
    const contentLength = parseResumeContentLengthHeader(
      request.headers.get("content-length"),
    );
    assertResumeRequestSupported({
      contentType: request.headers.get("content-type"),
      contentLength,
    });

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "file is required" }, { status: 400 });
    }

    assertResumeFileSupported(file);

    if (file.type === "text/plain") {
      return NextResponse.json({ text: await file.text() });
    }

    if (file.type === "application/pdf") {
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: await file.arrayBuffer() });
      try {
        const parsed = await parser.getText();
        return NextResponse.json({ text: parsed.text });
      } finally {
        await parser.destroy();
      }
    }

    return NextResponse.json(
      { error: "Only PDF and plain text resumes are supported" },
      { status: 415 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
