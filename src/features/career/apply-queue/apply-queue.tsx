"use client";

import { CheckCircle2, ExternalLink, FileText, ListChecks, Send } from "lucide-react";
import { useState } from "react";
import { normalizeExternalJobUrl } from "@/lib/external-url";
import { canMarkExternallySubmitted, missingSubmissionReadinessActions } from "../shared/classifiers";
import { formatDateTime, stateLabel } from "../shared/format";
import { EmptyState, InlineError, LoadingRows, SignalChip } from "../shared/ui";
import type { ApplyQueue, ApplyQueueItem, Checklist, Loadable, OpportunityState } from "../shared/types";

const applyTabs: Array<{ id: OpportunityState; label: string }> = [
  { id: "saved", label: "Saved" },
  { id: "apply_prep", label: "Prep" },
  { id: "submitted", label: "Submitted" },
  { id: "interview", label: "Outcomes" },
];

export function ApplyQueueView({
  loadable,
  selectedApplicationId,
  activeState,
  onStateChange,
  onSelectApplication,
  onChecklistChange,
  onMarkSubmitted,
  onOpenResumeLab,
  onRetry,
}: {
  loadable: Loadable<ApplyQueue>;
  selectedApplicationId?: string | null;
  activeState: OpportunityState;
  onStateChange: (state: OpportunityState) => void;
  onSelectApplication: (item: ApplyQueueItem) => void;
  onChecklistChange: (applicationId: string, checklist: Partial<Checklist>) => Promise<void>;
  onMarkSubmitted: (applicationId: string) => Promise<void>;
  onOpenResumeLab: () => void;
  onRetry: () => void;
}) {
  return (
    <section aria-labelledby="apply-queue-heading" className="grid gap-4">
      <div className="flex flex-wrap gap-2 rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-3">
        {applyTabs.map((tab) => (
          <button
            className={`min-h-10 rounded-md border px-4 text-sm font-medium ${
              activeState === tab.id
                ? "border-[color:var(--cc-action)] bg-[color:var(--cc-action-bg)] text-[color:var(--cc-action)]"
                : "border-[color:var(--cc-line)] text-[color:var(--cc-muted)] hover:text-[color:var(--cc-text)]"
            }`}
            key={tab.id}
            onClick={() => onStateChange(tab.id)}
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadable.status === "loading" && <LoadingRows label="Loading apply queue" />}
      {loadable.status === "error" && <InlineError message={loadable.message} onRetry={onRetry} />}
      {loadable.status === "success" && (
        <ApplyQueueRows
          activeState={activeState}
          items={loadable.data.items}
          onChecklistChange={onChecklistChange}
          onMarkSubmitted={onMarkSubmitted}
          onOpenResumeLab={onOpenResumeLab}
          onSelectApplication={onSelectApplication}
          selectedApplicationId={selectedApplicationId}
        />
      )}
    </section>
  );
}

function ApplyQueueRows({
  items,
  activeState,
  selectedApplicationId,
  onSelectApplication,
  onChecklistChange,
  onMarkSubmitted,
  onOpenResumeLab,
}: {
  items: ApplyQueueItem[];
  activeState: OpportunityState;
  selectedApplicationId?: string | null;
  onSelectApplication: (item: ApplyQueueItem) => void;
  onChecklistChange: (applicationId: string, checklist: Partial<Checklist>) => Promise<void>;
  onMarkSubmitted: (applicationId: string) => Promise<void>;
  onOpenResumeLab: () => void;
}) {
  const [pendingChecklistId, setPendingChecklistId] = useState<string | null>(null);
  const [pendingSubmitId, setPendingSubmitId] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [rowStatus, setRowStatus] = useState<Record<string, string>>({});

  const visibleItems = items.filter((item) => {
    if (activeState === "interview") {
      return ["interview", "offer", "rejected", "closed", "withdrawn", "no_response"].includes(
        item.state,
      );
    }
    return item.state === activeState;
  });

  if (visibleItems.length === 0) {
    return (
      <EmptyState
        body={emptyBody(activeState)}
        title={activeState === "apply_prep" ? "No applications in prep" : "No queue items"}
      />
    );
  }

  async function handleChecklistChange(applicationId: string, checklist: Partial<Checklist>) {
    setPendingChecklistId(applicationId);
    setRowErrors((current) => omitKey(current, applicationId));
    setRowStatus((current) => ({ ...current, [applicationId]: "Saving checklist..." }));

    try {
      await onChecklistChange(applicationId, checklist);
      setRowStatus((current) => ({ ...current, [applicationId]: "Checklist updated." }));
    } catch (error) {
      setRowStatus((current) => omitKey(current, applicationId));
      setRowErrors((current) => ({
        ...current,
        [applicationId]: errorMessage(error, "Checklist could not be saved. Try again."),
      }));
    } finally {
      setPendingChecklistId((current) => (current === applicationId ? null : current));
    }
  }

  async function handleMarkSubmitted(applicationId: string) {
    setPendingSubmitId(applicationId);
    setRowErrors((current) => omitKey(current, applicationId));

    try {
      await onMarkSubmitted(applicationId);
    } catch (error) {
      setRowErrors((current) => ({
        ...current,
        [applicationId]: errorMessage(
          error,
          "Submission is not ready yet. Complete the checklist and compile the selected resume, then try again.",
        ),
      }));
    } finally {
      setPendingSubmitId((current) => (current === applicationId ? null : current));
    }
  }

  return (
    <div className="grid gap-3">
      {visibleItems.map((item) => {
        const readiness = {
          opportunityReviewed: item.checklist.opportunityReviewed,
          externalApplicationOpened: item.checklist.externalApplicationOpened,
          selectedResumeVersionId: item.selectedResumeVersionId,
          selectedResumeCompileStatus: item.selectedResumeCompileStatus,
        };
        const ready = canMarkExternallySubmitted(readiness);
        const missingActions = missingSubmissionReadinessActions(readiness);
        const checklistDone = [
          item.checklist.opportunityReviewed,
          item.checklist.externalApplicationOpened,
          Boolean(item.selectedResumeVersionId),
          item.selectedResumeCompileStatus === "succeeded",
        ].filter(Boolean).length;
        const safeApplyUrl = normalizeExternalJobUrl(item.opportunity.applyUrl);
        const rowPending =
          pendingChecklistId === item.applicationId || pendingSubmitId === item.applicationId;
        const rowStatusMessage = rowStatus[item.applicationId];
        const rowError = rowErrors[item.applicationId];
        const readinessId = `readiness-${item.applicationId}`;
        const statusId = `status-${item.applicationId}`;
        const errorId = `error-${item.applicationId}`;

        return (
          <article
            className={`rounded-lg border bg-[color:var(--cc-panel)] p-4 ${
              selectedApplicationId === item.applicationId
                ? "border-[color:var(--cc-action)]"
                : "border-[color:var(--cc-line)]"
            }`}
            key={item.applicationId}
          >
            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
              <button
                className="min-w-0 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[color:var(--cc-focus)]"
                onClick={() => onSelectApplication(item)}
                type="button"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-[color:var(--cc-text)]">
                    {item.opportunity.title}
                  </h3>
                  <SignalChip label={stateLabel(item.state)} tone="info" />
                </div>
                <p className="mt-1 text-sm text-[color:var(--cc-muted)]">
                  {item.opportunity.company}
                  {item.opportunity.location ? ` · ${item.opportunity.location}` : ""}
                </p>
                <p className="mt-2 text-sm text-[color:var(--cc-subtle)]">
                  Updated {formatDateTime(item.updatedAt)}
                </p>
              </button>

              <div className="grid gap-2 sm:min-w-80">
                <div className="flex flex-wrap gap-2">
                  <SignalChip
                    label={item.selectedResumeVersionName ?? "No resume selected"}
                    tone={item.selectedResumeVersionId ? "success" : "warning"}
                  />
                  <SignalChip label={`${checklistDone}/4 checklist`} tone={ready ? "success" : "warning"} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[color:var(--cc-line)] px-3 text-sm font-medium text-[color:var(--cc-text)] hover:border-[color:var(--cc-action)]"
                    onClick={onOpenResumeLab}
                    type="button"
                  >
                    <FileText size={15} />
                    Resume Lab
                  </button>
                  {safeApplyUrl ? (
                    <a
                      className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[color:var(--cc-line)] px-3 text-sm font-medium text-[color:var(--cc-text)] hover:border-[color:var(--cc-action)]"
                      href={safeApplyUrl}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      <ExternalLink size={15} />
                      Employer site
                    </a>
                  ) : (
                    <span
                      aria-disabled="true"
                      className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[color:var(--cc-line)] px-3 text-sm font-medium text-[color:var(--cc-subtle)]"
                    >
                      <ExternalLink size={15} />
                      Employer link unavailable
                    </span>
                  )}
                  <button
                    className="inline-flex min-h-9 items-center gap-1 rounded-md bg-[color:var(--cc-action)] px-3 text-sm font-semibold text-black hover:bg-[color:var(--cc-action-strong)] disabled:bg-[color:var(--cc-elevated)] disabled:text-[color:var(--cc-subtle)]"
                    aria-describedby={ready ? undefined : readinessId}
                    disabled={!ready || rowPending}
                    onClick={() => {
                      void handleMarkSubmitted(item.applicationId);
                    }}
                    title={
                      ready
                        ? "Record manual external submission"
                        : "Review the opportunity, select a compiled resume, and open the employer application first"
                    }
                    type="button"
                  >
                    <Send size={15} />
                    Mark externally submitted
                  </button>
                </div>
                {!safeApplyUrl && (
                  <p className="text-xs leading-5 text-[color:var(--cc-subtle)]">
                    Find the employer application manually, then check Employer application opened.
                  </p>
                )}
                {!ready && (
                  <ul
                    className="grid gap-1 text-xs leading-5 text-[color:var(--cc-muted)]"
                    id={readinessId}
                  >
                    {missingActions.map((action) => (
                      <li key={action}>{action}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <ChecklistGrid
              disabled={rowPending}
              item={item}
              onChecklistChange={(checklist) => {
                void handleChecklistChange(item.applicationId, checklist);
              }}
            />
            {(pendingChecklistId === item.applicationId || rowStatusMessage) && (
              <p aria-live="polite" className="mt-3 text-sm text-[color:var(--cc-muted)]" id={statusId}>
                {pendingChecklistId === item.applicationId ? "Saving checklist..." : rowStatusMessage}
              </p>
            )}
            {rowError && (
              <p className="mt-3 text-sm text-[color:var(--cc-danger)]" id={errorId} role="alert">
                {rowError}
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}

function ChecklistGrid({
  item,
  disabled,
  onChecklistChange,
}: {
  item: ApplyQueueItem;
  disabled: boolean;
  onChecklistChange: (checklist: Partial<Checklist>) => void;
}) {
  const resumeSelected = Boolean(item.selectedResumeVersionId);
  const compiledPdfReady = item.selectedResumeCompileStatus === "succeeded";

  return (
    <fieldset
      aria-busy={disabled}
      className="mt-4 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] p-3"
    >
      <legend className="px-1 text-sm font-semibold text-[color:var(--cc-text)]">
        Submission checklist
      </legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <ChecklistToggle
          checked={item.checklist.opportunityReviewed}
          disabled={disabled}
          helper="You reviewed the role, requirements, and source details."
          id={`opportunity-reviewed-${item.applicationId}`}
          label="Opportunity reviewed"
          onChange={(checked) => onChecklistChange({ opportunityReviewed: checked })}
        />
        <ChecklistToggle
          checked={item.checklist.externalApplicationOpened}
          disabled={disabled}
          helper="You opened the employer or ATS page and are ready to record the external submission."
          id={`external-opened-${item.applicationId}`}
          label="Employer application opened"
          onChange={(checked) => onChecklistChange({ externalApplicationOpened: checked })}
        />
        <SystemChecklistItem
          done={resumeSelected}
          helper={
            resumeSelected
              ? (item.selectedResumeVersionName ?? "Resume selected")
              : "Select a resume in Resume Lab"
          }
          label="Resume selected"
        />
        <SystemChecklistItem
          done={compiledPdfReady}
          helper={compiledPdfReady ? "Compiled PDF ready" : "Compile the selected resume PDF"}
          label="Compiled PDF ready"
        />
      </div>
    </fieldset>
  );
}

function ChecklistToggle({
  checked,
  disabled,
  helper,
  id,
  label,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  helper: string;
  id: string;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  const helperId = `${id}-helper`;
  return (
    <label className="flex min-h-20 gap-3 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] px-3 py-2 text-sm">
      <input
        aria-describedby={helperId}
        checked={checked}
        className="mt-1 size-4 accent-[color:var(--cc-action)]"
        disabled={disabled}
        id={id}
        onChange={(event) => onChange(event.currentTarget.checked)}
        type="checkbox"
      />
      <span className="min-w-0">
        <span className="block font-medium text-[color:var(--cc-text)]">{label}</span>
        <span className="mt-1 block text-xs leading-5 text-[color:var(--cc-muted)]" id={helperId}>
          {helper}
        </span>
      </span>
    </label>
  );
}

function SystemChecklistItem({
  done,
  helper,
  label,
}: {
  done: boolean;
  helper: string;
  label: string;
}) {
  const Icon = done ? CheckCircle2 : ListChecks;
  return (
    <div
      aria-label={`${label}: ${done ? "ready" : "not ready"}`}
      className="flex min-h-20 gap-3 rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] px-3 py-2 text-sm"
    >
      <Icon
        aria-hidden="true"
        className={done ? "mt-1 text-[color:var(--cc-success)]" : "mt-1 text-[color:var(--cc-warning)]"}
        size={16}
      />
      <div className="min-w-0">
        <p className="font-medium text-[color:var(--cc-text)]">{label}</p>
        <p className="mt-1 text-xs leading-5 text-[color:var(--cc-muted)]">{helper}</p>
      </div>
    </div>
  );
}

function emptyBody(state: OpportunityState) {
  if (state === "saved") return "Saved opportunities will appear here.";
  if (state === "apply_prep") {
    return "Move a saved opportunity into prep to build the application packet.";
  }
  if (state === "submitted") return "Externally submitted applications will appear here.";
  return "Track final outcomes after submission.";
}

function omitKey<T>(record: Record<string, T>, key: string) {
  const next = { ...record };
  delete next[key];
  return next;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
