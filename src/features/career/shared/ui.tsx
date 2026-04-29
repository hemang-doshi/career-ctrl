import { AlertTriangle, Loader2 } from "lucide-react";
import { clsx } from "clsx";
import type { ReactNode } from "react";
import type { SignalTone } from "./classifiers";

const toneClasses: Record<SignalTone, string> = {
  success: "border-[color:var(--cc-success-border)] bg-[color:var(--cc-success-bg)] text-[color:var(--cc-success)]",
  action: "border-[color:var(--cc-action-border)] bg-[color:var(--cc-action-bg)] text-[color:var(--cc-action)]",
  warning: "border-[color:var(--cc-warning-border)] bg-[color:var(--cc-warning-bg)] text-[color:var(--cc-warning)]",
  danger: "border-[color:var(--cc-danger-border)] bg-[color:var(--cc-danger-bg)] text-[color:var(--cc-danger)]",
  muted: "border-[color:var(--cc-line)] bg-[color:var(--cc-elevated)] text-[color:var(--cc-muted)]",
  info: "border-[color:var(--cc-info-border)] bg-[color:var(--cc-info-bg)] text-[color:var(--cc-info)]",
};

export function SignalChip({
  label,
  tone,
  value,
}: {
  label: string;
  tone: SignalTone;
  value?: string | number | null;
}) {
  return (
    <span
      className={clsx(
        "inline-flex min-h-7 items-center gap-1 rounded-md border px-2.5 text-xs font-medium",
        toneClasses[tone],
      )}
    >
      <span>{label}</span>
      {value !== undefined && value !== null && <span className="opacity-80">{value}</span>}
    </span>
  );
}

export function InlineError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-lg border border-[color:var(--cc-danger-border)] bg-[color:var(--cc-danger-bg)] p-4 text-sm text-[color:var(--cc-text)]">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 shrink-0 text-[color:var(--cc-danger)]" size={18} />
        <div className="min-w-0">
          <p className="font-semibold text-[color:var(--cc-danger)]">Workspace data unavailable</p>
          <p className="mt-1 leading-6 text-[color:var(--cc-muted)]">{message}</p>
          {onRetry && (
            <button
              className="mt-3 rounded-md border border-[color:var(--cc-line)] px-3 py-2 text-xs font-medium text-[color:var(--cc-text)] hover:border-[color:var(--cc-action)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--cc-focus)]"
              onClick={onRetry}
              type="button"
            >
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="grid min-h-64 place-items-center rounded-lg border border-dashed border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-8 text-center">
      <div className="max-w-md">
        <p className="text-base font-semibold text-[color:var(--cc-text)]">{title}</p>
        <p className="mt-2 text-sm leading-6 text-[color:var(--cc-muted)]">{body}</p>
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}

export function LoadingRows({ label = "Loading workspace data" }: { label?: string }) {
  return (
    <div aria-label={label} className="grid gap-3">
      {Array.from({ length: 8 }, (_, index) => (
        <div
          className="h-24 animate-pulse rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)]"
          key={index}
        />
      ))}
    </div>
  );
}

export function LoadingLabel({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-[color:var(--cc-muted)]">
      <Loader2 className="animate-spin" size={16} />
      {label}
    </span>
  );
}
