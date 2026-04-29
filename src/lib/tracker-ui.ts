import type { TailoredResumeVersion } from "./apply-prep-types";
import { APPLICATION_STATUSES, type Application } from "./career-data";

export type TrackerChipTone = "outline" | "secondary" | "destructive";
export type TrackerSort = "updated" | "applied" | "milestone" | "company";

export function getTrackerResumeChip(application: Application): {
  label: string;
  tone: TrackerChipTone;
} {
  const selected = application.selectedTailoredResume;
  if (!selected) return { label: "Resume needed", tone: "outline" };

  return {
    label: selected.status === "ready" ? "Resume selected" : `Resume ${selected.status}`,
    tone: "secondary",
  };
}

export function getTrackerAutoApplyChip(application: Application): {
  label: string;
  tone: TrackerChipTone;
} {
  const run = application.latestAutoApplyRun;
  if (!run) return { label: "Auto-apply idle", tone: "outline" };

  if (run.status === "awaiting_approval") {
    return { label: "Awaiting approval", tone: "secondary" };
  }

  if (run.status === "approved_to_submit") {
    return { label: "Approved to submit", tone: "secondary" };
  }

  if (run.status === "failed") {
    return { label: "Auto-apply failed", tone: "destructive" };
  }

  return { label: `Auto-apply ${run.status}`, tone: "outline" };
}

export function canPrepareAutoApply(selectedVersion?: TailoredResumeVersion) {
  return Boolean(selectedVersion?.id);
}

export function getApplicationStageCounts(applications: Application[]) {
  return APPLICATION_STATUSES.reduce(
    (counts, status) => {
      counts[status] = applications.filter((application) => application.status === status).length;
      return counts;
    },
    {
      wishlist: 0,
      applied: 0,
      interview: 0,
      offer: 0,
      rejected: 0,
    } as Record<(typeof APPLICATION_STATUSES)[number], number>,
  );
}

function compareDateDesc(left?: string, right?: string) {
  if (left && right) return right.localeCompare(left);
  if (left) return -1;
  if (right) return 1;
  return 0;
}

export function sortApplicationsForTracker(
  applications: Application[],
  sort: TrackerSort,
) {
  const next = [...applications];
  next.sort((left, right) => {
    if (sort === "company") {
      return (left.jobId + left.id).localeCompare(right.jobId + right.id);
    }

    if (sort === "applied") {
      return compareDateDesc(left.appliedDate, right.appliedDate) || left.id.localeCompare(right.id);
    }

    if (sort === "milestone") {
      return (
        compareDateDesc(left.interviewDate ?? left.appliedDate, right.interviewDate ?? right.appliedDate) ||
        left.id.localeCompare(right.id)
      );
    }

    return (
      compareDateDesc(
        left.latestAutoApplyRun?.updatedAt ??
          left.selectedTailoredResume?.updatedAt ??
          left.interviewDate ??
          left.appliedDate,
        right.latestAutoApplyRun?.updatedAt ??
          right.selectedTailoredResume?.updatedAt ??
          right.interviewDate ??
          right.appliedDate,
      ) || left.id.localeCompare(right.id)
    );
  });
  return next;
}
