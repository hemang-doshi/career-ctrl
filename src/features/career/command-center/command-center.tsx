"use client";

import {
  Activity,
  BriefcaseBusiness,
  Database,
  FileText,
  ListChecks,
  LogOut,
  RefreshCw,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient, SupabaseSetupError } from "@/lib/supabase";
import { ApplyQueueView } from "../apply-queue/apply-queue";
import { CorpusHealthView } from "../corpus-health/corpus-health";
import { JobDetailPanel } from "../job-detail/job-detail-panel";
import { OpportunitiesFeed } from "../opportunities/opportunities-feed";
import { ResumeLabView } from "../resume-lab/resume-lab";
import {
  compileResumeVersion,
  createResumeVersion,
  defaultOpportunityFilters,
  dismissOpportunity,
  fetchApplyQueue,
  fetchCorpusHealth,
  fetchOpportunities,
  fetchOpportunityDetail,
  fetchResumeVersions,
  markApplicationSubmitted,
  saveOpportunity,
  selectResumeForApplication,
  startApplyPrep,
  updateApplicationChecklist,
  updateResumeVersion,
} from "../shared/api-client";
import { LoadingLabel } from "../shared/ui";
import type {
  ApplyQueue,
  CareerModule,
  CorpusHealth,
  Loadable,
  OpportunityDetail,
  OpportunityFilters,
  OpportunityPage,
  OpportunityState,
  OpportunitySummary,
  ResumeVersionPage,
} from "../shared/types";
import { WorkspaceSetupState } from "./setup-state";

type SessionState =
  | { status: "checking" }
  | { status: "authenticated"; email: string }
  | { status: "unauthenticated" }
  | { status: "setup-error"; missing: string[] };

const navItems: Array<{ id: CareerModule; label: string; icon: typeof Search }> = [
  { id: "opportunities", label: "Opportunities", icon: Search },
  { id: "apply", label: "Apply Queue", icon: ListChecks },
  { id: "resume", label: "Resume Lab", icon: FileText },
  { id: "health", label: "Corpus Health", icon: Activity },
];

