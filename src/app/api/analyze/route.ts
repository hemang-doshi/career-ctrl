import { NextResponse } from "next/server";
import { analyzeWithGeminiOrFallback } from "@/lib/ai-adapter";
import { handleApiError, requireAuthenticatedUser } from "@/server/api";

export async function POST(request: Request) {
  try {
    await requireAuthenticatedUser();
    const body = (await request.json()) as {
      resumeText?: string;
      jobDescription?: string;
    };

    if (!body.resumeText || !body.jobDescription) {
      return NextResponse.json(
        { error: "resumeText and jobDescription are required" },
        { status: 400 },
      );
    }

    const analysis = await analyzeWithGeminiOrFallback({
      resumeText: body.resumeText,
      jobDescription: body.jobDescription,
    });

    return NextResponse.json({ analysis });
  } catch (error) {
    return handleApiError(error);
  }
}
