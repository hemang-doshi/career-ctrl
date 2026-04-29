"use client";

import {
  AlertCircle,
  ArrowRight,
  BriefcaseBusiness,
  Check,
  ClipboardList,
  FileText,
  Gauge,
  Globe2,
  Info,
  Inbox,
  KanbanSquare,
  LinkIcon,
  Loader2,
  LogOut,
  Menu,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useRef, useState, useTransition } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ConfidenceBadge } from "@/components/career/confidence-badge";
import { JobDetailSheet } from "@/components/career/job-detail-sheet";
import { TodaysQuestCard } from "@/components/career/todays-quest-card";
import {
  APPLICATION_STATUSES,
  type Application,
  type ApplicationStatus,
  type CaptureDraft,
  type CaptureResult,
  type Job,
  type OnboardingProfile,
  type OnboardingProfileInput,
  type ResumeAnalysis,
  type ResumeProfile,
  defaultOnboardingProfile,
  getOnboardingProfileGaps,
  getResumeTextDiagnostics,
  moveApplication,
  normalizeOnboardingProfile,
} from "@/lib/career-data";
import {
  type WorkspaceMode,
  confirmDraft as persistConfirmedDraft,
  loadWorkspace,
  persistCaptureResult,
  rejectDraft as persistRejectedDraft,
  saveOnboardingProfile,
  signOut,
  updateApplicationDetails,
  updateApplicationStatus,
} from "@/lib/career-store";
import type { IngestionRun, IngestionTask, JobSource } from "@/lib/ingestion-types";
import {
  averageConfidence,
  getCaptureInboxGroup,
  getSourceDomain,
  type CaptureInboxGroup,
} from "@/lib/ingestion-ui";
import { readJsonResponseSafe, resolveApiErrorMessage } from "@/lib/http-response";
import type { AutoApplyRun, TailoredResumeVersion } from "@/lib/apply-prep-types";
import { cn } from "@/lib/utils";
import {
  canPrepareAutoApply,
  getApplicationStageCounts,
  getTrackerAutoApplyChip,
  sortApplicationsForTracker,
  type TrackerSort,
} from "@/lib/tracker-ui";

type View = "opportunities" | "tracker" | "apply" | "resumes" | "analysis" | "settings";

const statusLabels: Record<ApplicationStatus, string> = {
  wishlist: "Wishlist",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
};

const navItems: Array<{ id: View; label: string; icon: typeof KanbanSquare }> = [
  { id: "opportunities", label: "Opportunities", icon: Globe2 },
  { id: "tracker", label: "Tracker", icon: KanbanSquare },
  { id: "apply", label: "Apply", icon: ClipboardList },
  { id: "resumes", label: "Resume", icon: FileText },
  { id: "analysis", label: "Analysis", icon: Gauge },
  { id: "settings", label: "Settings", icon: Settings },
];

const viewVariants = {
  initial: { opacity: 0, y: 10, filter: "blur(3px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -8, filter: "blur(2px)" },
};

const listVariants = {
  animate: {
    transition: {
      staggerChildren: 0.035,
    },
  },
};

const itemVariants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
};

const inboxFilters: Array<{ id: CaptureInboxGroup; label: string }> = [
  { id: "all", label: "All" },
  { id: "needs_review", label: "Needs Review" },
  { id: "duplicates", label: "Duplicates" },
  { id: "blocked", label: "Blocked" },
  { id: "low_confidence", label: "Low Confidence" },
  { id: "forms_generic", label: "Forms/Generic" },
];

const onboardingOptions = {
  targetRoles: ["Product Engineer", "Frontend Engineer", "Full Stack Engineer", "AI Engineer", "Product Manager"],
  seniority: ["Early career", "Mid-level", "Senior", "Staff/Lead", "Manager"],
  industries: ["SaaS", "AI/ML", "Fintech", "Healthcare", "Developer tools", "Consumer"],
  companyStages: ["Seed", "Series A-B", "Growth", "Public company", "Agency/consulting"],
  workModes: ["remote", "hybrid", "onsite"],
  locations: ["Remote", "India", "US", "Europe", "Bengaluru", "Mumbai", "Pune", "Hyderabad"],
  relocationPreference: ["No relocation", "Open to relocate", "Relocation required"],
  workAuthorization: ["Authorized", "Need sponsorship", "OPT/CPT", "Country-specific"],
  sponsorshipRequirement: ["No sponsorship", "Sponsorship needed", "Open depending on country"],
  noticePeriod: ["Immediate", "15 days", "30 days", "60 days", "90 days"],
  compensationRange: ["Flexible", "20-40 LPA", "40-60 LPA", "60+ LPA", "$100k-$150k", "$150k+"],
  dealbreakers: ["Unpaid assignment", "Night shift", "No remote option", "Below range", "No visa support"],
  scheduleConstraints: ["No night shift", "Limited weekends", "Needs flexible hours", "Can travel", "Cannot travel"],
  topSkills: ["React", "TypeScript", "Next.js", "Supabase", "Postgres", "AI workflows", "Product strategy"],
  storyPrompts: [
    "Built a product from zero to one",
    "Improved a workflow with measurable impact",
    "Led a migration or refactor",
    "Integrated AI into a product flow",
    "Owned customer-facing delivery",
  ],
};

const OPPORTUNITY_PAGE_SIZE = 100;

type GlobalJobsPageStatus = "open" | "saved" | "applied" | "dismissed";
type GlobalJobsPageSort = "latest" | "fit" | "source_quality";

type GlobalJobsPageItem = {
  id: string;
  status: GlobalJobsPageStatus;
  sourceUrl: string;
  provider: string;
  canonicalUrl?: string | null;
  title: string;
  companyName: string;
  locationText?: string | null;
  descriptionText: string;
  summaryText?: string | null;
  remoteMode: string;
  employmentType: string;
  compensation: Record<string, unknown>;
  tags: string[];
  sourceQualityScore: number;
  active: boolean;
  publishedAt?: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  overlay: {
    saved: boolean;
    dismissed: boolean;
    lastAction: string;
    savedAt?: string | null;
    dismissedAt?: string | null;
    trackerJobId?: string;
    applicationId?: string;
    appliedApplicationId?: string | null;
  };
  fit: {
    score: number;
    band: string;
    reasons: string[];
    computedAt?: string | null;
  };
  tracker: {
    jobId?: string;
    applicationId?: string;
    applicationStatus?: ApplicationStatus;
  };
};

type GlobalJobsListResponse = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  jobs: GlobalJobsPageItem[];
};

type GlobalJobsDiagnosticsResponse = {
  canonicalTotal: number;
  activeCanonicalTotal: number;
  queuedTaskCount: number;
  runningTaskCount: number;
  connectorInstanceCount: number;
  enabledTargetCount: number;
  activeRunCount: number;
  lastSuccessfulCrawlAt: string | null;
  starterSourceCount: number;
  managedStarterConnectorCount: number;
  sourceTypeContributions: Record<string, number>;
  missingWorkerConfig: string[];
  corpusInitialized: boolean;
};

function buildPaginationWindow(page: number, totalPages: number) {
  if (totalPages <= 0) return [];

  const radius = 2;
  const start = Math.max(1, page - radius);
  const end = Math.min(totalPages, page + radius);
  const pages = new Set<number>([1, totalPages]);

  for (let current = start; current <= end; current += 1) {
    pages.add(current);
  }

  return Array.from(pages).sort((left, right) => left - right);
}

function getJob(jobs: Job[], jobId: string) {
  return jobs.find((job) => job.id === jobId);
}

function modeLabel(mode: WorkspaceMode) {
  return mode === "live" ? "Supabase live" : mode;
}

function toggleValue(values: string[], value: string) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function notify(message: string) {
  toast.message(message);
}

function isAuthSessionError(message: string) {
  return (
    message.includes("No Supabase user session found") ||
    message.startsWith("Supabase auth check failed:")
  );
}

