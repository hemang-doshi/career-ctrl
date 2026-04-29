import { NextResponse } from "next/server";
import { analyzeWithGeminiOrFallback } from "@/lib/ai-adapter";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    resumeText?: string;
  };

  if (!body.resumeText?.trim()) {
    return NextResponse.json(
      { error: "resumeText is required" },
      { status: 400 },
    );
  }

  const analysis = await analyzeWithGeminiOrFallback({
    resumeText: body.resumeText.trim(),
  });

  return NextResponse.json({ analysis });
}
