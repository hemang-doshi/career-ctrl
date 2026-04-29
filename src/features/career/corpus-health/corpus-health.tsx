"use client";

import { Activity, AlertTriangle, Database, RefreshCw } from "lucide-react";
import { formatDateTime, formatPercent, sourceTypeLabel } from "../shared/format";
import { EmptyState, InlineError, LoadingRows, SignalChip } from "../shared/ui";
import type { CorpusHealth, Loadable } from "../shared/types";

export function CorpusHealthView({
  loadable,
  onRetry,
}: {
  loadable: Loadable<CorpusHealth>;
  onRetry: () => void;
}) {
  if (loadable.status === "loading") return <LoadingRows label="Loading corpus health" />;
  if (loadable.status === "error") return <InlineError message={loadable.message} onRetry={onRetry} />;
  if (loadable.status !== "success") {
    return <EmptyState body="Corpus health has not loaded yet." title="No health data" />;
  }

  const health = loadable.data;

  return (
    <section aria-labelledby="corpus-health-heading" aria-live="polite" className="grid gap-4">
      <div
        className={`rounded-lg border p-4 ${
          health.status === "failing"
            ? "border-[color:var(--cc-danger-border)] bg-[color:var(--cc-danger-bg)]"
            : health.status === "degraded" || health.status === "not_provisioned"
              ? "border-[color:var(--cc-warning-border)] bg-[color:var(--cc-warning-bg)]"
              : "border-[color:var(--cc-line)] bg-[color:var(--cc-panel)]"
        }`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
              Corpus health
            </p>
            <h2 id="corpus-health-heading" className="mt-1 text-xl font-semibold text-[color:var(--cc-text)]">
              {healthHeadline(health.status)}
            </h2>
            <p className="mt-2 text-sm text-[color:var(--cc-muted)]">
              Last successful ingestion: {formatDateTime(health.lastSuccessAt)}
            </p>
          </div>
          <button
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-[color:var(--cc-line)] px-4 text-sm font-medium text-[color:var(--cc-text)] hover:border-[color:var(--cc-action)]"
            onClick={onRetry}
            type="button"
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <Metric label="Active opportunities" value={String(health.activeOpportunities)} icon="database" />
        <Metric label="Fresh opportunities" value={String(health.freshOpportunities)} icon="activity" />
        <Metric label="Failed sources" value={String(health.failedSources)} icon="alert" />
        <Metric label="Worker queue" value={String(health.queueDepth ?? 0)} icon="activity" />
      </div>

      {health.sources.length === 0 ? (
        <EmptyState
          body="Provision connector instances and crawl targets before source metrics are available."
          title="No source metrics"
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="border-b border-[color:var(--cc-line)] text-xs uppercase tracking-wide text-[color:var(--cc-subtle)]">
                <tr>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Fetched</th>
                  <th className="px-4 py-3">Accepted</th>
                  <th className="px-4 py-3">Duplicates</th>
                  <th className="px-4 py-3">Stale</th>
                  <th className="px-4 py-3">Failures</th>
                  <th className="px-4 py-3">Last success</th>
                  <th className="px-4 py-3">Quality</th>
                </tr>
              </thead>
              <tbody>
                {health.sources.map((source) => (
                  <tr className="border-b border-[color:var(--cc-line)] last:border-0" key={source.id}>
                    <td className="px-4 py-3 font-medium text-[color:var(--cc-text)]">{source.name}</td>
                    <td className="px-4 py-3 text-[color:var(--cc-muted)]">
                      {sourceTypeLabel(source.type)}
                    </td>
                    <td className="px-4 py-3">{source.fetchedCount}</td>
                    <td className="px-4 py-3">{source.acceptedCount}</td>
                    <td className="px-4 py-3">{source.duplicateCount}</td>
                    <td className="px-4 py-3">{source.staleCount}</td>
                    <td className="px-4 py-3">
                      <SignalChip
                        label={String(source.failureCount)}
                        tone={source.failureCount > 0 ? "danger" : "success"}
                      />
                    </td>
                    <td className="px-4 py-3 text-[color:var(--cc-muted)]">
                      {formatDateTime(source.lastSuccessAt)}
                    </td>
                    <td className="px-4 py-3">{formatPercent(source.quality)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

function Metric({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: "database" | "activity" | "alert";
}) {
  const Icon = icon === "database" ? Database : icon === "alert" ? AlertTriangle : Activity;

  return (
    <div className="rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
          {label}
        </p>
        <Icon className="text-[color:var(--cc-action)]" size={17} />
      </div>
      <p className="mt-3 text-2xl font-semibold text-[color:var(--cc-text)]">{value}</p>
    </div>
  );
}

function healthHeadline(status: CorpusHealth["status"]) {
  if (status === "healthy") return "Sources are current";
  if (status === "degraded") return "Some sources need attention";
  if (status === "failing") return "Some sources are failing";
  return "Ingestion is not provisioned";
}
