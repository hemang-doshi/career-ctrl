import { NextResponse } from "next/server";
import { extractJobFromPage } from "@/lib/ai-adapter";
import { handleApiError, requireAuthenticatedUser } from "@/server/api";

export async function POST(request: Request) {
  try {
    await requireAuthenticatedUser();
    const body = (await request.json()) as { url?: string; pageText?: string };

    if (!body.url) {
      return NextResponse.json({ error: "url is required" }, { status: 400 });
    }

    const draft = await extractJobFromPage(body.url, body.pageText);
    return NextResponse.json({ draft });
  } catch (error) {
    return handleApiError(error);
  }
}