export function CommandCenter({
  initialModule = "opportunities",
}: {
  initialModule?: CareerModule;
}) {
  const [session, setSession] = useState<SessionState>({ status: "checking" });
  const [activeModule, setActiveModule] = useState<CareerModule>(initialModule);
  const [filters, setFilters] = useState<OpportunityFilters>(() => defaultOpportunityFilters());
  const [opportunities, setOpportunities] = useState<Loadable<OpportunityPage>>({
    status: "idle",
  });
  const [applyQueue, setApplyQueue] = useState<Loadable<ApplyQueue>>({ status: "idle" });
  const [resumeVersions, setResumeVersions] = useState<Loadable<ResumeVersionPage>>({
    status: "idle",
  });
  const [corpusHealth, setCorpusHealth] = useState<Loadable<CorpusHealth>>({
    status: "idle",
  });
  const [selectedOpportunity, setSelectedOpportunity] = useState<OpportunitySummary | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<Loadable<OpportunityDetail>>({
    status: "idle",
  });
  const [selectedApplicationId, setSelectedApplicationId] = useState<string | null>(null);
  const [applyState, setApplyState] = useState<OpportunityState>("saved");
  const [statusMessage, setStatusMessage] = useState("Workspace initialized.");

  useEffect(() => {
    let mounted = true;

    async function checkSession() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data, error } = await supabase.auth.getSession();

        if (!mounted) return;
        if (error) {
          setStatusMessage(error.message);
          setSession({ status: "unauthenticated" });
          return;
        }

        const email = data.session?.user.email;
        setSession(email ? { status: "authenticated", email } : { status: "unauthenticated" });
      } catch (error) {
        if (!mounted) return;
        if (error instanceof SupabaseSetupError) {
          setSession({ status: "setup-error", missing: error.missing });
          return;
        }
        setStatusMessage(error instanceof Error ? error.message : "Unable to verify session.");
        setSession({ status: "unauthenticated" });
      }
    }

    void checkSession();

    return () => {
      mounted = false;
    };
  }, []);

  const loadOpportunities = useCallback(async (nextFilters: OpportunityFilters) => {
    setOpportunities({ status: "loading" });
    try {
      setOpportunities({ status: "success", data: await fetchOpportunities(nextFilters) });
    } catch (error) {
      setOpportunities({ status: "error", message: errorMessage(error) });
    }
  }, []);

  const loadApplyQueue = useCallback(async () => {
    setApplyQueue({ status: "loading" });
    try {
      const data = await fetchApplyQueue();
      setApplyQueue({ status: "success", data });
      setSelectedApplicationId((current) => current ?? data.items[0]?.applicationId ?? null);
    } catch (error) {
      setApplyQueue({ status: "error", message: errorMessage(error) });
    }
  }, []);

  const loadResumeVersions = useCallback(async () => {
    setResumeVersions({ status: "loading" });
    try {
      setResumeVersions({ status: "success", data: await fetchResumeVersions() });
    } catch (error) {
      setResumeVersions({ status: "error", message: errorMessage(error) });
    }
  }, []);

  const loadCorpusHealth = useCallback(async () => {
    setCorpusHealth({ status: "loading" });
    try {
      setCorpusHealth({ status: "success", data: await fetchCorpusHealth() });
    } catch (error) {
      setCorpusHealth({ status: "error", message: errorMessage(error) });
    }
  }, []);

  const loadSelectedDetail = useCallback(async (opportunity: OpportunitySummary) => {
    setSelectedOpportunity(opportunity);
    setSelectedDetail({ status: "loading" });
    try {
      setSelectedDetail({ status: "success", data: await fetchOpportunityDetail(opportunity.id) });
    } catch (error) {
      setSelectedDetail({ status: "error", message: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    if (session.status !== "authenticated") return;
    const handle = window.setTimeout(() => {
      void loadOpportunities(filters);
    }, 0);

    return () => window.clearTimeout(handle);
  }, [filters, loadOpportunities, session.status]);

  useEffect(() => {
    if (session.status !== "authenticated") return;
    const handle = window.setTimeout(() => {
      void loadApplyQueue();
      void loadResumeVersions();
      void loadCorpusHealth();
    }, 0);

    return () => window.clearTimeout(handle);
  }, [loadApplyQueue, loadCorpusHealth, loadResumeVersions, session.status]);

  const selectedApplication = useMemo(() => {
    if (applyQueue.status !== "success") return null;
    return (
      applyQueue.data.items.find((item) => item.applicationId === selectedApplicationId) ??
      applyQueue.data.items[0] ??
      null
    );
  }, [applyQueue, selectedApplicationId]);

  async function runAction(label: string, action: () => Promise<unknown>) {
    setStatusMessage(`${label}...`);
    try {
      await action();
      setStatusMessage(`${label} completed.`);
      await Promise.all([loadOpportunities(filters), loadApplyQueue(), loadResumeVersions()]);
      if (selectedOpportunity) {
        await loadSelectedDetail(selectedOpportunity);
      }
    } catch (error) {
      setStatusMessage(errorMessage(error));
    }
  }

  async function signOut() {
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    } finally {
      setSession({ status: "unauthenticated" });
    }
  }

  if (session.status === "checking") {
    return (
      <main className="grid min-h-screen place-items-center bg-[color:var(--cc-bg)] text-[color:var(--cc-text)]">
        <LoadingLabel label="Checking workspace session..." />
      </main>
    );
  }

  if (session.status === "setup-error") {
    return <WorkspaceSetupState missing={session.missing} />;
  }

  if (session.status === "unauthenticated") {
    return <AuthRequiredState message={statusMessage} />;
  }

  return (
    <main className="min-h-screen bg-[color:var(--cc-bg)] text-[color:var(--cc-text)]">
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[color:var(--cc-action)] focus:px-4 focus:py-2 focus:text-black"
        href="#command-center-main"
      >
        Skip to command center
      </a>
      <div className="grid min-h-screen lg:grid-cols-[264px_minmax(0,1fr)]">
        <aside className="flex border-b border-[color:var(--cc-line)] bg-[color:var(--cc-rail)] p-4 lg:min-h-screen lg:flex-col lg:border-b-0 lg:border-r">
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <div className="flex items-center gap-3">
              <div className="grid size-11 place-items-center rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-elevated)] text-[color:var(--cc-action)]">
                <BriefcaseBusiness size={22} />
              </div>
              <div className="min-w-0">
                <p className="font-semibold">CareerCtrl</p>
                <p className="truncate text-xs text-[color:var(--cc-muted)]">{session.email}</p>
              </div>
            </div>

            <nav aria-label="Workspace modules" className="flex gap-2 overflow-x-auto lg:grid lg:overflow-visible">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    className={`inline-flex min-h-11 shrink-0 items-center gap-3 rounded-md border px-3 text-sm font-medium ${
                      activeModule === item.id
                        ? "border-[color:var(--cc-action)] bg-[color:var(--cc-action-bg)] text-[color:var(--cc-action)]"
                        : "border-transparent text-[color:var(--cc-muted)] hover:bg-[color:var(--cc-elevated)] hover:text-[color:var(--cc-text)]"
                    }`}
                    key={item.id}
                    onClick={() => setActiveModule(item.id)}
                    type="button"
                  >
                    <Icon size={17} />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <button
            className="ml-3 inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-[color:var(--cc-line)] px-3 text-sm font-medium text-[color:var(--cc-muted)] hover:text-[color:var(--cc-text)] lg:ml-0 lg:mt-auto"
            onClick={signOut}
            type="button"
          >
            <LogOut size={16} />
            Sign out
          </button>
        </aside>

        <section className="min-w-0 p-4 sm:p-6">
          <header className="rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-4">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
              <div>
                <p className="text-sm font-medium text-[color:var(--cc-muted)]">Electric OS</p>
                <h1 className="mt-1 text-2xl font-semibold">Command Center</h1>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-[color:var(--cc-muted)]">
                  Discover opportunities, prepare a selected resume version, and track manual
                  external submissions from one authenticated workspace.
                </p>
              </div>
              <button
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-[color:var(--cc-line)] px-4 text-sm font-medium text-[color:var(--cc-text)] hover:border-[color:var(--cc-action)]"
                onClick={() => {
                  void Promise.all([
                    loadOpportunities(filters),
                    loadApplyQueue(),
                    loadResumeVersions(),
                    loadCorpusHealth(),
                  ]);
                }}
                type="button"
              >
                <RefreshCw size={16} />
                Refresh workspace
              </button>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-4">
              <HeaderMetric
                icon="database"
                label="Active opportunities"
                value={metricValue(opportunities, (data) => data.activeCount ?? data.items.length)}
              />
              <HeaderMetric
                icon="activity"
                label="Fresh corpus"
                value={metricValue(corpusHealth, (data) => data.freshOpportunities)}
              />
              <HeaderMetric
                icon="list"
                label="In apply prep"
                value={metricValue(applyQueue, (data) =>
                  data.items.filter((item) => item.state === "apply_prep").length,
                )}
              />
              <HeaderMetric
                icon="resume"
                label="Resume versions"
                value={metricValue(resumeVersions, (data) => data.items.length)}
              />
            </div>

            <p aria-live="polite" className="mt-4 text-sm text-[color:var(--cc-muted)]">
              {statusMessage}
            </p>
          </header>

          <div
            className="mt-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_400px]"
            id="command-center-main"
          >
            <div className="min-w-0">
              {activeModule === "opportunities" && (
                <OpportunitiesFeed
                  filters={filters}
                  loadable={opportunities}
                  onDismiss={(id) => {
                    void runAction("Dismiss opportunity", () => dismissOpportunity(id));
                  }}
                  onFiltersChange={setFilters}
                  onRetry={() => {
                    void loadOpportunities(filters);
                  }}
                  onSave={(id) => {
                    void runAction("Save opportunity", () => saveOpportunity(id));
                  }}
                  onSelect={(opportunity) => {
                    void loadSelectedDetail(opportunity);
                  }}
                  onStartPrep={(id) => {
                    void runAction("Start application prep", () => startApplyPrep(id));
                    setActiveModule("apply");
                  }}
                  selectedId={selectedOpportunity?.id}
                />
              )}
              {activeModule === "apply" && (
                <ApplyQueueView
                  activeState={applyState}
                  loadable={applyQueue}
                  onChecklistChange={async (applicationId, checklist) => {
                    setStatusMessage("Saving checklist...");
                    try {
                      await updateApplicationChecklist(applicationId, checklist);
                      setStatusMessage("Checklist updated.");
                      await loadApplyQueue();
                      if (selectedOpportunity) {
                        await loadSelectedDetail(selectedOpportunity);
                      }
                    } catch (error) {
                      setStatusMessage(errorMessage(error));
                      throw error;
                    }
                  }}
                  onMarkSubmitted={async (applicationId) => {
                    if (
                      !window.confirm(
                        "CareerCtrl will update your tracker. It does not submit anything to the employer.",
                      )
                    ) {
                      return;
                    }

                    setStatusMessage("Mark externally submitted...");
                    try {
                      await markApplicationSubmitted(applicationId);
                      setStatusMessage("Application marked externally submitted.");
                      setApplyState("submitted");
                      await Promise.all([loadOpportunities(filters), loadApplyQueue()]);
                      if (selectedOpportunity) {
                        await loadSelectedDetail(selectedOpportunity);
                      }
                    } catch (error) {
                      setStatusMessage(errorMessage(error));
                      throw error;
                    }
                  }}
                  onOpenResumeLab={() => setActiveModule("resume")}
                  onRetry={() => {
                    void loadApplyQueue();
                  }}
                  onSelectApplication={(item) => {
                    setSelectedApplicationId(item.applicationId);
                    setSelectedOpportunity(item.opportunity);
                    void loadSelectedDetail(item.opportunity);
                  }}
                  onStateChange={setApplyState}
                  selectedApplicationId={selectedApplicationId}
                />
              )}
              {activeModule === "resume" && (
                <ResumeLabView
                  loadable={resumeVersions}
                  onCompile={(id) => {
                    void runAction("Request PDF compile", () => compileResumeVersion(id));
                  }}
                  onCreate={(version) => {
                    void runAction("Create resume version", () => createResumeVersion(version));
                  }}
                  onRetry={() => {
                    void loadResumeVersions();
                  }}
                  onSave={(id, version) => {
                    void runAction("Save resume source", () => updateResumeVersion(id, version));
                  }}
                  onSelectForApplication={(resumeVersionId) => {
                    if (!selectedApplication) {
                      setStatusMessage("Select an application from Apply Queue before attaching a resume.");
                      return;
                    }
                    void runAction("Attach resume to application", () =>
                      selectResumeForApplication(
                        selectedApplication.applicationId,
                        resumeVersionId,
                      ),
                    );
                  }}
                  targetApplication={selectedApplication}
                />
              )}
              {activeModule === "health" && (
                <CorpusHealthView
                  loadable={corpusHealth}
                  onRetry={() => {
                    void loadCorpusHealth();
                  }}
                />
              )}
            </div>

            <JobDetailPanel
              detail={selectedDetail}
              onDismiss={(id) => {
                void runAction("Dismiss opportunity", () => dismissOpportunity(id));
              }}
              onRetry={() => {
                if (selectedOpportunity) void loadSelectedDetail(selectedOpportunity);
              }}
              onSave={(id) => {
                void runAction("Save opportunity", () => saveOpportunity(id));
              }}
              onStartPrep={(id) => {
                void runAction("Start application prep", () => startApplyPrep(id));
                setActiveModule("apply");
              }}
              selected={selectedOpportunity}
            />
          </div>
        </section>
      </div>
    </main>
  );
}

function AuthRequiredState({ message }: { message: string }) {
  return (
    <main className="grid min-h-screen place-items-center bg-[color:var(--cc-bg)] px-4 text-[color:var(--cc-text)]">
      <section className="w-full max-w-xl rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-6">
        <div className="flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-elevated)] text-[color:var(--cc-action)]">
            <BriefcaseBusiness size={22} />
          </div>
          <div>
            <p className="text-sm text-[color:var(--cc-muted)]">CareerCtrl</p>
            <h1 className="text-2xl font-semibold">Sign in to your CareerCtrl workspace.</h1>
          </div>
        </div>
        <p className="mt-4 text-sm leading-6 text-[color:var(--cc-muted)]">
          Production workspace data requires a Supabase-authenticated session. {message}
        </p>
        <a
          className="mt-6 inline-flex min-h-10 items-center justify-center rounded-md bg-[color:var(--cc-action)] px-4 text-sm font-semibold text-black hover:bg-[color:var(--cc-action-strong)]"
          href="/login"
        >
          Open sign in
        </a>
      </section>
    </main>
  );
}

function HeaderMetric({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: "database" | "activity" | "list" | "resume";
}) {
  const Icon =
    icon === "database" ? Database : icon === "resume" ? FileText : icon === "list" ? ListChecks : Activity;

  return (
    <div className="rounded-md border border-[color:var(--cc-line)] bg-[color:var(--cc-bg)] p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-[color:var(--cc-subtle)]">
          {label}
        </p>
        <Icon className="text-[color:var(--cc-action)]" size={16} />
      </div>
      <p className="mt-2 text-xl font-semibold">{value}</p>
    </div>
  );
}

function metricValue<T>(loadable: Loadable<T>, read: (data: T) => number | string) {
  if (loadable.status === "success") return String(read(loadable.data));
  if (loadable.status === "loading") return "Loading";
  if (loadable.status === "error") return "Needs API";
  return "Pending";
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "CareerCtrl could not complete the request.";
}
