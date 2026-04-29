import { NextResponse } from "next/server";
import { extractResumeText } from "@/lib/resume-text";

export async function POST(request: Request) {
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }

  if (file.type === "text/plain" || file.type === "application/pdf") {
    const text = await extractResumeText({
      mimeType: file.type,
      bytes: await file.arrayBuffer(),
    });
    return NextResponse.json({ text });
  }

  return NextResponse.json(
    { error: "Only PDF and plain text resumes are supported" },
    { status: 415 },
  );
}
