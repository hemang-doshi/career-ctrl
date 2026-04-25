"use client";

import {
  AlertCircle,
  ArrowRight,
  BriefcaseBusiness,
  Check,
  ClipboardList,
  FileText,
  Gauge,
  Inbox,
  KanbanSquare,
  LinkIcon,
  SearchCheck,
  Upload,
} from "lucide-react";
import { useState, useTransition } from "react";
import {
  APPLICATION_STATUSES,
  type Application,
  type ApplicationStatus,
  type CaptureDraft,
  type Job,
  type ResumeAnalysis,
  applications as seedApplications,
  analyzeResumeAgainstJob,
  captureJobFromUrl,
  jobs as seedJobs,
  moveApplication,
  resumes,
} from "@/lib/career-data";

type View = "tracker" | "inbox" | "resumes" | "analysis";

const statusLabels: Record<ApplicationStatus, string> = {
  wishlist: "Wishlist",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
};

const navItems: Array<{ id: View; label: string; icon: typeof KanbanSquare }> = [
  { id: "tracker", label: "Tracker", icon: KanbanSquare },
  { id: "inbox", label: "Capture inbox", icon: Inbox },
  { id: "resumes", label: "Resumes", icon: FileText },
  { id: "analysis", label: "Analysis", icon: Gauge },
];

function confidenceLabel(value: number) {
  if (value >= 0.75) return "high";
  if (value >= 0.45) return "review";
  return "manual";
}

function getJob(jobs: Job[], jobId: string) {
  return jobs.find((job) => job.id === jobId);
}

