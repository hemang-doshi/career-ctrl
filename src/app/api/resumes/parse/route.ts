import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }

  if (file.type === "text/plain") {
    return NextResponse.json({ text: await file.text() });
  }

  if (file.type === "application/pdf") {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: await file.arrayBuffer() });
    const parsed = await parser.getText();
    await parser.destroy();
    return NextResponse.json({ text: parsed.text });
  }

  return NextResponse.json(
    { error: "Only PDF and plain text resumes are supported" },
    { status: 415 },
  );
}