export function CareerDashboard({ initialView = "opportunities" }: { initialView?: View }) {
  const router = useRouter();
  const [view, setView] = useState<View>(initialView);
  const [mode, setMode] = useState<WorkspaceMode>("live");
  const [userEmail, setUserEmail] = useState<string | undefined>();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [drafts, setDrafts] = useState<CaptureDraft[]>([]);
  const [opportunityCount, setOpportunityCount] = useState(0);
  const [jobSources, setJobSources] = useState<JobSource[]>([]);
  const [ingestionRuns, setIngestionRuns] = useState<IngestionRun[]>([]);
  const [ingestionTasks, setIngestionTasks] = useState<IngestionTask[]>([]);
  const [resumeProfiles, setResumeProfiles] = useState<ResumeProfile[]>([]);
  const [onboardingProfile, setOnboardingProfile] = useState<OnboardingProfile>(defaultOnboardingProfile);
  const [onboardingRequired, setOnboardingRequired] = useState(false);
  const [captureUrl, setCaptureUrl] = useState("");
  const [captureText, setCaptureText] = useState("");
  const [tableMode, setTableMode] = useState<"board" | "table">("table");
  const [detailTarget, setDetailTarget] = useState<
    | { type: "job"; jobId: string }
    | { type: "draft"; draftId: string }
    | null
  >(null);
  const [selectedJobId, setSelectedJobId] = useState(initialView === "apply" ? "" : "");
  const [selectedResumeId, setSelectedResumeId] = useState("");
  const [resumeName, setResumeName] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(null);
  const [message, setMessage] = useState("Loading workspace...");
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploadingResume, setIsUploadingResume] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const autoAnalysisAttemptedRef = useRef(false);
  const [isPending] = useTransition();

  const applyWorkspaceState = useCallback((workspace: Awaited<ReturnType<typeof loadWorkspace>>) => {
    setMode(workspace.mode);
    setUserEmail(workspace.userEmail);
    setJobs(workspace.jobs);
    setApplications(workspace.applications);
    setDrafts(workspace.drafts);
    setJobSources(workspace.jobSources);
    setIngestionRuns(workspace.ingestionRuns);
    setIngestionTasks(workspace.ingestionTasks);
    setResumeProfiles(workspace.resumes);
    setOnboardingProfile(workspace.onboardingProfile);
    setOnboardingRequired(workspace.onboardingRequired);
    setSelectedJobId((current) =>
      current && workspace.jobs.some((job) => job.id === current) ? current : "",
    );
    setSelectedResumeId(workspace.resumes[0]?.id ?? "");
    setResumeName(workspace.resumes[0]?.name ?? "");
    setResumeText(workspace.resumes[0]?.text ?? "");
    setAnalysis(workspace.analysisRuns[0]?.analysis ?? null);
  }, []);

  const detailSheetTarget =
    detailTarget?.type === "job"
      ? (() => {
          const job = jobs.find((item) => item.id === detailTarget.jobId);
          if (!job) return null;
          return {
            type: "job" as const,
            job,
            application: applications.find((item) => item.jobId === job.id),
          };
        })()
      : detailTarget?.type === "draft"
        ? (() => {
            const draft = drafts.find((item) => item.id === detailTarget.draftId);
            return draft ? { type: "draft" as const, draft } : null;
          })()
        : null;

  useEffect(() => {
    let active = true;
    loadWorkspace()
      .then((workspace) => {
        if (!active) return;
        applyWorkspaceState(workspace);
        setWorkspaceError(null);
        setMessage(
          workspace.onboardingRequired
            ? "Complete onboarding once so CareerCtrl can prepare application answers."
            : `Live workspace loaded. ${workspace.applications.length} tracked applications ready.`,
        );
      })
      .catch((error: Error) => {
        if (!active) return;
        if (isAuthSessionError(error.message)) {
          setMessage("Session required. Redirecting to login...");
          router.replace("/login");
          return;
        }
        setWorkspaceError(error.stack ?? error.message);
        setMessage(error.message);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applyWorkspaceState, router]);

  useEffect(() => {
    if (isLoading || workspaceError || autoAnalysisAttemptedRef.current || analysis || !selectedResumeId || !resumeText.trim()) {
      return;
    }

    let active = true;
    autoAnalysisAttemptedRef.current = true;
    queueMicrotask(() => {
      if (!active) return;
      setResumeProfiles((current) =>
        current.map((resume) =>
          resume.id === selectedResumeId ? { ...resume, analysisStatus: "analyzing" } : resume,
        ),
      );
      setMessage("Preparing resume analysis so Analytics is ready when you open it...");
    });

    fetch("/api/resumes/analyze-current", { method: "POST" })
      .then(async (response) => {
        const body = (await response.json()) as { analysis?: ResumeAnalysis; error?: string };
        if (!response.ok || !body.analysis) throw new Error(body.error ?? "Resume analysis could not be prepared.");
        if (!active) return;
        setAnalysis(body.analysis);
        setResumeProfiles((current) =>
          current.map((resume) =>
            resume.id === selectedResumeId ? { ...resume, analysisStatus: "ready" } : resume,
          ),
        );
        setMessage("Resume analysis is ready.");
      })
      .catch((error) => {
        if (!active) return;
        setResumeProfiles((current) =>
          current.map((resume) =>
            resume.id === selectedResumeId ? { ...resume, analysisStatus: "missing" } : resume,
          ),
        );
        setMessage(
          error instanceof Error
            ? `${error.message} Analysis will continue automatically.`
            : "Resume analysis could not be prepared yet. Analysis will continue automatically.",
        );
      });

    return () => {
      active = false;
    };
  }, [analysis, isLoading, resumeText, selectedResumeId, workspaceError]);

  async function requestCaptureResult(): Promise<CaptureResult> {
    const response = await fetch("/api/capture", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: captureUrl.trim(), jobDescription: captureText, existingJobs: jobs }),
    });
    const body = (await response.json()) as CaptureResult & { error?: string };
    if (!response.ok) throw new Error(body.error ?? "Capture failed.");
    return body;
  }

  async function submitCapture() {
    if (!captureUrl.trim()) return;
    setMessage("Capturing job...");
    try {
      const captureResult = await requestCaptureResult();
      const result = await persistCaptureResult(captureResult);

      if (result.outcome === "auto_created") {
        const persisted = result as CaptureResult & { job?: Job; application?: Application };
        const job: Job =
          persisted.job
            ? persisted.job
            : {
                id: `job-${Date.now()}`,
                title: result.draft.title,
                company: result.draft.company || "Unknown company",
                location: result.draft.location || "Location pending",
                sourceUrl: result.draft.sourceUrl,
                sourceType: result.draft.sourceType,
                sourceExcerpt: result.draft.sourceExcerpt,
                description: result.draft.description,
                confidence: result.draft.confidence,
                extractionMetadata: result.draft.extractionMetadata,
              };
        const application: Application =
          persisted.application
            ? persisted.application
            : {
                id: `app-${Date.now()}`,
                jobId: job.id,
                status: "wishlist",
                notes: "Auto-created from high-confidence capture. Review before applying.",
              };
        setJobs((current) => [job, ...current]);
        setApplications((current) => [application, ...current]);
        setSelectedJobId(job.id);
        setView("apply");
      } else {
        setDrafts((current) => [result.draft, ...current]);
        setView("apply");
      }

      setMessage(result.message);
      notify(result.message);
      setCaptureUrl("");
      setCaptureText("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Capture failed.");
    }
  }

  async function reloadWorkspaceForSync() {
    const workspace = await loadWorkspace();
    applyWorkspaceState(workspace);
  }

  async function updateStatus(applicationId: string, nextStatus: ApplicationStatus) {
    const previous = applications;
    setApplications(moveApplication(applications, applicationId, nextStatus));
    try {
      await updateApplicationStatus(applicationId, nextStatus);
      setMessage("Application status updated.");
    } catch (error) {
      setApplications(previous);
      setMessage(error instanceof Error ? error.message : "Status update failed.");
    }
  }

  async function confirmDraft(draft: CaptureDraft) {
    try {
      const result = await persistConfirmedDraft(draft);
      if (result) {
        setJobs((current) => [result.job, ...current]);
        setApplications((current) => [result.application, ...current]);
        setSelectedJobId(result.job.id);
      }
      setDrafts((current) => current.filter((item) => item.id !== draft.id));
      setView("apply");
      setMessage("Draft confirmed and added to the tracker.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not confirm draft.");
    }
  }

  async function rejectDraft(draftId: string) {
    const previous = drafts;
    setDrafts((current) => current.filter((item) => item.id !== draftId));
    try {
      await persistRejectedDraft(draftId);
      setMessage("Draft rejected.");
    } catch (error) {
      setDrafts(previous);
      setMessage(error instanceof Error ? error.message : "Could not reject draft.");
    }
  }

  async function saveApplicationEdits(input: { notes: string; appliedDate?: string; contact?: string; interviewDate?: string }) {
    const selectedApplication = applications.find((application) => application.jobId === selectedJobId);
    if (!selectedApplication) return;
    const previous = applications;
    setApplications((current) => current.map((application) => (application.id === selectedApplication.id ? { ...application, ...input } : application)));
    try {
      await updateApplicationDetails(selectedApplication.id, input);
      setMessage("Application details saved.");
    } catch (error) {
      setApplications(previous);
      setMessage(error instanceof Error ? error.message : "Could not save application.");
    }
  }

  async function parseResumeFile(file: File) {
    const formData = new FormData();
    formData.append("file", file);
    setIsUploadingResume(true);
    setMessage("Saving current resume and preparing analysis...");
    setResumeProfiles((current) => current.map((resume) => ({ ...resume, analysisStatus: "analyzing" })));

    try {
      const response = await fetch("/api/resumes/intake", { method: "POST", body: formData });
      const { json: body, rawText } = await readJsonResponseSafe<{
        resume?: { id: string; name: string; text: string; skills: string[]; experience: string[]; filePath?: string; previewUrl?: string; mimeType?: string; analysisStatus?: "ready" | "analyzing" | "failed" | "missing" };
        analysis?: ResumeAnalysis;
        previewUrl?: string;
        error?: string;
      }>(response);
      if (!response.ok || !body?.resume || !body.analysis) {
        throw new Error(
          resolveApiErrorMessage(
            response,
            "Resume intake failed.",
            body,
            rawText,
          ),
        );
      }
      const nextResume = { ...body.resume, previewUrl: body.resume.previewUrl ?? body.previewUrl, analysisStatus: "ready" as const };
      setResumeName(nextResume.name);
      setResumeText(nextResume.text);
      setSelectedResumeId(nextResume.id);
      setResumeProfiles([nextResume]);
      setAnalysis(body.analysis);
      autoAnalysisAttemptedRef.current = true;
      setView("analysis");
      setMessage("Resume saved as current and analysis is ready.");
    } catch (error) {
      setResumeProfiles((current) => current.map((resume) => ({ ...resume, analysisStatus: "missing" })));
      setMessage(error instanceof Error ? error.message : "Resume parsing failed.");
    } finally {
      setIsUploadingResume(false);
    }
  }

  async function completeOnboarding(input: OnboardingProfileInput) {
    setMessage("Saving onboarding profile...");
    try {
      const profile = await saveOnboardingProfile(input);
      setOnboardingProfile(profile);
      setOnboardingRequired(false);
      setMessage("Onboarding complete. CareerCtrl is ready to prepare applications.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save onboarding profile.");
    }
  }

  async function logout() {
    setIsLoggingOut(true);
    setMessage("Signing out and clearing the workspace session...");
    try {
      await signOut();
      router.replace("/login");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not log out.");
      setIsLoggingOut(false);
    }
  }

  if (!isLoading && !workspaceError && onboardingRequired) {
    return (
      <main className="min-h-screen bg-background p-4 text-foreground sm:p-6 lg:p-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-5">
          <WorkspaceHeader message={message} mode={mode} userEmail={userEmail} compact title="Application profile setup" />
          <OnboardingWizard initialProfile={onboardingProfile} isPending={isPending} onSubmit={completeOnboarding} />
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="grid min-h-screen lg:grid-cols-[272px_1fr]">
        <motion.div initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}>
        <DesktopSidebar
          activeView={view}
          opportunities={opportunityCount}
          applications={applications.length}
          captureText={captureText}
          captureUrl={captureUrl}
          drafts={drafts.length}
          isDisabled={isPending || isLoading}
          onCaptureTextChange={setCaptureText}
          onCaptureUrlChange={setCaptureUrl}
          onSubmitCapture={submitCapture}
          onViewChange={setView}
        />
        </motion.div>
        <section className="min-w-0 p-4 sm:p-6 lg:p-8">
          <motion.div className="mx-auto flex max-w-7xl flex-col gap-5" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <WorkspaceHeader
              applications={applications.length}
              drafts={drafts.length}
              message={message}
              mode={mode}
              onViewChange={setView}
              userEmail={userEmail}
            />
            {!isLoading && !workspaceError && (
              <TodaysQuestCard
                applications={applications}
                captureDrafts={drafts}
                onNavigate={(nextView) => setView(nextView as View)}
              />
            )}
            <MobileCapture
              captureText={captureText}
              captureUrl={captureUrl}
              disabled={isPending || isLoading}
              onCaptureTextChange={setCaptureText}
              onCaptureUrlChange={setCaptureUrl}
              onSubmit={submitCapture}
            />

            {isLoading ? (
              <LoadingWorkspace />
            ) : workspaceError ? (
              <RawWorkspaceError error={workspaceError} />
            ) : (
              <AnimatePresence mode="wait">
                <motion.div key={view} variants={viewVariants} initial="initial" animate="animate" exit="exit">
                  {view === "opportunities" && (
                    <OpportunitiesView
                      onCountChange={setOpportunityCount}
                      onRefreshTracker={reloadWorkspaceForSync}
                      onMessage={setMessage}
                      onSwitchToTracker={() => setView("tracker")}
                    />
                  )}
                  {view === "tracker" && (
                    <TrackerView
                      applications={applications}
                      jobs={jobs}
                      mode={tableMode}
                      onModeChange={setTableMode}
                      onOpenDetails={(jobId) => setDetailTarget({ type: "job", jobId })}
                      onPrep={(jobId) => {
                        setSelectedJobId(jobId);
                        setView("apply");
                      }}
                      onStatusChange={updateStatus}
                    />
                  )}
                  {view === "apply" && (
                    <ApplyView
                      analysis={analysis}
                      applications={applications}
                      drafts={drafts}
                      ingestionRuns={ingestionRuns}
                      ingestionTasks={ingestionTasks}
                      jobs={jobs}
                      jobSources={jobSources}
                      onChooseApplication={(jobId) => setSelectedJobId(jobId)}
                      onConfirm={confirmDraft}
                      onOpenDetails={(draftId) => setDetailTarget({ type: "draft", draftId })}
                      onOpenJobDetails={(jobId) => setDetailTarget({ type: "job", jobId })}
                      onRefreshWorkspace={reloadWorkspaceForSync}
                      onReject={rejectDraft}
                      onSaveApplication={saveApplicationEdits}
                      selectedJobId={selectedJobId}
                    />
                  )}
                  {view === "resumes" && <ResumeView analysisStatus={resumeProfiles[0]?.analysisStatus} isSaving={isUploadingResume || isPending} mimeType={resumeProfiles[0]?.mimeType} onFile={parseResumeFile} previewUrl={resumeProfiles[0]?.previewUrl} resumeName={resumeName} resumeText={resumeText} />}
                  {view === "analysis" && <AnalysisView analysis={analysis} />}
                  {view === "settings" && <SettingsView isLoggingOut={isLoggingOut} mode={mode} onboardingProfile={onboardingProfile} onLogout={logout} userEmail={userEmail} />}
                </motion.div>
              </AnimatePresence>
            )}
          </motion.div>
        </section>
      </div>
      <JobDetailSheet
        open={Boolean(detailSheetTarget)}
        target={detailSheetTarget}
        onOpenChange={(open) => {
          if (!open) setDetailTarget(null);
        }}
      />
    </main>
  );
}

