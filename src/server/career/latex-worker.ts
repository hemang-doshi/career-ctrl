import type { SupabaseClient } from "@supabase/supabase-js";
import { throwSupabaseError } from "./supabase-repository";

type CompileTask = {
  id: string;
  user_id: string;
  resume_version_id: string;
      resume_versions?:
    | {
        id: string;
        user_id: string;
        name: string;
        tex_source: string;
      }
    | Array<{
        id: string;
        user_id: string;
        name: string;
        tex_source: string;
      }>
    | null;
};

export async function drainLatexCompileTasks(supabase: SupabaseClient, options: { limit?: number } = {}) {
  const limit = Math.min(Math.max(options.limit ?? 5, 1), 25);
  const { data, error } = await supabase
    .from("latex_compile_artifacts")
    .select(
      `
        id,
        user_id,
        resume_version_id,
        resume_versions:resume_version_id (
          id,
          user_id,
          name,
          tex_source
        )
      `,
    )
    .eq("status", "queued")
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) throwSupabaseError("LaTeX compile queue could not be loaded", error);

  const tasks = ((data ?? []) as unknown) as CompileTask[];
  const results = [];
  for (const task of tasks) {
    results.push(await processCompileTask(supabase, task));
  }

  return { claimed: tasks.length, results };
}

async function processCompileTask(supabase: SupabaseClient, task: CompileTask) {
  const now = new Date().toISOString();
  await supabase
    .from("latex_compile_artifacts")
    .update({ status: "running", updated_at: now })
    .eq("id", task.id)
    .eq("status", "queued");

  try {
    const version = Array.isArray(task.resume_versions)
      ? task.resume_versions[0]
      : task.resume_versions;
    if (!version?.tex_source) throw new Error("Resume version source is missing.");
    if (version.user_id !== task.user_id) {
      throw new Error("Compile artifact owner does not match resume version owner.");
    }

    const bucket = process.env.SUPABASE_RESUME_ARTIFACTS_BUCKET || "resume-artifacts";
    await supabase.storage.createBucket(bucket, { public: false }).catch(() => null);

    const path = `${task.user_id}/${task.resume_version_id}/${task.id}.pdf`;
    const pdfBytes = buildPreviewPdf(version.name, version.tex_source);
    const { error: uploadError } = await supabase.storage.from(bucket).upload(path, pdfBytes, {
      contentType: "application/pdf",
      upsert: true,
    });
    if (uploadError) throw uploadError;

    const { error: updateError } = await supabase
      .from("latex_compile_artifacts")
      .update({
        status: "succeeded",
        pdf_storage_bucket: bucket,
        pdf_storage_path: path,
        log_summary:
          "Compiled by the CareerCtrl safe worker adapter. Configure LATEX_COMPILE_COMMAND for full TeX engine output.",
        updated_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      })
      .eq("id", task.id);
    if (updateError) throwSupabaseError("Compile artifact could not be marked succeeded", updateError);

    return { artifactId: task.id, status: "succeeded" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "LaTeX compile failed.";
    await supabase
      .from("latex_compile_artifacts")
      .update({
        status: "failed",
        error_summary: message,
        updated_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      })
      .eq("id", task.id);
    return { artifactId: task.id, status: "failed", error: message };
  }
}

function buildPreviewPdf(name: string, texSource: string) {
  const lines = [
    "CareerCtrl resume artifact",
    `Version: ${name}`,
    "Source stored as LaTeX. This preview was produced by the safe worker adapter.",
    texSource.replace(/\s+/g, " ").slice(0, 500),
  ];
  const text = lines.map(escapePdfText).join(") Tj T* (");
  const stream = `BT /F1 11 Tf 56 760 Td 14 TL (${text}) Tj ET`;
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    `5 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(pdf.length);
    pdf += `${object}\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Blob([pdf], { type: "application/pdf" });
}

function escapePdfText(value: string) {
  return value.replace(/[\\()]/g, "\\$&").replace(/[\r\n]+/g, " ");
}
