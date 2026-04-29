"use client";

import { ArrowRight, ExternalLink, Star, X } from "lucide-react";
import { normalizeExternalJobUrl } from "@/lib/external-url";
import { classifyFit, classifyFreshness, classifySourceConfidence } from "../shared/classifiers";
import { formatDateTime, sourceTypeLabel, stateLabel } from "../shared/format";
import { EmptyState, InlineError, LoadingLabel, SignalChip } from "../shared/ui";
import type { Loadable, OpportunityDetail, OpportunitySummary } from "../shared/types";

export function JobDetailPanel({
  selected,
  detail,
  onSave,
  onDismiss,
  onStartPrep,
  onRetry,
}: {
  selected?: OpportunitySummary | null;
  detail: Loadable<OpportunityDetail>;
  onSave: (id: string) => void;
  onDismiss: (id: string) => void;
  onStartPrep: (id: string) => void;
  onRetry: () => void;
}) {
  if (!selected) {
    return (
      <aside
        aria-label="Job detail"
        className="rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-4"
      >
        <EmptyState
          body="Select an opportunity to review provenance, source confidence, and manual apply actions."
          title="No opportunity selected"
        />
      </aside>
    );
  }

  if (detail.status === "loading") {
    return (
      <aside className="rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-4">
        <LoadingLabel label="Loading job detail" />
      </aside>
    );
  }

  if (detail.status === "error") {
    return (
      <aside className="rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-4">
        <InlineError message={detail.message} onRetry={onRetry} />
      </aside>
    );
  }

  const job: OpportunityDetail =
    detail.status === "success"
      ? detail.data
      : {
          ...selected,
          description: selected.descriptionPreview,
          provenance: [],
          requirements: [],
        };
  const fit = classifyFit(job.fitScore);
  const freshness = classifyFreshness({ fetchedAt: job.fetchedAt, postedAt: job.postedAt });
  const confidence = classifySourceConfidence({
    sourceQuality: job.sourceQuality ?? job.source.quality,
    provenanceComplete: job.provenanceComplete,
    failureCount: job.source.failureCount,
  });
  const safeApplyUrl = normalizeExternalJobUrl(job.applyUrl);

  return (
    <aside
      aria-label="Job detail"
      className="max-h-[calc(100vh-2rem)] overflow-auto rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-4"
    >
      <div className="sticky top-0 z-10 -mx-4 -mt-4 border-b border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] px-4 py-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
          Job detail
        </p>
        <h2 className="mt-2 text-lg font-semibold text-[color:var(--cc-text)]">{job.title}</h2>
        <p className="mt-1 text-sm text-[color:var(--cc-muted)]">
          {job.company}
          {job.location ? ` · ${job.location}` : ""}
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <button
            className="inline-flex min-h-10 items-center justify-center gap-1 rounded-md border border-[color:var(--cc-line)] text-sm font-medium text-[color:var(--cc-text)] hover:border-[color:var(--cc-action)]"
            onClick={() => onSave(job.id)}
            type="button"
          >
            <Star size={15} />
            Save
          </button>
          <button
            className="inline-flex min-h-10 items-center justify-center gap-1 rounded-md border border-[color:var(--cc-line)] text-sm font-medium text-[color:var(--cc-muted)] hover:border-[color:var(--cc-danger)] hover:text-[color:var(--cc-danger)]"
            onClick={() => onDismiss(job.id)}
            type="button"
          >
            <X size={15} />
            Dismiss
          </button>
          <button
            className="inline-flex min-h-10 items-center justify-center gap-1 rounded-md bg-[color:var(--cc-action)] text-sm font-semibold text-black hover:bg-[color:var(--cc-action-strong)]"
            onClick={() => onStartPrep(job.id)}
            type="button"
          >
            Prep
            <ArrowRight size={15} />
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <SignalChip label={fit.label} tone={fit.tone} value={job.fitScore ?? undefined} />
        <SignalChip label={freshness.label} tone={freshness.tone} />
        <SignalChip label={confidence.label} tone={confidence.tone} />
        <SignalChip label={stateLabel(job.userState)} tone="muted" />
      </div>

      <dl className="mt-5 grid gap-3 text-sm">
        <DetailItem label="Source" value={`${job.source.name} · ${sourceTypeLabel(job.source.type)}`} />
        <DetailItem label="Posted" value={formatDateTime(job.postedAt)} />
        <DetailItem label="Fetched" value={formatDateTime(job.fetchedAt)} />
        <DetailItem label="Seniority" value={job.seniority ?? "Not specified"} />
        <DetailItem label="Workplace" value={job.workplaceType ?? "Not specified"} />
        <DetailItem label="Compensation" value={job.compensation ?? "Not listed"} />
      </dl>

      {job.provenance && job.provenance.length > 0 && (
        <section className="mt-6">
          <h3 className="text-sm font-semibold text-[color:var(--cc-text)]">Provenance</h3>
          <div className="mt-3 grid gap-2">
            {job.provenance.map((item, index) => (
              <div
                className="rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] p-3 text-sm"
                key={`${item.sourceName}-${index}`}
              >
                <p className="font-medium text-[color:var(--cc-text)]">{item.sourceName}</p>
                <p className="mt-1 text-[color:var(--cc-muted)]">
                  {sourceTypeLabel(item.connectorType)} · last fetched {formatDateTime(item.fetchedAt)}
                </p>
                {typeof item.failureCount === "number" && item.failureCount > 0 && (
                  <p className="mt-1 text-[color:var(--cc-danger)]">
                    {item.failureCount} recent source failures
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-6">
        <h3 className="text-sm font-semibold text-[color:var(--cc-text)]">Description</h3>
        <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[color:var(--cc-muted)]">
          {job.description ?? job.descriptionPreview ?? "Full description is not available yet."}
        </p>
      </section>

      {job.requirements && job.requirements.length > 0 && (
        <section className="mt-6">
          <h3 className="text-sm font-semibold text-[color:var(--cc-text)]">Requirements</h3>
          <ul className="mt-2 grid gap-2 text-sm text-[color:var(--cc-muted)]">
            {job.requirements.map((requirement) => (
              <li className="rounded-md bg-[color:var(--cc-bg)] px-3 py-2" key={requirement}>
                {requirement}
              </li>
            ))}
          </ul>
        </section>
      )}

      {safeApplyUrl ? (
        <a
          className="mt-6 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md border border-[color:var(--cc-action)] px-4 text-sm font-semibold text-[color:var(--cc-action)] hover:bg-[color:var(--cc-action-bg)]"
          href={safeApplyUrl}
          rel="noopener noreferrer"
          target="_blank"
        >
          Open employer application
          <ExternalLink size={16} />
        </a>
      ) : job.applyUrl ? (
        <p className="mt-6 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] px-3 py-2 text-sm text-[color:var(--cc-muted)]">
          Employer link unavailable.
        </p>
      ) : null}
    </aside>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] px-3 py-2">
      <dt className="text-xs uppercase tracking-wide text-[color:var(--cc-subtle)]">{label}</dt>
      <dd className="mt-1 text-[color:var(--cc-text)]">{value}</dd>
    </div>
  );
}