function WorkspaceHeader({ applications = 0, compact = false, drafts = 0, message, mode, onViewChange, title = "Onboard, analyze, and prepare applications", userEmail }: { applications?: number; compact?: boolean; drafts?: number; message: string; mode: WorkspaceMode; onViewChange?: (view: View) => void; title?: string; userEmail?: string }) {
  return (
    <Card className="overflow-hidden border-border/80 shadow-sm">
      <CardHeader className="gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
            <BriefcaseBusiness />
          </div>
          <div className="min-w-0">
            <CardDescription>CareerCtrl V3 workspace</CardDescription>
            <CardTitle className={cn("mt-1 tracking-normal", compact ? "text-2xl" : "text-3xl")}>{title}</CardTitle>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{message}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!compact && <MobileNav onViewChange={onViewChange} />}
          <Badge variant="secondary">{applications} applications</Badge>
          <Badge variant="outline">{drafts} drafts</Badge>
          <Badge>{modeLabel(mode)}</Badge>
          {userEmail && <Badge variant="outline" className="max-w-[220px] truncate">{userEmail}</Badge>}
        </div>
      </CardHeader>
    </Card>
  );
}

function DesktopSidebar(props: { activeView: View; opportunities: number; applications: number; captureText: string; captureUrl: string; drafts: number; isDisabled: boolean; onCaptureTextChange: (value: string) => void; onCaptureUrlChange: (value: string) => void; onSubmitCapture: () => void; onViewChange: (view: View) => void }) {
  return (
    <aside className="hidden border-r bg-sidebar p-4 lg:flex lg:flex-col lg:gap-5">
      <div className="flex items-center gap-3 px-2">
        <div className="grid size-10 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
          <BriefcaseBusiness />
        </div>
        <div>
          <p className="font-semibold">CareerCtrl</p>
          <p className="text-xs text-muted-foreground">Application engine</p>
        </div>
      </div>
      <nav className="flex flex-col gap-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Button key={item.id} className="justify-start" variant={props.activeView === item.id ? "secondary" : "ghost"} onClick={() => props.onViewChange(item.id)}>
              <Icon data-icon="inline-start" />
              {item.label}
            </Button>
          );
        })}
      </nav>
      <CapturePanel {...props} disabled={props.isDisabled} onSubmit={props.onSubmitCapture} />
      <Card>
        <CardHeader>
          <CardDescription>Pipeline</CardDescription>
          <CardTitle className="text-xl">{props.opportunities + props.applications + props.drafts} active items</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm text-muted-foreground">
          <div className="flex items-center justify-between"><span>Opportunities</span><span>{props.opportunities}</span></div>
          <div className="flex items-center justify-between"><span>Applications</span><span>{props.applications}</span></div>
          <div className="flex items-center justify-between"><span>Review drafts</span><span>{props.drafts}</span></div>
        </CardContent>
      </Card>
    </aside>
  );
}

function MobileNav({ onViewChange }: { onViewChange?: (view: View) => void }) {
  if (!onViewChange) return null;
  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button className="lg:hidden" size="icon" variant="outline" aria-label="Open navigation">
            <Menu />
          </Button>
        }
      />
      <SheetContent side="left">
        <SheetTitle>CareerCtrl navigation</SheetTitle>
        <div className="mt-6 flex flex-col gap-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Button key={item.id} className="justify-start" variant="ghost" onClick={() => onViewChange(item.id)}>
                <Icon data-icon="inline-start" />
                {item.label}
              </Button>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function MobileCapture(props: { captureText: string; captureUrl: string; disabled: boolean; onCaptureTextChange: (value: string) => void; onCaptureUrlChange: (value: string) => void; onSubmit: () => void }) {
  return <div className="lg:hidden"><CapturePanel {...props} /></div>;
}

function CapturePanel({ captureText, captureUrl, disabled, onCaptureTextChange, onCaptureUrlChange, onSubmit }: { captureText: string; captureUrl: string; disabled: boolean; onCaptureTextChange: (value: string) => void; onCaptureUrlChange: (value: string) => void; onSubmit: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>Job ingester</CardDescription>
        <CardTitle className="text-lg">Capture a role</CardTitle>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="capture-url">Job URL</FieldLabel>
            <Input id="capture-url" placeholder="https://jobs.lever.co/company/role" value={captureUrl} onChange={(event) => onCaptureUrlChange(event.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="capture-text">Fallback job text</FieldLabel>
            <Textarea id="capture-text" className="min-h-28 resize-none" placeholder="Optional, but useful for blocked ATS pages" value={captureText} onChange={(event) => onCaptureTextChange(event.target.value)} />
            <FieldDescription>CareerCtrl fetches the page first and uses this text when the page is blocked.</FieldDescription>
          </Field>
        </FieldGroup>
      </CardContent>
      <CardFooter>
        <Button className="w-full" disabled={disabled || !captureUrl.trim()} onClick={onSubmit}>
          Capture <ArrowRight data-icon="inline-end" />
        </Button>
      </CardFooter>
    </Card>
  );
}

function LoadingWorkspace() {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {[0, 1, 2].map((item) => <Skeleton className="h-48 rounded-lg" key={item} />)}
    </div>
  );
}

function RawWorkspaceError({ error }: { error: string }) {
  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardDescription>Raw workspace load error</CardDescription>
        <CardTitle className="text-destructive">CareerCtrl did not enter fallback mode.</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Supabase workspace failed to load</AlertTitle>
          <AlertDescription>
            The app surfaces the original error. Authentication failures are redirected to `/login`.
          </AlertDescription>
        </Alert>
        <pre className="max-h-[420px] overflow-auto rounded-md bg-muted p-4 text-xs leading-5 text-foreground">
          {error}
        </pre>
      </CardContent>
    </Card>
  );
}

