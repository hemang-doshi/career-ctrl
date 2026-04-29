"use client";

import { Download, FileText, Play, Save } from "lucide-react";
import { useMemo, useState } from "react";
import type { SignalTone } from "../shared/classifiers";
import { formatDateTime } from "../shared/format";
import { EmptyState, InlineError, LoadingRows, SignalChip } from "../shared/ui";
import type {
  ApplyQueueItem,
  Loadable,
  ResumeVersion,
  ResumeVersionPage,
} from "../shared/types";

const starterTex = String.raw`\documentclass[11pt]{article}
\begin{document}
\section*{Name}
Targeted resume source goes here.
\end{document}
`;

const emptyVersions: ResumeVersion[] = [];

export function ResumeLabView({
  loadable,
  targetApplication,
  onCreate,
  onSave,
  onCompile,
  onSelectForApplication,
  onRetry,
}: {
  loadable: Loadable<ResumeVersionPage>;
  targetApplication?: ApplyQueueItem | null;
  onCreate: (version: Partial<ResumeVersion>) => void;
  onSave: (id: string, version: Partial<ResumeVersion>) => void;
  onCompile: (id: string) => void;
  onSelectForApplication: (resumeVersionId: string) => void;
  onRetry: () => void;
}) {
  const versions = loadable.status === "success" ? loadable.data.items : emptyVersions;
  const [selectedId, setSelectedId] = useState<string | null>(versions[0]?.id ?? null);
  const selected = useMemo(
    () => versions.find((version) => version.id === selectedId) ?? versions[0],
    [selectedId, versions],
  );
  const [drafts, setDrafts] = useState<Record<string, Partial<ResumeVersion>>>({});
  const draft = selected
    ? {
        ...resumeDraftFromVersion(selected),
        ...drafts[selected.id],
      }
    : {};

  function updateDraft(patch: Partial<ResumeVersion>) {
    if (!selected) return;
    setDrafts((current) => ({
      ...current,
      [selected.id]: {
        ...resumeDraftFromVersion(selected),
        ...current[selected.id],
        ...patch,
      },
    }));
  }

  if (loadable.status === "loading") return <LoadingRows label="Loading resume versions" />;
  if (loadable.status === "error") return <InlineError message={loadable.message} onRetry={onRetry} />;

  if (loadable.status === "success" && versions.length === 0) {
    return (
      <EmptyState
        action={
          <button
            className="inline-flex min-h-10 items-center gap-2 rounded-md bg-[color:var(--cc-action)] px-4 text-sm font-semibold text-black hover:bg-[color:var(--cc-action-strong)]"
            onClick={() =>
              onCreate({
                name: "Base LaTeX resume",
                kind: "base",
                texSource: starterTex,
              })
            }
            type="button"
          >
            <FileText size={16} />
            Create LaTeX version
          </button>
        }
        body="Create a LaTeX resume version before preparing an application packet."
        title="No resume versions"
      />
    );
  }

  if (!selected) {
    return (
      <EmptyState
        body="Resume versions will appear here after the API returns user-owned records."
        title="No selected resume"
      />
    );
  }

  const compileStatus = selected.latestCompile?.status ?? "idle";
  const dirty = draft.texSource !== selected.texSource || draft.name !== selected.name;
  const canSelectForApplication = Boolean(
    targetApplication && selected.latestCompile?.status === "succeeded",
  );

  return (
    <section aria-labelledby="resume-lab-heading" className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)_360px]">
      <aside className="rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="resume-lab-heading" className="text-sm font-semibold text-[color:var(--cc-text)]">
            Versions
          </h2>
          <button
            className="min-h-9 rounded-md border border-[color:var(--cc-line)] px-3 text-xs font-medium text-[color:var(--cc-text)] hover:border-[color:var(--cc-action)]"
            onClick={() =>
              onCreate({
                name: "Tailored LaTeX draft",
                kind: "tailored",
                targetRole: targetApplication?.opportunity.title,
                targetCompany: targetApplication?.opportunity.company,
                texSource: starterTex,
              })
            }
            type="button"
          >
            New
          </button>
        </div>
        <div className="mt-3 grid gap-2">
          {versions.map((version) => (
            <button
              className={`rounded-md border p-3 text-left ${
                version.id === selected.id
                  ? "border-[color:var(--cc-action)] bg-[color:var(--cc-action-bg)]"
                  : "border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] hover:border-[color:var(--cc-muted)]"
              }`}
              key={version.id}
              onClick={() => setSelectedId(version.id)}
              type="button"
            >
              <p className="text-sm font-semibold text-[color:var(--cc-text)]">{version.name}</p>
              <p className="mt-1 text-xs text-[color:var(--cc-muted)]">
                {version.kind} · {formatDateTime(version.updatedAt)}
              </p>
              <div className="mt-2">
                <SignalChip label={version.latestCompile?.status ?? "No compile"} tone={compileTone(version.latestCompile?.status)} />
              </div>
            </button>
          ))}
        </div>
      </aside>

      <section className="rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
              Version name
            </span>
            <input
              className="min-h-10 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] px-3 text-sm text-[color:var(--cc-text)] outline-none focus:border-[color:var(--cc-action)]"
              onChange={(event) => updateDraft({ name: event.target.value })}
              value={draft.name ?? ""}
            />
          </label>
          <label className="grid gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
              Target
            </span>
            <input
              className="min-h-10 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] px-3 text-sm text-[color:var(--cc-text)] outline-none focus:border-[color:var(--cc-action)]"
              onChange={(event) => updateDraft({ targetRole: event.target.value })}
              value={draft.targetRole ?? ""}
            />
          </label>
        </div>

        <label className="mt-4 grid gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
            LaTeX source
          </span>
          <textarea
            className="min-h-[460px] w-full rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] p-4 font-mono text-sm leading-6 text-[color:var(--cc-text)] outline-none focus:border-[color:var(--cc-action)]"
            onChange={(event) => updateDraft({ texSource: event.target.value })}
            spellCheck={false}
            value={draft.texSource ?? ""}
          />
        </label>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[color:var(--cc-line)] px-4 text-sm font-medium text-[color:var(--cc-text)] hover:border-[color:var(--cc-action)]"
            onClick={() => onSave(selected.id, draft)}
            type="button"
          >
            <Save size={16} />
            Save source
          </button>
          {dirty && <SignalChip label="Unsaved changes" tone="warning" />}
          {dirty && compileStatus === "succeeded" && <SignalChip label="PDF is out of date" tone="warning" />}
        </div>
      </section>

      <aside className="rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
          Compile and attach
        </p>
        {targetApplication && (
          <div className="mt-3 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] p-3">
            <p className="text-sm font-semibold text-[color:var(--cc-text)]">
              {targetApplication.opportunity.title}
            </p>
            <p className="mt-1 text-xs text-[color:var(--cc-muted)]">
              {targetApplication.opportunity.company}
            </p>
          </div>
        )}

        <div className="mt-4 grid gap-2">
          <SignalChip label={compileStatusLabel(compileStatus)} tone={compileTone(compileStatus)} />
          {selected.latestCompile?.errorSummary && (
            <p className="rounded-md border border-[color:var(--cc-danger-border)] bg-[color:var(--cc-danger-bg)] p-3 text-sm leading-6 text-[color:var(--cc-danger)]">
              {selected.latestCompile.errorSummary}
            </p>
          )}
        </div>

        <button
          className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md bg-[color:var(--cc-action)] px-4 text-sm font-semibold text-black hover:bg-[color:var(--cc-action-strong)]"
          onClick={() => onCompile(selected.id)}
          type="button"
        >
          <Play size={16} />
          Compile PDF
        </button>

        <div className="mt-4 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] p-4">
          <p className="text-sm font-semibold text-[color:var(--cc-text)]">PDF preview</p>
          {selected.latestCompile?.status === "succeeded" && selected.latestCompile.pdfUrl ? (
            <iframe
              className="mt-3 h-80 w-full rounded-md border border-[color:var(--cc-line)]"
              src={selected.latestCompile.pdfUrl}
              title={`${selected.name} PDF preview`}
            />
          ) : (
            <p className="mt-3 text-sm leading-6 text-[color:var(--cc-muted)]">
              Preview is available after a successful compile artifact is returned by the API.
            </p>
          )}
        </div>

        <div className="mt-4 grid gap-2">
          <a
            aria-disabled={selected.latestCompile?.status !== "succeeded"}
            className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-md border px-4 text-sm font-medium ${
              selected.latestCompile?.status === "succeeded" && selected.latestCompile.pdfUrl
                ? "border-[color:var(--cc-line)] text-[color:var(--cc-text)] hover:border-[color:var(--cc-action)]"
                : "pointer-events-none border-[color:var(--cc-line)] text-[color:var(--cc-subtle)]"
            }`}
            href={selected.latestCompile?.pdfUrl ?? "#"}
          >
            <Download size={16} />
            Download PDF
          </a>
          <button
            className="inline-flex min-h-10 items-center justify-center rounded-md border border-[color:var(--cc-line)] px-4 text-sm font-medium text-[color:var(--cc-text)] hover:border-[color:var(--cc-action)] disabled:text-[color:var(--cc-subtle)]"
            disabled={!canSelectForApplication}
            onClick={() => onSelectForApplication(selected.id)}
            title={
              targetApplication
                ? "Requires a successful compiled PDF"
                : "Select an application from the Apply Queue first"
            }
            type="button"
          >
            Use this version for application
          </button>
        </div>
      </aside>
    </section>
  );
}

function compileStatusLabel(status: string | undefined) {
  if (status === "queued") return "Compile queued";
  if (status === "running") return "Compiling PDF";
  if (status === "succeeded") return "PDF ready";
  if (status === "failed") return "Compile failed";
  if (status === "stale") return "Source changed after last compile";
  return "No compile requested";
}

function compileTone(status: string | undefined): SignalTone {
  if (status === "succeeded") return "success";
  if (status === "failed") return "danger";
  if (status === "queued" || status === "running") return "action";
  if (status === "stale") return "warning";
  return "muted";
}

function resumeDraftFromVersion(version: ResumeVersion): Partial<ResumeVersion> {
  return {
    name: version.name,
    targetRole: version.targetRole,
    targetCompany: version.targetCompany,
    notes: version.notes,
    texSource: version.texSource,
  };
}