export function CareerDashboard({ initialView = "tracker" }: { initialView?: View }) {
  const [view, setView] = useState<View>(initialView);
  const [jobs, setJobs] = useState<Job[]>(seedJobs);
  const [applications, setApplications] = useState<Application[]>(seedApplications);
  const [drafts, setDrafts] = useState<CaptureDraft[]>([]);
  const [url, setUrl] = useState("");
  const [tableMode, setTableMode] = useState<"board" | "table">("board");
  const [selectedJobId, setSelectedJobId] = useState(seedJobs[0]?.id ?? "");
  const [resumeText, setResumeText] = useState(resumes[0]?.text ?? "");
  const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedJob = jobs.find((job) => job.id === selectedJobId) ?? jobs[0];

  function updateStatus(applicationId: string, nextStatus: ApplicationStatus) {
    const previous = applications;
    setApplications(moveApplication(applications, applicationId, nextStatus));

    window.setTimeout(() => {
      const failed = false;
      if (failed) setApplications(previous);
    }, 180);
  }

  async function captureUrl() {
    if (!url.trim()) return;
    const draft = captureJobFromUrl(url.trim());
    setDrafts((current) => [draft, ...current]);
    setUrl("");
    setView("inbox");
  }

  function confirmDraft(draft: CaptureDraft) {
    const job: Job = {
      id: `job-${Date.now()}`,
      title: draft.title,
      company: draft.company || "Unknown company",
      location: draft.location || "Location pending",
      sourceUrl: draft.sourceUrl,
      description: draft.description,
      confidence: draft.confidence,
    };
    const application: Application = {
      id: `app-${Date.now()}`,
      jobId: job.id,
      status: "wishlist",
      notes: "Created from capture inbox. Review job description before analysis.",
    };

    setJobs((current) => [job, ...current]);
    setApplications((current) => [application, ...current]);
    setDrafts((current) => current.filter((item) => item.id !== draft.id));
    setSelectedJobId(job.id);
    setView("tracker");
  }

  function runAnalysis() {
    if (!selectedJob) return;
    startTransition(() => {
      setAnalysis(
        analyzeResumeAgainstJob({
          resumeText,
          jobDescription: selectedJob.description,
        }),
      );
    });
  }

  return (
    <main className="min-h-screen bg-[var(--surface)] text-[var(--ink)]">
      <div className="grid min-h-screen lg:grid-cols-[248px_1fr]">
        <aside className="border-b border-[var(--line)] bg-[var(--panel)] px-4 py-4 lg:border-b-0 lg:border-r">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-lg bg-[var(--ink)] text-white">
              <BriefcaseBusiness size={20} />
            </div>
            <div>
              <p className="text-base font-semibold">CareerCtrl</p>
              <p className="text-xs text-[var(--muted)]">Job search command center</p>
            </div>
          </div>
          <nav className="mt-8 grid gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  className={`flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition ${
                    view === item.id
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
                  }`}
                  onClick={() => setView(item.id)}
                  type="button"
                >
                  <Icon size={17} />
                  {item.label}
                </button>
              );
            })}
          </nav>
          <div className="mt-8 rounded-lg border border-[var(--line)] bg-white p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              Fast capture
            </p>
            <div className="mt-3 flex gap-2">
              <input
                className="min-w-0 flex-1 rounded-md border border-[var(--line)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                onChange={(event) => setUrl(event.target.value)}
                placeholder="Paste job URL"
                value={url}
              />
              <button
                aria-label="Capture URL"
                className="grid size-10 place-items-center rounded-md bg-[var(--ink)] text-white"
                onClick={captureUrl}
                type="button"
              >
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
        </aside>

        <section className="min-w-0 px-4 py-5 sm:px-6 lg:px-8">
          <header className="flex flex-col gap-4 border-b border-[var(--line)] pb-5 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-sm font-medium text-[var(--muted)]">V1 workspace</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-normal">
                Tracker, capture, and resume fit
              </h1>
            </div>
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="rounded-md border border-[var(--line)] bg-white px-3 py-2">
                {applications.length} applications
              </span>
              <span className="rounded-md border border-[var(--line)] bg-white px-3 py-2">
                {drafts.length} drafts
              </span>
              <span className="rounded-md border border-[var(--line)] bg-white px-3 py-2">
                Supabase-ready
              </span>
            </div>
          </header>

          {view === "tracker" && (
            <TrackerView
              applications={applications}
              jobs={jobs}
              mode={tableMode}
              onModeChange={setTableMode}
              onStatusChange={updateStatus}
            />
          )}
          {view === "inbox" && <InboxView drafts={drafts} onConfirm={confirmDraft} />}
          {view === "resumes" && (
            <ResumeView resumeText={resumeText} onResumeTextChange={setResumeText} />
          )}
          {view === "analysis" && selectedJob && (
            <AnalysisView
              analysis={analysis}
              isPending={isPending}
              jobs={jobs}
              onJobChange={setSelectedJobId}
              onRun={runAnalysis}
              selectedJobId={selectedJob.id}
            />
          )}
        </section>
      </div>
    </main>
  );
}

function TrackerView({
  applications,
  jobs,
  mode,
  onModeChange,
  onStatusChange,
}: {
  applications: Application[];
  jobs: Job[];
  mode: "board" | "table";
  onModeChange: (mode: "board" | "table") => void;
  onStatusChange: (applicationId: string, nextStatus: ApplicationStatus) => void;
}) {
  return (
    <div className="py-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Application tracker</h2>
        <div className="flex rounded-md border border-[var(--line)] bg-white p-1">
          {(["board", "table"] as const).map((item) => (
            <button
              className={`rounded px-3 py-1.5 text-sm ${
                mode === item ? "bg-[var(--ink)] text-white" : "text-[var(--muted)]"
              }`}
              key={item}
              onClick={() => onModeChange(item)}
              type="button"
            >
              {item === "board" ? "Board" : "Table"}
            </button>
          ))}
        </div>
      </div>
      {mode === "board" ? (
        <div className="grid gap-3 xl:grid-cols-5">
          {APPLICATION_STATUSES.map((status) => (
            <section
              className="min-h-64 rounded-lg border border-[var(--line)] bg-white p-3"
              key={status}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const applicationId = event.dataTransfer.getData("text/plain");
                if (applicationId) onStatusChange(applicationId, status);
              }}
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">{statusLabels[status]}</h3>
                <span className="text-xs text-[var(--muted)]">
                  {applications.filter((item) => item.status === status).length}
                </span>
              </div>
              <div className="grid gap-3">
                {applications
                  .filter((application) => application.status === status)
                  .map((application) => {
                    const job = getJob(jobs, application.jobId);
                    return (
                      <article
                        className="rounded-md border border-[var(--line)] p-3"
                        draggable
                        key={application.id}
                        onDragStart={(event) => {
                          event.dataTransfer.setData("text/plain", application.id);
                          event.dataTransfer.effectAllowed = "move";
                        }}
                      >
                        <p className="font-medium">{job?.title}</p>
                        <p className="mt-1 text-sm text-[var(--muted)]">{job?.company}</p>
                        <p className="mt-3 line-clamp-2 text-xs text-[var(--muted)]">
                          {application.notes}
                        </p>
                        <select
                          className="mt-3 w-full rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 py-2 text-sm"
                          onChange={(event) =>
                            onStatusChange(application.id, event.target.value as ApplicationStatus)
                          }
                          value={application.status}
                        >
                          {APPLICATION_STATUSES.map((option) => (
                            <option key={option} value={option}>
                              {statusLabels[option]}
                            </option>
                          ))}
                        </select>
                      </article>
                    );
                  })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-[var(--line)] bg-white">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-[var(--surface)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Next note</th>
              </tr>
            </thead>
            <tbody>
              {applications.map((application) => {
                const job = getJob(jobs, application.jobId);
                return (
                  <tr className="border-t border-[var(--line)]" key={application.id}>
                    <td className="px-4 py-3 font-medium">{job?.title}</td>
                    <td className="px-4 py-3 text-[var(--muted)]">{job?.company}</td>
                    <td className="px-4 py-3">{statusLabels[application.status]}</td>
                    <td className="px-4 py-3 text-[var(--muted)]">{application.contact ?? "None"}</td>
                    <td className="px-4 py-3 text-[var(--muted)]">{application.notes}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function InboxView({
  drafts,
  onConfirm,
}: {
  drafts: CaptureDraft[];
  onConfirm: (draft: CaptureDraft) => void;
}) {
  return (
    <div className="py-6">
      <h2 className="text-lg font-semibold">Capture inbox</h2>
      <div className="mt-4 grid gap-3">
        {drafts.length === 0 && (
          <div className="rounded-lg border border-dashed border-[var(--line)] bg-white p-8 text-center">
            <Inbox className="mx-auto text-[var(--muted)]" />
            <p className="mt-3 font-medium">No drafts waiting for review</p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Paste a job post, ATS page, or form URL in fast capture.
            </p>
          </div>
        )}
        {drafts.map((draft) => (
          <article className="rounded-lg border border-[var(--line)] bg-white p-4" key={draft.id}>
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <p className="flex items-center gap-2 text-sm text-[var(--muted)]">
                  <LinkIcon size={15} />
                  {draft.sourceType}
                </p>
                <h3 className="mt-2 text-lg font-semibold">{draft.title}</h3>
                <p className="text-sm text-[var(--muted)]">{draft.company || "Company pending"}</p>
              </div>
              <button
                className="inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
                onClick={() => onConfirm(draft)}
                type="button"
              >
                <Check size={16} />
                Confirm draft
              </button>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-4">
              {Object.entries(draft.confidence).map(([field, value]) => (
                <span
                  className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs"
                  key={field}
                >
                  {field}: {confidenceLabel(value)}
                </span>
              ))}
            </div>
            <p className="mt-4 text-sm text-[var(--muted)]">{draft.sourceUrl}</p>
          </article>
        ))}
      </div>
    </div>
  );
}

function ResumeView({
  resumeText,
  onResumeTextChange,
}: {
  resumeText: string;
  onResumeTextChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-5 py-6 lg:grid-cols-[1fr_320px]">
      <section>
        <h2 className="text-lg font-semibold">Resume workspace</h2>
        <textarea
          className="mt-4 min-h-96 w-full rounded-lg border border-[var(--line)] bg-white p-4 text-sm leading-6 outline-none focus:border-[var(--accent)]"
          onChange={(event) => onResumeTextChange(event.target.value)}
          value={resumeText}
        />
      </section>
      <aside className="rounded-lg border border-[var(--line)] bg-white p-4">
        <Upload className="text-[var(--accent)]" />
        <h3 className="mt-3 font-semibold">Upload path</h3>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
          V1 stores PDFs in Supabase Storage and parses text server-side. This local
          workspace lets you edit the extracted text before analysis.
        </p>
        <div className="mt-4 rounded-md bg-[var(--surface)] p-3 text-sm">
          Skills detected: React, TypeScript, Next.js, Supabase, Postgres, AI workflows
        </div>
      </aside>
    </div>
  );
}

function AnalysisView({
  analysis,
  isPending,
  jobs,
  onJobChange,
  onRun,
  selectedJobId,
}: {
  analysis: ResumeAnalysis | null;
  isPending: boolean;
  jobs: Job[];
  onJobChange: (jobId: string) => void;
  onRun: () => void;
  selectedJobId: string;
}) {
  return (
    <div className="grid gap-5 py-6 lg:grid-cols-[360px_1fr]">
      <aside className="rounded-lg border border-[var(--line)] bg-white p-4">
        <h2 className="text-lg font-semibold">Run analysis</h2>
        <label className="mt-4 block text-sm font-medium">Target role</label>
        <select
          className="mt-2 w-full rounded-md border border-[var(--line)] px-3 py-2 text-sm"
          onChange={(event) => onJobChange(event.target.value)}
          value={selectedJobId}
        >
          {jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title} at {job.company}
            </option>
          ))}
        </select>
        <button
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md bg-[var(--ink)] px-4 py-2.5 text-sm font-medium text-white"
          disabled={isPending}
          onClick={onRun}
          type="button"
        >
          <SearchCheck size={17} />
          {isPending ? "Analyzing" : "Analyze fit"}
        </button>
      </aside>
      <section className="rounded-lg border border-[var(--line)] bg-white p-5">
        {!analysis ? (
          <div className="grid min-h-80 place-items-center text-center">
            <div>
              <ClipboardList className="mx-auto text-[var(--muted)]" />
              <p className="mt-3 font-medium">No scorecard yet</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Choose a role and run resume analysis.
              </p>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm text-[var(--muted)]">Match score</p>
                <p className="text-5xl font-semibold">{analysis.matchScore}</p>
              </div>
              <div className="rounded-lg bg-[var(--surface)] p-4 text-sm">
                {analysis.matchedKeywords.length} matched keywords,{" "}
                {analysis.missingKeywords.length} missing
              </div>
            </div>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <ScorePanel title="Missing keywords" items={analysis.missingKeywords} />
              <ScorePanel title="Evidence gaps" items={analysis.evidenceGaps} />
              <ScorePanel title="Suggested edits" items={analysis.suggestions} />
              <div className="rounded-lg border border-[var(--line)] p-4">
                <h3 className="flex items-center gap-2 font-semibold">
                  <AlertCircle size={17} />
                  ATS parsed view
                </h3>
                <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
                  {analysis.atsView.plainTextPreview}
                </p>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function ScorePanel({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-lg border border-[var(--line)] p-4">
      <h3 className="font-semibold">{title}</h3>
      <div className="mt-3 grid gap-2">
        {items.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No issues detected.</p>
        ) : (
          items.map((item) => (
            <p className="rounded-md bg-[var(--surface)] px-3 py-2 text-sm" key={item}>
              {item}
            </p>
          ))
        )}
      </div>
    </div>
  );
}