function OpportunitiesView({
  onCountChange,
  onMessage,
  onRefreshTracker,
  onSwitchToTracker,
}: {
  onCountChange: (count: number) => void;
  onMessage: (message: string) => void;
  onRefreshTracker: () => Promise<void>;
  onSwitchToTracker: () => void;
}) {
  const [opportunities, setOpportunities] = useState<GlobalJobsPageItem[]>([]);
  const [diagnostics, setDiagnostics] = useState<GlobalJobsDiagnosticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<GlobalJobsPageStatus>("open");
  const [sort, setSort] = useState<GlobalJobsPageSort>("latest");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const deferredQuery = useDeferredValue(query);

  const selected = opportunities.find((item) => item.id === selectedId) ?? opportunities[0];

  const fetchPage = useCallback(
    async (nextPage: number) => {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(OPPORTUNITY_PAGE_SIZE),
        status: statusFilter,
        sort,
      });
      const trimmedQuery = deferredQuery.trim();
      if (trimmedQuery) params.set("q", trimmedQuery);

      const response = await fetch(`/api/jobs?${params.toString()}`);
      const body = (await response.json()) as GlobalJobsListResponse & { error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? "Could not load shared jobs.");
      }

      return body;
    },
    [deferredQuery, sort, statusFilter],
  );

  const loadDiagnostics = useCallback(async () => {
    const response = await fetch("/api/ingestion/health");
    const body = (await response.json()) as GlobalJobsDiagnosticsResponse & { error?: string };
    if (!response.ok) {
      throw new Error(body.error ?? "Could not load shared jobs diagnostics.");
    }
    setDiagnostics(body);
  }, []);

  const loadPage = useCallback(
    async (nextPage: number) => {
      setIsLoading(true);

      try {
        const [body] = await Promise.all([fetchPage(nextPage), loadDiagnostics()]);
        setPage(body.page);
        setTotal(body.total);
        setTotalPages(body.totalPages);
        setOpportunities(body.jobs);
        onCountChange(body.total);
      } finally {
        setIsLoading(false);
      }
    },
    [fetchPage, loadDiagnostics, onCountChange],
  );

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      void loadPage(1).catch((error: Error) => {
        if (!active) return;
        onMessage(error.message);
        setIsLoading(false);
      });
    });

    return () => {
      active = false;
    };
  }, [loadPage, onMessage]);

  useEffect(() => {
    if (!opportunities.some((item) => item.id === selectedId)) {
      setSelectedId(opportunities[0]?.id ?? "");
    }
  }, [opportunities, selectedId]);

  async function saveOpportunity(jobId: string) {
    onMessage("Saving job to tracker...");
    try {
      const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/save`, {
        method: "POST",
      });
      const body = (await response.json()) as {
        saved?: boolean;
        job?: GlobalJobsPageItem;
        error?: string;
      };
      if (!response.ok || !body.job) {
        throw new Error(body.error ?? "Global job could not be saved.");
      }

      await onRefreshTracker();
      await loadPage(page);
      onMessage(body.saved ? "Job saved to tracker." : "Job was already linked to tracker.");
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "Job save failed.");
    }
  }

  async function dismissOpportunity(jobId: string) {
    onMessage("Dismissing job from shared corpus view...");
    try {
      const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/dismiss`, {
        method: "POST",
      });
      const body = (await response.json()) as { job?: GlobalJobsPageItem; error?: string };
      if (!response.ok || !body.job) {
        throw new Error(body.error ?? "Global job could not be dismissed.");
      }

      await loadPage(page);
      onMessage("Job dismissed.");
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "Job dismiss failed.");
    }
  }

  const pageWindow = buildPaginationWindow(page, totalPages);

  return (
    <section className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(360px,0.9fr)]">
      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        <div className="sticky top-0 z-10 border-b border-border/60 bg-card/95 p-4 backdrop-blur">
          <div>
            <p className="text-sm text-muted-foreground">Shared jobs corpus</p>
            <h2 className="text-xl font-semibold">Opportunities</h2>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Page {totalPages === 0 ? 0 : page} of {totalPages}. Showing {opportunities.length} of {total || 0} matching jobs.
          </p>
          <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_200px]">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search role, company, keyword"
            />
            <Select
              value={statusFilter}
              onValueChange={(value) => setStatusFilter(value as GlobalJobsPageStatus)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="saved">Saved</SelectItem>
                <SelectItem value="applied">Applied</SelectItem>
                <SelectItem value="dismissed">Dismissed</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(value) => setSort(value as GlobalJobsPageSort)}>
              <SelectTrigger>
                <SelectValue placeholder="Sort" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="latest">Newest</SelectItem>
                <SelectItem value="fit">Best fit</SelectItem>
                <SelectItem value="source_quality">Best sources</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="max-h-[72vh] overflow-auto">
          {isLoading && (
            <div className="space-y-3 p-4">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-20 w-full rounded-xl" />
              ))}
            </div>
          )}
          {!isLoading && opportunities.length === 0 && (
            <div className="p-4">
              <EmptyState
                icon={Globe2}
                title={diagnostics && !diagnostics.corpusInitialized ? "Corpus not initialized" : "No jobs match this filter"}
                text={
                  diagnostics && !diagnostics.corpusInitialized
                    ? "Provision sources, run the scheduler, and start the worker before expecting shared jobs."
                    : "Broaden the search or switch status filters."
                }
              />
            </div>
          )}
          <div className="divide-y divide-border/60">
            {opportunities.map((opportunity) => {
              const isSelected = selected?.id === opportunity.id;
              return (
                <button
                  key={opportunity.id}
                  className={cn(
                    "w-full px-4 py-3 text-left transition-colors hover:bg-muted/50",
                    isSelected && "bg-muted/70",
                  )}
                  onClick={() => setSelectedId(opportunity.id)}
                  type="button"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold">{opportunity.title}</p>
                        <Badge variant={opportunity.status === "saved" ? "secondary" : "outline"}>
                          {opportunity.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {opportunity.companyName} · {opportunity.locationText || "Location unknown"}
                      </p>
                      <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground">
                        {opportunity.descriptionText || "No description preview from source."}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Badge variant="outline">{opportunity.provider}</Badge>
                        <Badge variant="outline">{getSourceDomain(opportunity.sourceUrl)}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Fit {Math.round(opportunity.fit.score)}% · Source quality{" "}
                        {Math.round(opportunity.sourceQualityScore * 100)}%
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 p-4">
            <div className="text-sm text-muted-foreground">
              {total === 0
                ? "No results"
                : `Rows ${(page - 1) * OPPORTUNITY_PAGE_SIZE + 1}-${Math.min(page * OPPORTUNITY_PAGE_SIZE, total)} of ${total}`}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || isLoading}
                onClick={() => void loadPage(page - 1)}
              >
                Previous
              </Button>
              {pageWindow.map((pageNumber) => (
                <Button
                  key={pageNumber}
                  variant={pageNumber === page ? "secondary" : "outline"}
                  size="sm"
                  disabled={isLoading}
                  onClick={() => void loadPage(pageNumber)}
                >
                  {pageNumber}
                </Button>
              ))}
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages || totalPages === 0 || isLoading}
                onClick={() => void loadPage(page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      </div>
      <div className="sticky top-6 flex max-h-[72vh] flex-col gap-4">
        <SharedCorpusHealthCard diagnostics={diagnostics} />
        <Card className="overflow-auto">
          {!selected ? (
            <CardContent className="pt-6">
              <EmptyState
                icon={Globe2}
                title="No job selected"
                text="Pick a role from the list to inspect details and save it to tracker."
              />
            </CardContent>
          ) : (
            <>
              <CardHeader className="gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>{selected.provider}</Badge>
                  <Badge variant={selected.status === "saved" ? "secondary" : "outline"}>
                    {selected.status}
                  </Badge>
                  <Badge variant="outline">{getSourceDomain(selected.sourceUrl)}</Badge>
                  <Badge variant="outline">
                    Source quality {Math.round(selected.sourceQualityScore * 100)}%
                  </Badge>
                </div>
                <CardTitle className="text-2xl">{selected.title}</CardTitle>
                <CardDescription>
                  {selected.companyName} · {selected.locationText || "Location unknown"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {selected.tracker.jobId ? (
                    <Button variant="secondary" onClick={onSwitchToTracker}>
                      Open in tracker
                    </Button>
                  ) : (
                    <Button onClick={() => saveOpportunity(selected.id)}>
                      <Check data-icon="inline-start" />
                      Save to tracker
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    onClick={() => dismissOpportunity(selected.id)}
                    disabled={selected.status === "dismissed"}
                  >
                    <Trash2 data-icon="inline-start" />
                    Dismiss
                  </Button>
                  <a
                    className="inline-flex h-8 w-fit items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-sm font-medium text-primary transition-colors hover:bg-muted"
                    href={selected.sourceUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <LinkIcon data-icon="inline-start" />
                    Open source
                  </a>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <HighlightCard
                    label="Remote scope"
                    value={selected.remoteMode.replace(/_/g, " ")}
                  />
                  <HighlightCard
                    label="Compensation"
                    value={
                      typeof selected.compensation.min === "number" || typeof selected.compensation.max === "number"
                        ? `${typeof selected.compensation.currency === "string" ? selected.compensation.currency : ""} ${selected.compensation.min ?? "?"} - ${selected.compensation.max ?? "?"}`.trim()
                        : "Not listed"
                    }
                  />
                  <HighlightCard
                    label="Published"
                    value={
                      selected.publishedAt
                        ? new Date(selected.publishedAt).toLocaleDateString()
                        : "Unknown"
                    }
                  />
                  <HighlightCard
                    label="Top tags"
                    value={selected.tags.slice(0, 5).join(" • ") || "No tags"}
                  />
                </div>
                <div className="rounded-md bg-muted/40 p-3 text-sm text-muted-foreground">
                  <p className="font-medium text-foreground">Fit reasons</p>
                  <p className="mt-2 whitespace-pre-wrap">
                    {selected.fit.reasons.length > 0
                      ? selected.fit.reasons.join("\n• ").replace(/^/, "• ")
                      : "Discovery ranking is active. Add onboarding signals for stronger fit reasons."}
                  </p>
                </div>
                <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                  {selected.descriptionText || "No detailed description provided by the source."}
                </p>
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </section>
  );
}

function HighlightCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border/60 bg-muted/30 p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm text-foreground">{value}</p>
    </div>
  );
}

function SharedCorpusHealthCard({ diagnostics }: { diagnostics: GlobalJobsDiagnosticsResponse | null }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>Shared corpus health</CardDescription>
        <CardTitle className="text-lg">
          {diagnostics?.corpusInitialized ? "Worker-backed ingestion" : "Corpus needs initialization"}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <HighlightCard label="Canonical rows" value={String(diagnostics?.canonicalTotal ?? 0)} />
          <HighlightCard label="Active rows" value={String(diagnostics?.activeCanonicalTotal ?? 0)} />
          <HighlightCard label="Queued tasks" value={String(diagnostics?.queuedTaskCount ?? 0)} />
          <HighlightCard label="Running tasks" value={String(diagnostics?.runningTaskCount ?? 0)} />
          <HighlightCard
            label="Starter coverage"
            value={`${diagnostics?.managedStarterConnectorCount ?? 0}/${diagnostics?.starterSourceCount ?? 0}`}
          />
          <HighlightCard
            label="Source classes"
            value={String(Object.keys(diagnostics?.sourceTypeContributions ?? {}).length)}
          />
        </div>
        <p className="text-muted-foreground">
          Last successful crawl:{" "}
          {diagnostics?.lastSuccessfulCrawlAt
            ? new Date(diagnostics.lastSuccessfulCrawlAt).toLocaleString()
            : "none yet"}
        </p>
        {diagnostics && diagnostics.missingWorkerConfig.length > 0 && (
          <Alert>
            <AlertCircle />
            <AlertTitle>Missing worker config</AlertTitle>
            <AlertDescription>{diagnostics.missingWorkerConfig.join(", ")}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

function TrackerView({
  applications,
  jobs,
  mode,
  onModeChange,
  onOpenDetails,
  onPrep,
  onStatusChange,
}: {
  applications: Application[];
  jobs: Job[];
  mode: "board" | "table";
  onModeChange: (mode: "board" | "table") => void;
  onOpenDetails: (jobId: string) => void;
  onPrep: (jobId: string) => void;
  onStatusChange: (applicationId: string, nextStatus: ApplicationStatus) => void;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ApplicationStatus>("all");
  const [sort, setSort] = useState<TrackerSort>("milestone");

  if (applications.length === 0) return <EmptyState icon={KanbanSquare} title="No applications yet" text="Capture a job to start the pipeline." />;

  const search = query.trim().toLowerCase();
  const searchFiltered = applications.filter((application) => {
    const job = getJob(jobs, application.jobId);
    if (!search) return true;
    return `${job?.title ?? ""} ${job?.company ?? ""}`.toLowerCase().includes(search);
  });
  const counts = getApplicationStageCounts(searchFiltered);
  const filtered = searchFiltered.filter((application) =>
    statusFilter === "all" ? true : application.status === statusFilter,
  );
  const sorted = sortApplicationsForTracker(filtered, sort);

  return (
    <section className="flex flex-col gap-4">
      <div className="sticky top-0 z-10 rounded-2xl border border-border/70 bg-card/95 p-4 backdrop-blur">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="text-xl font-semibold">Application tracker</h2>
            <p className="text-sm text-muted-foreground">Table-first management for search, status edits, and milestones.</p>
          </div>
          <ToggleGroup value={[mode]} onValueChange={(value) => value[0] && onModeChange(value[0] as "board" | "table")}>
            <ToggleGroupItem value="table">Table</ToggleGroupItem>
            <ToggleGroupItem value="board">Board</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,1fr)_180px_180px]">
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search role or company" />
          <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as "all" | ApplicationStatus)}>
            <SelectTrigger>
              <SelectValue placeholder="Stage" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All stages</SelectItem>
              {APPLICATION_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {statusLabels[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(value) => setSort(value as TrackerSort)}>
            <SelectTrigger>
              <SelectValue placeholder="Sort" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="milestone">Next milestone</SelectItem>
              <SelectItem value="applied">Applied date</SelectItem>
              <SelectItem value="updated">Recent activity</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {APPLICATION_STATUSES.map((status) => (
            <Badge key={status} variant={statusFilter === status ? "secondary" : "outline"}>
              {statusLabels[status]} {counts[status]}
            </Badge>
          ))}
        </div>
      </div>
      {mode === "board" ? (
        <LayoutGroup>
        <motion.div className="grid gap-3 xl:grid-cols-5" variants={listVariants} initial="initial" animate="animate">
          {APPLICATION_STATUSES.map((status) => (
            <motion.div key={status} layout variants={itemVariants}>
            <Card className="min-h-72 overflow-hidden" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const applicationId = event.dataTransfer.getData("text/plain"); if (applicationId) onStatusChange(applicationId, status); }}>
              <CardHeader className="sticky top-0 z-10 border-b border-border/50 bg-card pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm">{statusLabels[status]}</CardTitle>
                  <Badge variant="outline">{sorted.filter((item) => item.status === status).length}</Badge>
                </div>
              </CardHeader>
              <CardContent className="flex max-h-[64vh] flex-col gap-3 overflow-auto pt-3">
                <AnimatePresence initial={false}>
                {sorted.filter((application) => application.status === status).map((application) => {
                  const job = getJob(jobs, application.jobId);
                  const autoApply = getTrackerAutoApplyChip(application);
                  return (
                    <motion.div key={application.id} layout variants={itemVariants} initial="initial" animate="animate" exit="exit" whileHover={{ y: -2 }}>
                    <Card className="cursor-grab border-border/80 shadow-none" draggable onDragStart={(event) => { event.dataTransfer.setData("text/plain", application.id); event.dataTransfer.effectAllowed = "move"; }}>
                      <CardHeader className="p-3">
                        <button className="cursor-pointer text-left" onClick={() => job && onOpenDetails(job.id)} type="button">
                          <p className="font-medium leading-snug">{job?.title}</p>
                          <p className="mt-1 text-sm text-muted-foreground">{job?.company}</p>
                        </button>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-2 p-3 pt-0">
                        <div className="flex flex-wrap gap-1.5 text-xs">
                          <Badge variant={autoApply.tone}>{autoApply.label}</Badge>
                          <Badge variant="outline">{getSourceDomain(job?.sourceUrl)}</Badge>
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" className="flex-1" onClick={() => job && onOpenDetails(job.id)}>
                            <Info data-icon="inline-start" />
                            Details
                          </Button>
                          <Button size="sm" variant="secondary" className="flex-1" onClick={() => job && onPrep(job.id)}>
                            Prep
                          </Button>
                        </div>
                        <StatusSelect application={application} onStatusChange={onStatusChange} />
                      </CardContent>
                    </Card>
                    </motion.div>
                  );
                })}
                </AnimatePresence>
              </CardContent>
            </Card>
            </motion.div>
          ))}
        </motion.div>
        </LayoutGroup>
      ) : (
        <motion.div variants={itemVariants} initial="initial" animate="animate">
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Role</TableHead><TableHead>Company</TableHead><TableHead>Status</TableHead><TableHead>Applied</TableHead><TableHead>Next milestone</TableHead><TableHead>Auto-apply</TableHead><TableHead>Source</TableHead><TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((application) => {
                const job = getJob(jobs, application.jobId);
                const autoApply = getTrackerAutoApplyChip(application);
                return (
                  <TableRow key={application.id}>
                    <TableCell><button className="cursor-pointer font-medium text-primary" onClick={() => job && onOpenDetails(job.id)} type="button">{job?.title}</button></TableCell>
                    <TableCell>{job?.company}</TableCell>
                    <TableCell><StatusSelect application={application} onStatusChange={onStatusChange} compact /></TableCell>
                    <TableCell>{application.appliedDate ?? "Not applied"}</TableCell>
                    <TableCell>{application.interviewDate ?? "No milestone"}</TableCell>
                    <TableCell><Badge variant={autoApply.tone}>{autoApply.label}</Badge></TableCell>
                    <TableCell>{getSourceDomain(job?.sourceUrl)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => job && onOpenDetails(job.id)}>Open details</Button>
                        <Button size="sm" variant="secondary" onClick={() => job && onPrep(job.id)}>Prep</Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
        </motion.div>
      )}
    </section>
  );
}

function StatusSelect({ application, compact = false, onStatusChange }: { application: Application; compact?: boolean; onStatusChange: (applicationId: string, nextStatus: ApplicationStatus) => void }) {
  return (
    <Select value={application.status} onValueChange={(value) => onStatusChange(application.id, value as ApplicationStatus)}>
      <SelectTrigger className={cn("w-full", compact ? "h-8 min-w-32" : "mt-3")}><SelectValue /></SelectTrigger>
      <SelectContent><SelectGroup>{APPLICATION_STATUSES.map((option) => <SelectItem key={option} value={option}>{statusLabels[option]}</SelectItem>)}</SelectGroup></SelectContent>
    </Select>
  );
}

function ApplyView({
  analysis,
  applications,
  drafts,
  ingestionRuns,
  ingestionTasks,
  jobs,
  jobSources,
  onChooseApplication,
  onConfirm,
  onOpenDetails,
  onOpenJobDetails,
  onRefreshWorkspace,
  onReject,
  onSaveApplication,
  selectedJobId,
}: {
  analysis: ResumeAnalysis | null;
  applications: Application[];
  drafts: CaptureDraft[];
  ingestionRuns: IngestionRun[];
  ingestionTasks: IngestionTask[];
  jobs: Job[];
  jobSources: JobSource[];
  onChooseApplication: (jobId: string) => void;
  onConfirm: (draft: CaptureDraft) => void;
  onOpenDetails: (draftId: string) => void;
  onOpenJobDetails: (jobId: string) => void;
  onRefreshWorkspace: () => Promise<void>;
  onReject: (draftId: string) => void;
  onSaveApplication: (input: {
    notes: string;
    appliedDate?: string;
    contact?: string;
    interviewDate?: string;
  }) => void;
  selectedJobId: string;
}) {
  const selectedJob = jobs.find((job) => job.id === selectedJobId);
  const selectedApplication = applications.find((item) => item.jobId === selectedJob?.id);
  const trackedItems = applications
    .map((application) => ({
      application,
      job: getJob(jobs, application.jobId),
    }))
    .filter((item): item is { application: Application; job: Job } => Boolean(item.job));

  return (
    <section className="flex flex-col gap-5">
      {selectedJob && selectedApplication ? (
        <ApplyPrepView
          key={`${selectedJob.id}-${selectedApplication.id}`}
          analysis={analysis}
          application={selectedApplication}
          job={selectedJob}
          onOpenDetails={() => onOpenJobDetails(selectedJob.id)}
          onRefreshWorkspace={onRefreshWorkspace}
          onSaveApplication={onSaveApplication}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardDescription>Apply flow</CardDescription>
            <CardTitle>Select an application to prepare</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {trackedItems.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No tracked applications yet"
                text="Save an opportunity or confirm a draft to enter the tailored-resume and auto-apply flow."
              />
            ) : (
              trackedItems.map(({ application, job }) => (
                <button
                  key={application.id}
                  className="w-full rounded-lg border border-border/70 p-4 text-left transition-colors hover:bg-muted/40"
                  onClick={() => onChooseApplication(job.id)}
                  type="button"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{job.title}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {job.company} · {job.location || "Location pending"}
                      </p>
                    </div>
                    <Badge variant="outline">{statusLabels[application.status]}</Badge>
                  </div>
                </button>
              ))
            )}
          </CardContent>
        </Card>
      )}
      <DraftReviewPanel
        drafts={drafts}
        ingestionRuns={ingestionRuns}
        ingestionTasks={ingestionTasks}
        jobSources={jobSources}
        onConfirm={onConfirm}
        onOpenDetails={onOpenDetails}
        onReject={onReject}
      />
    </section>
  );
}

function DraftReviewPanel({
  drafts,
  ingestionRuns,
  ingestionTasks,
  jobSources,
  onConfirm,
  onOpenDetails,
  onReject,
}: {
  drafts: CaptureDraft[];
  ingestionRuns: IngestionRun[];
  ingestionTasks: IngestionTask[];
  jobSources: JobSource[];
  onConfirm: (draft: CaptureDraft) => void;
  onOpenDetails: (draftId: string) => void;
  onReject: (draftId: string) => void;
}) {
  const [filter, setFilter] = useState<CaptureInboxGroup>("all");
  const visibleDrafts = drafts.filter((draft) => getCaptureInboxGroup(draft).includes(filter));

  return (
    <section className="grid gap-4 xl:grid-cols-[1fr_340px]">
      <div className="flex flex-col gap-4">
      <div><h2 className="text-xl font-semibold">Draft review</h2><p className="text-sm text-muted-foreground">Review low-confidence, duplicate, or blocked-page captures inside Apply.</p></div>
      <Tabs value={filter} onValueChange={(value) => setFilter(value as CaptureInboxGroup)}>
        <TabsList className="flex h-auto flex-wrap justify-start">
          {inboxFilters.map((item) => (
            <TabsTrigger key={item.id} value={item.id}>{item.label}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {drafts.length === 0 && <EmptyState icon={Inbox} title="No weird captures waiting" text="Suspiciously peaceful." />}
      {drafts.length > 0 && visibleDrafts.length === 0 && <EmptyState icon={Inbox} title="No parse goblins in this category" text="Try another filter or go catch more jobs." />}
      <motion.div className="flex flex-col gap-4" variants={listVariants} initial="initial" animate="animate">
      <AnimatePresence initial={false}>
      {visibleDrafts.map((draft) => {
        const confidence = averageConfidence(draft.confidence);
        const primaryReason = draft.extractionMetadata.reviewReasons[0] ?? "Review before this sneaks into your tracker.";
        return (
        <motion.div key={draft.id} layout variants={itemVariants} initial="initial" animate="animate" exit="exit">
        <Card>
          <CardHeader className="gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <ConfidenceBadge confidence={confidence} fetchStatus={draft.extractionMetadata.fetchStatus} reviewReasons={draft.extractionMetadata.reviewReasons} sourceType={draft.sourceType} warnings={draft.extractionMetadata.warnings} />
                <Badge variant="secondary">{draft.sourceType}</Badge>
                <Badge variant={draft.extractionMetadata.fetchStatus === "failed" ? "destructive" : "outline"}>{draft.extractionMetadata.fetchStatus ?? "unknown"}</Badge>
                <Badge variant="outline">{getSourceDomain(draft.sourceUrl)}</Badge>
              </div>
              <CardTitle className="mt-3">{draft.title || "Unknown role"}</CardTitle>
              <CardDescription>{draft.company || "Unknown company"} · {draft.location || "Location pending"}</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => onOpenDetails(draft.id)}><Info data-icon="inline-start" />Review</Button>
              <Button onClick={() => onConfirm(draft)}><Check data-icon="inline-start" />Add to tracker</Button>
              <Button variant="outline" onClick={() => onReject(draft.id)}><Trash2 data-icon="inline-start" />Dismiss</Button>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-2 sm:grid-cols-3">
              <Badge variant="outline">Warnings: {draft.extractionMetadata.warnings.length}</Badge>
              <Badge variant="outline">Evidence: {draft.extractionMetadata.evidence.length}</Badge>
              <Badge variant="outline">Confidence: {confidence ? `${Math.round(confidence * 100)}%` : "unknown"}</Badge>
            </div>
            <Alert><AlertCircle /><AlertTitle>{primaryReason}</AlertTitle><AlertDescription>{draft.extractionMetadata.reviewReasons.join(" ") || "Needs human eyes before tracker promotion."}</AlertDescription></Alert>
            <p className="line-clamp-3 rounded-md bg-muted/50 p-3 text-sm leading-6 text-muted-foreground">{draft.sourceExcerpt || draft.sourceUrl}</p>
          </CardContent>
        </Card>
        </motion.div>
      )})}
      </AnimatePresence>
      </motion.div>
      </div>
      <IngestionHealthPanel runs={ingestionRuns} sources={jobSources} tasks={ingestionTasks} />
    </section>
  );
}

function IngestionHealthPanel({
  runs,
  sources,
  tasks,
}: {
  runs: IngestionRun[];
  sources: JobSource[];
  tasks: IngestionTask[];
}) {
  const completed = tasks.filter((task) => task.status === "completed").length;
  const failed = tasks.filter((task) => task.status === "failed").length;

  return (
    <aside className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardDescription>Queued captures</CardDescription>
          <CardTitle className="text-lg">Ingestion health</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-md bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Runs</p><p className="font-semibold">{runs.length}</p></div>
            <div className="rounded-md bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Done</p><p className="font-semibold">{completed}</p></div>
            <div className="rounded-md bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Failed</p><p className="font-semibold">{failed}</p></div>
          </div>
          {runs.length === 0 ? (
            <p className="text-muted-foreground">No queued captures yet. The queue goblin is politely waiting.</p>
          ) : (
            runs.slice(0, 4).map((run) => (
              <div key={run.id} className="rounded-md border p-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={run.status === "failed" ? "destructive" : "secondary"}>{run.status}</Badge>
                  <span className="text-xs text-muted-foreground">{run.createdAt ? new Date(run.createdAt).toLocaleDateString() : "recent"}</span>
                </div>
                {run.error && <p className="mt-2 text-xs text-destructive">{run.error}</p>}
              </div>
            ))
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardDescription>Sources</CardDescription>
          <CardTitle className="text-lg">{sources.length} configured</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
          {sources.length === 0 ? <p>No sources configured yet.</p> : sources.slice(0, 5).map((source) => <div className="flex items-center justify-between" key={source.id}><span>{source.label}</span><Badge variant="outline">{source.type}</Badge></div>)}
        </CardContent>
      </Card>
    </aside>
  );
}

function ResumeView({ analysisStatus, isSaving, mimeType, onFile, previewUrl, resumeName, resumeText }: { analysisStatus?: "ready" | "analyzing" | "failed" | "missing"; isSaving: boolean; mimeType?: string; onFile: (file: File) => void; previewUrl?: string; resumeName: string; resumeText: string }) {
  const statusLabel = analysisStatus === "ready" ? "Analysis ready" : analysisStatus === "analyzing" ? "Analysis in progress" : resumeName ? "Analysis queued" : "No current resume";
  const diagnostics = getResumeTextDiagnostics(resumeText);
  return (
    <section className="grid gap-5 xl:grid-cols-[420px_1fr]">
      <Card>
        <CardHeader><CardDescription>Resume intake</CardDescription><CardTitle>Upload once. CareerCtrl handles the rest.</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="rounded-lg border border-dashed bg-muted/40 p-6">
            <Upload className="text-primary" />
            <p className="mt-3 text-sm leading-6 text-muted-foreground">Choose a PDF or text resume. It is parsed, saved, analyzed, and routed to analysis automatically.</p>
            <Input className="mt-4" disabled={isSaving} type="file" accept=".pdf,.txt" onChange={(event) => { const file = event.target.files?.[0]; if (file) onFile(file); event.currentTarget.value = ""; }} />
          </div>
          {isSaving && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="animate-spin" />Parsing, saving, and analyzing</p>}
          <Badge className="w-fit" variant="secondary">{statusLabel}</Badge>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardDescription>Current resume</CardDescription><CardTitle>{resumeName || "No resume uploaded"}</CardTitle></CardHeader>
        <CardContent>
          {previewUrl ? <iframe className="h-[640px] w-full rounded-md border bg-white" src={previewUrl} title={`Current resume preview: ${resumeName || "uploaded resume"}`} /> : <div className="rounded-lg border border-dashed bg-muted/40 p-5 text-sm text-muted-foreground">{resumeName ? mimeType === "text/plain" ? "Text resume is saved. Review extracted text diagnostics below." : "Preview URL will refresh on reload." : "Upload a PDF resume to see the current resume preview."}</div>}
          <Tabs defaultValue="diagnostics" className="mt-5">
            <TabsList><TabsTrigger value="diagnostics">Extracted text diagnostics</TabsTrigger></TabsList>
            <TabsContent value="diagnostics" className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <HighlightCard label="Words" value={String(diagnostics.wordCount)} />
                <HighlightCard label="Paragraphs" value={String(diagnostics.paragraphCount)} />
                <HighlightCard label="Lines" value={String(diagnostics.lineCount)} />
                <HighlightCard label="Sections" value={diagnostics.detectedSections.join(", ") || "None detected"} />
              </div>
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-4 text-xs leading-5 text-muted-foreground">{resumeText || "Upload a resume to view extracted text diagnostics."}</pre>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </section>
  );
}

function AnalysisView({ analysis }: { analysis: ResumeAnalysis | null }) {
  return <AnalysisPanel analysis={analysis} />;
}

function ApplyPrepView({
  analysis,
  application,
  job,
  onOpenDetails,
  onRefreshWorkspace,
  onSaveApplication,
}: {
  analysis: ResumeAnalysis | null;
  application?: Application;
  job: Job;
  onOpenDetails: () => void;
  onRefreshWorkspace: () => Promise<void>;
  onSaveApplication: (input: {
    notes: string;
    appliedDate?: string;
    contact?: string;
    interviewDate?: string;
  }) => void;
}) {
  const [notes, setNotes] = useState(application?.notes ?? "");
  const [appliedDate, setAppliedDate] = useState(application?.appliedDate ?? "");
  const [contact, setContact] = useState(application?.contact ?? "");
  const [interviewDate, setInterviewDate] = useState(application?.interviewDate?.slice(0, 16) ?? "");
  const [versions, setVersions] = useState<TailoredResumeVersion[]>([]);
  const [runs, setRuns] = useState<AutoApplyRun[]>([]);
  const [prepError, setPrepError] = useState<string | null>(null);
  const [isLoadingPrep, setIsLoadingPrep] = useState(false);
  const [isGeneratingVersion, setIsGeneratingVersion] = useState(false);
  const [isCreatingRun, setIsCreatingRun] = useState(false);
  const [isApprovingRun, setIsApprovingRun] = useState(false);

  const applicationId = application?.id;
  const selectedVersion = versions.find((version) => version.isSelected);
  const latestRun = runs[0];

  const readiness = [
    { label: "Job captured in tracker", done: Boolean(applicationId) },
    { label: "Resume analysis available", done: Boolean(analysis) },
    { label: "Tailored resume selected", done: Boolean(selectedVersion) },
    {
      label: "Auto-apply approval gate complete",
      done: latestRun?.status === "approved_to_submit" || latestRun?.status === "submitted",
    },
  ];
  const readyCount = readiness.filter((item) => item.done).length;

  const loadPrepData = useCallback(async () => {
    if (!applicationId) {
      setVersions([]);
      setRuns([]);
      return;
    }

    setIsLoadingPrep(true);
    setPrepError(null);
    try {
      const [versionsResponse, runsResponse] = await Promise.all([
        fetch(`/api/applications/${encodeURIComponent(applicationId)}/tailored-resumes`),
        fetch(`/api/applications/${encodeURIComponent(applicationId)}/auto-apply-runs`),
      ]);

      const versionsBody = (await versionsResponse.json()) as {
        versions?: TailoredResumeVersion[];
        error?: string;
      };
      const runsBody = (await runsResponse.json()) as {
        runs?: AutoApplyRun[];
        error?: string;
      };

      if (!versionsResponse.ok) {
        throw new Error(versionsBody.error ?? "Tailored resume versions could not be loaded.");
      }
      if (!runsResponse.ok) {
        throw new Error(runsBody.error ?? "Auto-apply runs could not be loaded.");
      }

      setVersions(versionsBody.versions ?? []);
      setRuns(runsBody.runs ?? []);
    } catch (error) {
      setPrepError(error instanceof Error ? error.message : "Apply prep state could not be loaded.");
    } finally {
      setIsLoadingPrep(false);
    }
  }, [applicationId]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void loadPrepData();
    }, 0);

    return () => {
      clearTimeout(timeout);
    };
  }, [loadPrepData]);

  async function generateTailoredVersion() {
    if (!applicationId) return;
    setIsGeneratingVersion(true);
    setPrepError(null);
    try {
      const response = await fetch(
        `/api/applications/${encodeURIComponent(applicationId)}/tailored-resumes`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ selectAfterCreate: true }),
        },
      );
      const body = (await response.json()) as { version?: TailoredResumeVersion; error?: string };
      if (!response.ok || !body.version) {
        throw new Error(body.error ?? "Tailored resume generation failed.");
      }
      await loadPrepData();
      await onRefreshWorkspace();
    } catch (error) {
      setPrepError(error instanceof Error ? error.message : "Tailored resume generation failed.");
    } finally {
      setIsGeneratingVersion(false);
    }
  }

  async function selectTailoredVersion(versionId: string) {
    if (!applicationId) return;
    setPrepError(null);
    try {
      const response = await fetch(
        `/api/applications/${encodeURIComponent(applicationId)}/tailored-resumes/${encodeURIComponent(versionId)}/select`,
        { method: "POST" },
      );
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? "Could not select tailored resume version.");
      }
      await loadPrepData();
      await onRefreshWorkspace();
    } catch (error) {
      setPrepError(error instanceof Error ? error.message : "Could not select tailored resume version.");
    }
  }

  async function createAutoApplyDraftRun() {
    if (!applicationId || !selectedVersion) return;
    setIsCreatingRun(true);
    setPrepError(null);
    try {
      const response = await fetch(
        `/api/applications/${encodeURIComponent(applicationId)}/auto-apply-runs`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tailoredResumeVersionId: selectedVersion.id }),
        },
      );
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? "Auto-apply run could not be prepared.");
      }
      await loadPrepData();
      await onRefreshWorkspace();
    } catch (error) {
      setPrepError(error instanceof Error ? error.message : "Auto-apply run could not be prepared.");
    } finally {
      setIsCreatingRun(false);
    }
  }

  async function approveAutoApplyDraftRun() {
    if (!applicationId || !latestRun || latestRun.status !== "awaiting_approval") return;
    setIsApprovingRun(true);
    setPrepError(null);
    try {
      const response = await fetch(
        `/api/applications/${encodeURIComponent(applicationId)}/auto-apply-runs/${encodeURIComponent(latestRun.id)}/approve`,
        { method: "POST" },
      );
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? "Approval could not be recorded.");
      }
      await loadPrepData();
      await onRefreshWorkspace();
    } catch (error) {
      setPrepError(error instanceof Error ? error.message : "Approval could not be recorded.");
    } finally {
      setIsApprovingRun(false);
    }
  }

  return (
    <section className="grid gap-5 xl:grid-cols-[1fr_400px]">
      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{job.sourceType ?? "job"}</Badge>
              <Badge variant="outline">{application ? statusLabels[application.status] : "Not in tracker"}</Badge>
            </div>
            <CardTitle className="text-2xl">{job.title}</CardTitle>
            <CardDescription>{job.company} · {job.location || "Location pending"}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={onOpenDetails}><Info data-icon="inline-start" />Open details</Button>
              <a className="inline-flex h-8 w-fit items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-sm font-medium text-primary transition-colors hover:bg-muted" href={job.sourceUrl} rel="noreferrer" target="_blank"><LinkIcon data-icon="inline-start" />Source</a>
            </div>
            <p className="line-clamp-4 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{job.description || "Job description unavailable in prep view. Open details for full content."}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Tailored resume versions</CardTitle>
              <CardDescription>Per-application resume variants. Select one before auto-apply.</CardDescription>
            </div>
            <Button
              onClick={generateTailoredVersion}
              disabled={!applicationId || isGeneratingVersion}
            >
              {isGeneratingVersion ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Sparkles data-icon="inline-start" />}
              Generate
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {isLoadingPrep && (
              <p className="text-sm text-muted-foreground">Loading apply-prep artifacts...</p>
            )}
            {!isLoadingPrep && versions.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No tailored versions yet. Generate one for this application.
              </p>
            )}
            {versions.map((version) => (
              <Card key={version.id} className={cn("shadow-none", version.isSelected && "border-primary/60")}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={version.isSelected ? "secondary" : "outline"}>
                        {version.isSelected ? "Selected" : "Not selected"}
                      </Badge>
                      <Badge variant="outline">{version.status}</Badge>
                    </div>
                    {!version.isSelected && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => selectTailoredVersion(version.id)}
                      >
                        Select
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="line-clamp-3 whitespace-pre-wrap text-xs leading-5 text-muted-foreground">
                    {version.generatedText}
                  </p>
                </CardContent>
              </Card>
            ))}
          </CardContent>
        </Card>

        <AnalysisPanel analysis={analysis} />
      </div>

      <aside className="flex flex-col gap-5">
        <Card>
          <CardHeader><CardTitle>Application readiness</CardTitle><CardDescription>{readyCount} of {readiness.length} checks complete</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Progress value={(readyCount / readiness.length) * 100} />
            {readiness.map((item) => <div className="flex items-center gap-2 text-sm" key={item.label}>{item.done ? <Check className="text-green-600" /> : <RotateCcw className="text-muted-foreground" />}{item.label}</div>)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Auto-apply approval gate</CardTitle>
            <CardDescription>Submission requires explicit final approval before executor handoff.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-md bg-muted/50 p-3 text-sm">
              <p className="font-medium">Selected tailored resume</p>
              <p className="text-muted-foreground">
                {selectedVersion ? `${selectedVersion.status} · ${selectedVersion.id.slice(0, 8)}` : "Select a tailored resume version first."}
              </p>
            </div>
            <div className="rounded-md bg-muted/50 p-3 text-sm">
              <p className="font-medium">Latest auto-apply run</p>
              <p className="text-muted-foreground">
                {latestRun ? latestRun.status : "No run created yet."}
              </p>
            </div>
            <Button
              className="w-full"
              variant="outline"
              disabled={!canPrepareAutoApply(selectedVersion) || isCreatingRun}
              onClick={createAutoApplyDraftRun}
            >
              {isCreatingRun ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <ClipboardList data-icon="inline-start" />}
              Prepare auto-apply run
            </Button>
            <Button
              className="w-full"
              disabled={latestRun?.status !== "awaiting_approval" || isApprovingRun}
              onClick={approveAutoApplyDraftRun}
            >
              {isApprovingRun ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Check data-icon="inline-start" />}
              Approve for submission
            </Button>
            {latestRun?.status === "approved_to_submit" && (
              <p className="text-xs text-muted-foreground">
                Approval recorded. External submit executor remains stubbed in this reliability slice.
              </p>
            )}
            {prepError && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Apply prep error</AlertTitle>
                <AlertDescription>{prepError}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Tracker details</CardTitle></CardHeader>
          <CardContent>
            <FieldGroup>
              <Field><FieldLabel htmlFor="applied-date">Applied date</FieldLabel><Input id="applied-date" type="date" value={appliedDate} onChange={(event) => setAppliedDate(event.target.value)} /></Field>
              <Field><FieldLabel htmlFor="contact">Contact</FieldLabel><Input id="contact" value={contact} onChange={(event) => setContact(event.target.value)} /></Field>
              <Field><FieldLabel htmlFor="interview-time">Interview time</FieldLabel><Input id="interview-time" type="datetime-local" value={interviewDate} onChange={(event) => setInterviewDate(event.target.value)} /></Field>
              <Field><FieldLabel htmlFor="next-note">Next note</FieldLabel><Textarea id="next-note" className="min-h-28" value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
            </FieldGroup>
          </CardContent>
          <CardFooter><Button className="w-full" disabled={!application} onClick={() => onSaveApplication({ notes, appliedDate, contact, interviewDate })}><Save data-icon="inline-start" />Save details</Button></CardFooter>
        </Card>
      </aside>
    </section>
  );
}

