import { AlertTriangle, BriefcaseBusiness, RefreshCw } from "lucide-react";

export function WorkspaceSetupState({
  missing,
  title = "Workspace setup is incomplete",
}: {
  missing: readonly string[];
  title?: string;
}) {
  const missingVars =
    missing.length > 0
      ? missing
      : ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"];

  return (
    <main className="min-h-screen bg-[color:var(--cc-bg)] px-4 py-10 text-[color:var(--cc-text)]">
      <section
        aria-live="assertive"
        className="mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-3xl items-center"
      >
        <div className="w-full rounded-lg border border-[color:var(--cc-danger-border)] bg-[color:var(--cc-panel)] p-6 shadow-2xl shadow-black/30 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-elevated)] text-[color:var(--cc-action)]">
              <BriefcaseBusiness size={22} />
            </div>
            <div>
              <p className="text-sm text-[color:var(--cc-muted)]">CareerCtrl workspace</p>
              <h1 className="text-2xl font-semibold">{title}</h1>
            </div>
          </div>

          <div className="mt-6 flex gap-3 rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-elevated)] p-4">
            <AlertTriangle className="mt-0.5 shrink-0 text-[color:var(--cc-warning)]" />
            <div className="min-w-0">
              <p className="font-semibold">CareerCtrl requires Supabase before the workspace can load.</p>
              <p className="mt-2 text-sm leading-6 text-[color:var(--cc-muted)]">
                Configure the public Supabase project URL and anon key for this environment. Server
                credentials are required by backend APIs for ingestion, resume artifacts, and worker
                operations.
              </p>
            </div>
          </div>

          <div className="mt-6">
            <p className="text-sm font-semibold text-[color:var(--cc-muted)]">Missing configuration</p>
            <ul className="mt-3 grid gap-2">
              {missingVars.map((key) => (
                <li
                  className="rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] px-3 py-2 font-mono text-sm text-[color:var(--cc-warning)]"
                  key={key}
                >
                  {key}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <a
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-[color:var(--cc-action)] px-4 text-sm font-semibold text-black hover:bg-[color:var(--cc-action-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--cc-focus)]"
              href="/app"
            >
              <RefreshCw size={16} />
              Retry connection
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
