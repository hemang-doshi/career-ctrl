"use client";

import { ArrowRight, ChevronLeft, ChevronRight, Search, Star, X } from "lucide-react";
import { classifyFit, classifyFreshness, classifySourceConfidence } from "../shared/classifiers";
import { formatRelativeAge, sourceTypeLabel, stateLabel } from "../shared/format";
import { EmptyState, InlineError, LoadingRows, SignalChip } from "../shared/ui";
import type {
  Loadable,
  OpportunityFilters,
  OpportunityPage,
  OpportunitySummary,
} from "../shared/types";

export function OpportunitiesFeed({
  filters,
  loadable,
  selectedId,
  onFiltersChange,
  onSelect,
  onSave,
  onDismiss,
  onStartPrep,
  onRetry,
}: {
  filters: OpportunityFilters;
  loadable: Loadable<OpportunityPage>;
  selectedId?: string | null;
  onFiltersChange: (next: OpportunityFilters) => void;
  onSelect: (opportunity: OpportunitySummary) => void;
  onSave: (id: string) => void;
  onDismiss: (id: string) => void;
  onStartPrep: (id: string) => void;
  onRetry: () => void;
}) {
  const sourceOptions =
    loadable.status === "success" ? loadable.data.sources ?? [] : [];

  return (
    <section aria-labelledby="opportunities-heading" className="grid gap-4">
      <div className="flex flex-col gap-3 rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
          <label className="min-w-0 flex-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
              Search opportunities
            </span>
            <span className="mt-2 flex min-h-10 items-center gap-2 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] px-3 focus-within:border-[color:var(--cc-action)]">
              <Search size={16} className="text-[color:var(--cc-muted)]" />
              <input
                className="min-w-0 flex-1 bg-transparent text-sm text-[color:var(--cc-text)] outline-none placeholder:text-[color:var(--cc-subtle)]"
                onChange={(event) =>
                  onFiltersChange({ ...filters, search: event.target.value, cursor: null })
                }
                placeholder="Role, company, location, stack"
                value={filters.search}
              />
            </span>
          </label>

          <label className="grid min-w-44 gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
              Source
            </span>
            <select
              className="min-h-10 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] px-3 text-sm text-[color:var(--cc-text)] outline-none focus:border-[color:var(--cc-action)]"
              onChange={(event) =>
                onFiltersChange({ ...filters, source: event.target.value, cursor: null })
              }
              value={filters.source}
            >
              <option value="all">All sources</option>
              {sourceOptions.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.name}
                </option>
              ))}
            </select>
          </label>

          <label className="grid min-w-40 gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-muted)]">
              Sort
            </span>
            <select
              className="min-h-10 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] px-3 text-sm text-[color:var(--cc-text)] outline-none focus:border-[color:var(--cc-action)]"
              onChange={(event) =>
                onFiltersChange({
                  ...filters,
                  sort: event.target.value as OpportunityFilters["sort"],
                  cursor: null,
                })
              }
              value={filters.sort}
            >
              <option value="recommended">Recommended</option>
              <option value="freshest">Freshest</option>
              <option value="source_quality">Source quality</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {(["fresh", "7d", "30d", "all"] as const).map((freshness) => (
            <button
              className={`min-h-9 rounded-md border px-3 text-sm font-medium ${
                filters.freshness === freshness
                  ? "border-[color:var(--cc-action)] bg-[color:var(--cc-action-bg)] text-[color:var(--cc-action)]"
                  : "border-[color:var(--cc-line)] text-[color:var(--cc-muted)] hover:text-[color:var(--cc-text)]"
              }`}
              key={freshness}
              onClick={() => onFiltersChange({ ...filters, freshness, cursor: null })}
              type="button"
            >
              {freshnessLabel(freshness)}
            </button>
          ))}
          {(["open", "saved", "dismissed", "apply_prep"] as const).map((state) => (
            <button
              className={`min-h-9 rounded-md border px-3 text-sm font-medium ${
                filters.state === state
                  ? "border-[color:var(--cc-info)] bg-[color:var(--cc-info-bg)] text-[color:var(--cc-info)]"
                  : "border-[color:var(--cc-line)] text-[color:var(--cc-muted)] hover:text-[color:var(--cc-text)]"
              }`}
              key={state}
              onClick={() => onFiltersChange({ ...filters, state, cursor: null })}
              type="button"
            >
              {stateLabel(state)}
            </button>
          ))}
        </div>
      </div>

      {loadable.status === "loading" && <LoadingRows label="Loading opportunities" />}
      {loadable.status === "error" && <InlineError message={loadable.message} onRetry={onRetry} />}
      {loadable.status === "success" && (
        <>
          <div className="flex flex-col gap-3 text-sm text-[color:var(--cc-muted)] sm:flex-row sm:items-center sm:justify-between">
            <p>
              {loadable.data.totalEstimate
                ? `Showing ${loadable.data.items.length} of ${loadable.data.totalEstimate} active matches`
                : `Showing ${loadable.data.items.length} active matches`}
            </p>
            <div className="flex gap-2">
              <button
                className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[color:var(--cc-line)] px-3 text-sm font-medium text-[color:var(--cc-text)] disabled:text-[color:var(--cc-subtle)]"
                disabled={!loadable.data.previousCursor}
                onClick={() =>
                  onFiltersChange({ ...filters, cursor: loadable.data.previousCursor ?? null })
                }
                type="button"
              >
                <ChevronLeft size={16} />
                Previous
              </button>
              <button
                className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[color:var(--cc-line)] px-3 text-sm font-medium text-[color:var(--cc-text)] disabled:text-[color:var(--cc-subtle)]"
                disabled={!loadable.data.nextCursor}
                onClick={() => onFiltersChange({ ...filters, cursor: loadable.data.nextCursor ?? null })}
                type="button"
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          {loadable.data.items.length === 0 ? (
            <EmptyState
              body={
                filters.search || filters.source !== "all"
                  ? "No opportunities match these filters."
                  : "No opportunities are available yet. Confirm ingestion sources are provisioned and healthy."
              }
              title="No opportunities available"
            />
          ) : (
            <div className="grid gap-3">
              {loadable.data.items.map((opportunity) => (
                <OpportunityRow
                  isSelected={opportunity.id === selectedId}
                  key={opportunity.id}
                  onDismiss={onDismiss}
                  onSave={onSave}
                  onSelect={onSelect}
                  onStartPrep={onStartPrep}
                  opportunity={opportunity}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function OpportunityRow({
  opportunity,
  isSelected,
  onSelect,
  onSave,
  onDismiss,
  onStartPrep,
}: {
  opportunity: OpportunitySummary;
  isSelected: boolean;
  onSelect: (opportunity: OpportunitySummary) => void;
  onSave: (id: string) => void;
  onDismiss: (id: string) => void;
  onStartPrep: (id: string) => void;
}) {
  const fit = classifyFit(opportunity.fitScore);
  const freshness = classifyFreshness({
    fetchedAt: opportunity.fetchedAt,
    postedAt: opportunity.postedAt,
  });
  const sourceConfidence = classifySourceConfidence({
    sourceQuality: opportunity.sourceQuality ?? opportunity.source.quality,
    provenanceComplete: opportunity.provenanceComplete,
    failureCount: opportunity.source.failureCount,
  });

  return (
    <article
      className={`rounded-lg border bg-[color:var(--cc-panel)] p-4 transition ${
        isSelected
          ? "border-[color:var(--cc-action)] shadow-[0_0_0_1px_var(--cc-action)]"
          : "border-[color:var(--cc-line)] hover:border-[color:var(--cc-muted)]"
      }`}
    >
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <button
          className="min-w-0 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[color:var(--cc-focus)]"
          onClick={() => onSelect(opportunity)}
          type="button"
        >
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-[color:var(--cc-text)]">
              {opportunity.title}
            </h3>
            <SignalChip label={stateLabel(opportunity.userState)} tone="muted" />
          </div>
          <p className="mt-1 text-sm text-[color:var(--cc-muted)]">
            {opportunity.company}
            {opportunity.location ? ` · ${opportunity.location}` : ""}
            {opportunity.compensation ? ` · ${opportunity.compensation}` : ""}
          </p>
          <p className="mt-2 line-clamp-2 text-sm leading-6 text-[color:var(--cc-subtle)]">
            {opportunity.descriptionPreview ?? "Description will load from the job detail endpoint."}
          </p>
        </button>

        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[color:var(--cc-line)] px-3 text-sm font-medium text-[color:var(--cc-text)] hover:border-[color:var(--cc-action)]"
            onClick={() => onSave(opportunity.id)}
            type="button"
          >
            <Star size={15} />
            Save
          </button>
          <button
            className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[color:var(--cc-line)] px-3 text-sm font-medium text-[color:var(--cc-muted)] hover:border-[color:var(--cc-danger)] hover:text-[color:var(--cc-danger)]"
            onClick={() => onDismiss(opportunity.id)}
            type="button"
          >
            <X size={15} />
            Dismiss
          </button>
          <button
            className="inline-flex min-h-9 items-center gap-1 rounded-md bg-[color:var(--cc-action)] px-3 text-sm font-semibold text-black hover:bg-[color:var(--cc-action-strong)]"
            onClick={() => onStartPrep(opportunity.id)}
            type="button"
          >
            Start prep
            <ArrowRight size={15} />
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <SignalChip label={fit.label} tone={fit.tone} value={opportunity.fitScore ?? undefined} />
        <SignalChip label={freshness.label} tone={freshness.tone} />
        <SignalChip label={sourceConfidence.label} tone={sourceConfidence.tone} />
        <SignalChip
          label={opportunity.source.name}
          tone="info"
          value={sourceTypeLabel(opportunity.source.type)}
        />
        <span className="text-xs text-[color:var(--cc-subtle)]">
          Fetched {formatRelativeAge(opportunity.fetchedAt ?? opportunity.postedAt)}
        </span>
      </div>
    </article>
  );
}

function freshnessLabel(value: OpportunityFilters["freshness"]) {
  if (value === "fresh") return "Fresh";
  if (value === "7d") return "7 days";
  if (value === "30d") return "30 days";
  return "All";
}