function AnalysisPanel({ analysis }: { analysis: ResumeAnalysis | null }) {
  if (!analysis) return <EmptyState icon={ClipboardList} title="No resume analysis yet" text="Upload a resume to generate recruiter readiness." />;
  return (
    <Card>
      <CardHeader className="gap-4 md:flex-row md:items-center md:justify-between">
        <div><CardDescription>Recruiter readiness</CardDescription><CardTitle className="text-5xl">{analysis.overallScore}</CardTitle></div>
        <div className="max-w-2xl rounded-lg bg-muted p-4 text-sm leading-6 text-muted-foreground">{analysis.summary}</div>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <ScorePanel title="Strengths" items={analysis.strengths} />
        <ScorePanel title="Weaknesses" items={analysis.weaknesses} />
        <ScorePanel title="Impact gaps" items={analysis.impactGaps} />
        <ScorePanel title="Rewrite actions" items={analysis.prioritizedRewriteActions} />
        <Card className="md:col-span-2">
          <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><AlertCircle />ATS parsed view</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-md bg-muted p-4 text-sm leading-6 text-muted-foreground">{analysis.atsView.plainTextPreview}</pre>
            {analysis.atsView.parseWarnings.map((warning) => <Alert key={warning}><AlertCircle /><AlertTitle>Parse warning</AlertTitle><AlertDescription>{warning}</AlertDescription></Alert>)}
          </CardContent>
        </Card>
      </CardContent>
    </Card>
  );
}

