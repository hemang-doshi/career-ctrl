import { NextResponse } from "next/server";
import { type Job } from "@/lib/career-data";
import { ingestJobCapture } from "@/lib/job-ingestion";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      url?: string;
      pageText?: string;
      jobDescription?: string;
      existingJobs?: Job[];
    };

    if (!body.url) {
      return NextResponse.json({ error: "url is required" }, { status: 400 });
    }

    const result = await ingestJobCapture({
      url: body.url,
      pageText: body.pageText,
      jobDescription: body.jobDescription,
      existingJobs: body.existingJobs ?? [],
    });

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Capture failed." },
      { status: 400 },
    );
  }
}