function ScorePanel({ title, items }: { title: string; items: string[] }) {
  return (
    <Card className="shadow-none">
      <CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-2">
        {items.length === 0 ? <p className="text-sm text-muted-foreground">No issues detected.</p> : items.map((item) => <div className="rounded-md bg-muted px-3 py-2 text-sm" key={item}>{item}</div>)}
      </CardContent>
    </Card>
  );
}

function SettingsView({ isLoggingOut, mode, onboardingProfile, onLogout, userEmail }: { isLoggingOut: boolean; mode: WorkspaceMode; onboardingProfile: OnboardingProfile; onLogout: () => void; userEmail?: string }) {
  const onboardingGaps = getOnboardingProfileGaps(onboardingProfile);
  return (
    <section className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <Card>
        <CardHeader><CardTitle>Settings</CardTitle><CardDescription>Account and persistence state.</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <SettingRow label="Account" value={userEmail ?? "Not signed in"} />
          <SettingRow label="Workspace mode" value={modeLabel(mode)} />
          <SettingRow label="Onboarding" value={onboardingProfile.completedAt ? "Completed" : "Not completed"} />
        </CardContent>
        <CardFooter className="flex flex-col items-start gap-3">
          <Button variant="outline" onClick={onLogout} disabled={isLoggingOut}>
            {isLoggingOut ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <LogOut data-icon="inline-start" />}
            {isLoggingOut ? "Signing out" : "Log out"}
          </Button>
          <p className="text-xs leading-5 text-muted-foreground">
            Ends the current Supabase browser session and returns you to the secure sign-in screen.
          </p>
        </CardFooter>
      </Card>
      <Card>
        <CardHeader><CardTitle>Application profile</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <SettingRow label="Target roles" value={onboardingProfile.targetRoles.join(", ") || "Unset"} />
          <SettingRow label="Seniority" value={onboardingProfile.seniority || "Unset"} />
          <SettingRow label="Work modes" value={onboardingProfile.workModes.join(", ") || "Unset"} />
          <SettingRow label="Locations" value={onboardingProfile.locations.join(", ") || "Unset"} />
          <SettingRow label="Human review" value={onboardingProfile.applicationPreferences.requiredHumanReview ? "Required" : "Optional"} />
          {onboardingGaps.length > 0 && (
            <div className="rounded-md bg-muted p-3">
              <p className="font-medium">Profile gaps</p>
              <div className="mt-2 flex flex-col gap-2">
                {onboardingGaps.map((gap) => (
                  <div key={gap} className="text-muted-foreground">
                    {gap}
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function OnboardingWizard({ initialProfile, isPending, onSubmit }: { initialProfile: OnboardingProfile; isPending: boolean; onSubmit: (profile: OnboardingProfileInput) => void }) {
  const [profile, setProfile] = useState<OnboardingProfile>(normalizeOnboardingProfile(initialProfile));
  function patch(next: OnboardingProfileInput) {
    setProfile((current) => normalizeOnboardingProfile({ ...current, ...next, defaultAnswers: { ...current.defaultAnswers, ...next.defaultAnswers }, applicationPreferences: { ...current.applicationPreferences, ...next.applicationPreferences } }));
  }
  const canSubmit = profile.targetRoles.length > 0 && Boolean(profile.seniority) && profile.workModes.length > 0 && profile.locations.length > 0 && Boolean(profile.workAuthorization);
  return (
    <div className="grid gap-5">
      <motion.div variants={itemVariants} initial="initial" animate="animate">
      <Card><CardHeader><CardTitle>Targets and constraints</CardTitle></CardHeader><CardContent className="flex flex-col gap-5">
        <ChoiceGroup label="Target roles" multiple onToggle={(value) => patch({ targetRoles: toggleValue(profile.targetRoles, value) })} options={onboardingOptions.targetRoles} values={profile.targetRoles} />
        <ChoiceGroup label="Seniority" onSelect={(value) => patch({ seniority: value })} options={onboardingOptions.seniority} values={[profile.seniority]} />
        <ChoiceGroup label="Industries" multiple onToggle={(value) => patch({ industries: toggleValue(profile.industries, value) })} options={onboardingOptions.industries} values={profile.industries} />
        <ChoiceGroup label="Company stage" multiple onToggle={(value) => patch({ companyStages: toggleValue(profile.companyStages, value) })} options={onboardingOptions.companyStages} values={profile.companyStages} />
        <ChoiceGroup label="Work mode" multiple onToggle={(value) => patch({ workModes: toggleValue(profile.workModes, value) })} options={onboardingOptions.workModes} values={profile.workModes} />
        <ChoiceGroup label="Locations" multiple onToggle={(value) => patch({ locations: toggleValue(profile.locations, value) })} options={onboardingOptions.locations} values={profile.locations} />
      </CardContent></Card>
      </motion.div>
      <motion.div variants={itemVariants} initial="initial" animate="animate">
      <Card><CardHeader><CardTitle>Eligibility and preferences</CardTitle></CardHeader><CardContent className="flex flex-col gap-5">
        <ChoiceGroup label="Relocation" onSelect={(value) => patch({ relocationPreference: value })} options={onboardingOptions.relocationPreference} values={[profile.relocationPreference]} />
        <ChoiceGroup label="Work authorization" onSelect={(value) => patch({ workAuthorization: value })} options={onboardingOptions.workAuthorization} values={[profile.workAuthorization]} />
        <ChoiceGroup label="Sponsorship" onSelect={(value) => patch({ sponsorshipRequirement: value })} options={onboardingOptions.sponsorshipRequirement} values={[profile.sponsorshipRequirement]} />
        <ChoiceGroup label="Notice period" onSelect={(value) => patch({ noticePeriod: value })} options={onboardingOptions.noticePeriod} values={[profile.noticePeriod]} />
        <ChoiceGroup label="Compensation" onSelect={(value) => patch({ compensationRange: value })} options={onboardingOptions.compensationRange} values={[profile.compensationRange]} />
        <ChoiceGroup label="Dealbreakers" multiple onToggle={(value) => patch({ dealbreakers: toggleValue(profile.dealbreakers, value) })} options={onboardingOptions.dealbreakers} values={profile.dealbreakers} />
      </CardContent></Card>
      </motion.div>
      <motion.div variants={itemVariants} initial="initial" animate="animate">
      <Card><CardHeader><CardTitle>Stories and reusable answers</CardTitle></CardHeader><CardContent className="grid gap-4 md:grid-cols-2">
        <ChoiceGroup className="md:col-span-2" label="Top skills" multiple onToggle={(value) => patch({ topSkills: toggleValue(profile.topSkills, value) })} options={onboardingOptions.topSkills} values={profile.topSkills} />
        <TextField label="Default why this role answer" value={profile.defaultAnswers.whyRole} onChange={(value) => patch({ defaultAnswers: { whyRole: value } })} />
        <TextField label="Default why this company answer" value={profile.defaultAnswers.whyCompany} onChange={(value) => patch({ defaultAnswers: { whyCompany: value } })} />
        <TextField label="Strengths answer" value={profile.defaultAnswers.strengths} onChange={(value) => patch({ defaultAnswers: { strengths: value } })} />
        <TextField label="Availability" value={profile.defaultAnswers.availability} onChange={(value) => patch({ defaultAnswers: { availability: value } })} />
      </CardContent></Card>
      </motion.div>
      <motion.div variants={itemVariants} initial="initial" animate="animate">
      <Card><CardHeader><CardTitle>Agent safety defaults</CardTitle></CardHeader><CardContent className="flex flex-col gap-4">
        <ChoiceGroup label="Jobs to avoid" multiple onToggle={(value) => patch({ applicationPreferences: { jobsToAvoid: toggleValue(profile.applicationPreferences.jobsToAvoid, value) } })} options={["staffing", "contract-only", "unpaid", "commission-only", "stealth without details"]} values={profile.applicationPreferences.jobsToAvoid} />
        <label className="flex cursor-pointer items-center gap-2 text-sm"><Checkbox checked={profile.applicationPreferences.requiredHumanReview} onCheckedChange={(checked) => patch({ applicationPreferences: { requiredHumanReview: checked === true } })} />Require human review before generated answers are used</label>
        <label className="flex cursor-pointer items-center gap-2 text-sm"><Checkbox checked={profile.applicationPreferences.neverSubmitWithoutReview} onCheckedChange={(checked) => patch({ applicationPreferences: { neverSubmitWithoutReview: checked === true } })} />Never submit an application without explicit review</label>
      </CardContent><CardFooter><Button disabled={isPending || !canSubmit} onClick={() => onSubmit({ ...profile, completedAt: new Date().toISOString() })}><Check data-icon="inline-start" />Complete onboarding</Button></CardFooter></Card>
      </motion.div>
    </div>
  );
}

function ChoiceGroup({ className, label, multiple = false, onSelect, onToggle, options, values }: { className?: string; label: string; multiple?: boolean; onSelect?: (value: string) => void; onToggle?: (value: string) => void; options: string[]; values: string[] }) {
  return (
    <Field className={className}>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const selected = values.includes(option);
          return <Button key={option} size="sm" variant={selected ? "default" : "outline"} onClick={() => (multiple ? onToggle?.(option) : onSelect?.(option))}>{option}</Button>;
        })}
      </div>
    </Field>
  );
}

function TextField({ label, onChange, value }: { label: string; onChange: (value: string) => void; value: string }) {
  return <Field><FieldLabel>{label}</FieldLabel><Input onChange={(event) => onChange(event.target.value)} value={value} /></Field>;
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return <div className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2 sm:flex-row sm:items-center sm:justify-between"><span className="font-medium">{label}</span><span className="text-muted-foreground">{value}</span></div>;
}

function EmptyState({ icon: Icon, text, title }: { icon: typeof Inbox; text: string; title: string }) {
  return (
    <Card>
      <CardContent className="grid min-h-72 place-items-center p-8 text-center">
        <div className="max-w-sm">
          <div className="mx-auto grid size-12 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon /></div>
          <h3 className="mt-4 font-semibold">{title}</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
        </div>
      </CardContent>
    </Card>
  );
}
