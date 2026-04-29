import { describe, expect, it } from "vitest";
import {
  attachResumeToApplication,
  listOpportunities,
  markApplicationSubmitted,
  requestResumeCompile,
  startApplyPrep,
  updateApplicationState,
  updateSourceMetrics,
  type CareerRepository,
} from "./services";

const now = "2026-04-29T07:20:00.000Z";

function createRepository(): CareerRepository {
  const userStates = new Map<string, { state: string; applicationId?: string | null }>();
  const applications = new Map<
    string,
    {
      id: string;
      globalJobId: string;
      checklist?: Record<string, unknown>;
      selectedResumeVersionId?: string | null;
      selectedResumeUserId?: string | null;
    }
  >();
  const compileArtifacts: Array<{
    id: string;
    resumeVersionId: string;
    status: "queued" | "running" | "succeeded" | "failed";
  }> = [];
  const metrics = new Map<string, Record<string, number | string | null>>();

  return {
    async listOpportunityRecords(input) {
      expect(input.limit).toBeLessThanOrEqual(100);
      const rows = [
        {
          id: "job-1",
          title: "Senior Product Engineer",
          company: "Acme",
          location: "Remote",
          workplace_type: "remote",
          compensation_text: "$160k-$190k",
          description: "Build TypeScript products.",
          description_preview: "Build TypeScript products.",
          tags: ["typescript"],
          fit_score: 92,
          posted_at: "2026-04-28T07:20:00.000Z",
          fetched_at: "2026-04-29T07:00:00.000Z",
          apply_url: "https://example.com/apply",
          source_quality: 0.91,
          provenance_complete: true,
          connector_instances: {
            id: "source-1",
            name: "Greenhouse Acme",
            source_type: "ats",
          },
          user_job_state: [{ state: "saved", application_id: "app-1" }],
        },
        {
          id: "job-2",
          title: "Frontend Engineer",
          company: "Beta",
          location: "New York",
          workplace_type: "hybrid",
          compensation_text: null,
          description: "React systems.",
          description_preview: "React systems.",
          tags: ["react"],
          fit_score: 73,
          posted_at: "2026-04-27T07:20:00.000Z",
          fetched_at: "2026-04-29T06:00:00.000Z",
          apply_url: null,
          source_quality: 0.74,
          provenance_complete: true,
          connector_instances: {
            id: "source-2",
            name: "Adzuna",
            source_type: "aggregator",
          },
          user_job_state: [],
        },
      ];

      return {
        rows,
        totalEstimate: rows.length,
        offset: 0,
        hasNext: false,
      };
    },
    async listSources() {
      return [
        { id: "source-1", name: "Greenhouse Acme", source_type: "ats" },
        { id: "source-2", name: "Adzuna", source_type: "aggregator" },
      ];
    },
    async getOpportunityRecord(id) {
      return {
        id,
        title: "Senior Product Engineer",
        company: "Acme",
        location: "Remote",
        workplace_type: "remote",
        compensation_text: "$160k-$190k",
        description: "Build TypeScript products.",
        description_preview: "Build TypeScript products.",
        requirements: ["TypeScript"],
        seniority: "senior",
        tags: ["typescript"],
        fit_score: 92,
        posted_at: "2026-04-28T07:20:00.000Z",
        fetched_at: "2026-04-29T07:00:00.000Z",
        apply_url: "https://example.com/apply",
        source_quality: 0.91,
        provenance_complete: true,
        connector_instances: {
          id: "source-1",
          name: "Greenhouse Acme",
          source_type: "ats",
        },
        user_job_state: [{ state: "saved", application_id: "app-1" }],
        job_provenance: [],
      };
    },
    async upsertUserJobState(input) {
      userStates.set(`${input.userId}:${input.globalJobId}`, {
        state: input.state,
        applicationId: input.applicationId,
      });
    },
    async ensureApplication(input) {
      const id = "app-1";
      applications.set(id, { id, globalJobId: input.globalJobId });
      return { id };
    },
    async updateApplication(input) {
      const current = applications.get(input.applicationId) ?? {
        id: input.applicationId,
        globalJobId: "job-1",
      };
      applications.set(input.applicationId, {
        ...current,
        checklist: {
          ...(current.checklist ?? {}),
          ...(input.checklist ?? {}),
        },
        selectedResumeVersionId: input.selectedResumeVersionId ?? current.selectedResumeVersionId,
      });
    },
    async getApplicationSubmissionReadiness(input) {
      const application = applications.get(input.applicationId);
      if (!application) return null;
      return {
        applicationId: application.id,
        checklist: application.checklist,
        selectedResumeVersionId: application.selectedResumeVersionId ?? null,
        selectedResumeUserId: application.selectedResumeUserId ?? input.userId,
        latestSuccessfulCompile:
          application.selectedResumeVersionId
            ? compileArtifacts.find(
                (artifact) =>
                  artifact.resumeVersionId === application.selectedResumeVersionId &&
                  artifact.status === "succeeded",
              ) ?? null
            : null,
      };
    },
    async getLatestSuccessfulCompile(resumeVersionId) {
      return (
        compileArtifacts.find(
          (artifact) =>
            artifact.resumeVersionId === resumeVersionId && artifact.status === "succeeded",
        ) ?? null
      );
    },
    async insertCompileArtifact(input) {
      const artifact = { id: "compile-1", resumeVersionId: input.resumeVersionId, status: "queued" as const };
      compileArtifacts.push(artifact);
      return artifact;
    },
    async updateSourceMetric(input) {
      metrics.set(input.sourceId, {
        fetchedCount: input.fetchedCount,
        acceptedCount: input.acceptedCount,
        duplicateCount: input.duplicateCount,
        staleCount: input.staleCount,
        failureCount: input.failureCount,
        quality: input.quality,
      });
    },
    __state: { userStates, applications, compileArtifacts, metrics },
  } as CareerRepository & {
    __state: {
      userStates: typeof userStates;
      applications: typeof applications;
      compileArtifacts: typeof compileArtifacts;
      metrics: typeof metrics;
    };
  };
}

describe("CareerCtrl backend services", () => {
  it("maps paginated opportunity records with user overlays and source options", async () => {
    const page = await listOpportunities(createRepository(), {
      userId: "user-1",
      search: "engineer",
      source: "all",
      freshness: "fresh",
      state: "open",
      sort: "recommended",
      limit: 500,
      cursor: null,
    });

    expect(page.items).toHaveLength(2);
    expect(page.items[0]).toMatchObject({
      id: "job-1",
      userState: "saved",
      source: { id: "source-1", name: "Greenhouse Acme", type: "ats" },
    });
    expect(page.sources).toEqual([
      { id: "source-1", name: "Greenhouse Acme", type: "ats" },
      { id: "source-2", name: "Adzuna", type: "aggregator" },
    ]);
  });

  it("creates apply-prep state and links the application id idempotently", async () => {
    const repository = createRepository() as CareerRepository & {
      __state: { userStates: Map<string, { state: string; applicationId?: string | null }> };
    };

    const result = await startApplyPrep(repository, {
      userId: "user-1",
      globalJobId: "job-1",
      now,
    });

    expect(result).toEqual({ ok: true, applicationId: "app-1" });
    expect(repository.__state.userStates.get("user-1:job-1")).toEqual({
      state: "apply_prep",
      applicationId: "app-1",
    });
  });

  it("queues LaTeX compile artifacts instead of compiling inside the request", async () => {
    const artifact = await requestResumeCompile(createRepository(), {
      userId: "user-1",
      resumeVersionId: "resume-1",
      now,
    });

    expect(artifact).toMatchObject({
      id: "compile-1",
      status: "queued",
    });
  });

  it("requires a successful compile before attaching a resume to an application", async () => {
    const repository = createRepository() as CareerRepository & {
      __state: {
        compileArtifacts: Array<{
          id: string;
          resumeVersionId: string;
          status: "queued" | "running" | "succeeded" | "failed";
        }>;
        applications: Map<string, { selectedResumeVersionId?: string | null }>;
      };
    };

    await expect(
      attachResumeToApplication(repository, {
        userId: "user-1",
        applicationId: "app-1",
        resumeVersionId: "resume-1",
      }),
    ).rejects.toThrow("A successful PDF compile is required");

    repository.__state.compileArtifacts.push({
      id: "compile-ok",
      resumeVersionId: "resume-1",
      status: "succeeded",
    });

    await attachResumeToApplication(repository, {
      userId: "user-1",
      applicationId: "app-1",
      resumeVersionId: "resume-1",
    });

    expect(repository.__state.applications.get("app-1")).toMatchObject({
      selectedResumeVersionId: "resume-1",
    });
  });

  it("blocks direct submitted transition when the manual checklist is incomplete", async () => {
    const repository = createRepository() as CareerRepository & {
      __state: {
        applications: Map<
          string,
          {
            id: string;
            globalJobId: string;
            selectedResumeVersionId?: string | null;
            checklist?: Record<string, unknown>;
          }
        >;
        compileArtifacts: Array<{
          id: string;
          resumeVersionId: string;
          status: "queued" | "running" | "succeeded" | "failed";
        }>;
      };
    };
    repository.__state.applications.set("app-1", {
      id: "app-1",
      globalJobId: "job-1",
      selectedResumeVersionId: "resume-1",
      checklist: {
        opportunityReviewed: true,
        externalApplicationOpened: false,
      },
    });
    repository.__state.compileArtifacts.push({
      id: "compile-ok",
      resumeVersionId: "resume-1",
      status: "succeeded",
    });

    await expect(
      markApplicationSubmitted(repository, {
        userId: "user-1",
        applicationId: "app-1",
        now,
      }),
    ).rejects.toMatchObject({
      code: "application_submission_not_ready",
      status: 409,
      details: { missing: ["external_application_opened"] },
    });
  });

  it("blocks the generic application update path from marking submitted", async () => {
    const repository = createRepository();

    await expect(
      updateApplicationState(repository, {
        userId: "user-1",
        applicationId: "app-1",
        outcome: "submitted",
        now,
      }),
    ).rejects.toMatchObject({
      code: "application_submission_requires_dedicated_endpoint",
      status: 409,
    });
  });

  it("blocks direct submitted transition without a selected resume", async () => {
    const repository = createRepository() as CareerRepository & {
      __state: {
        applications: Map<string, { id: string; globalJobId: string; checklist?: Record<string, unknown> }>;
      };
    };
    repository.__state.applications.set("app-1", {
      id: "app-1",
      globalJobId: "job-1",
      checklist: {
        opportunityReviewed: true,
        externalApplicationOpened: true,
      },
    });

    await expect(
      markApplicationSubmitted(repository, {
        userId: "user-1",
        applicationId: "app-1",
        now,
      }),
    ).rejects.toMatchObject({
      code: "application_submission_not_ready",
      status: 409,
      details: { missing: ["resume_selected", "compiled_pdf_ready"] },
    });
  });

  it("blocks direct submitted transition without a successful selected-resume compile", async () => {
    const repository = createRepository() as CareerRepository & {
      __state: {
        applications: Map<
          string,
          {
            id: string;
            globalJobId: string;
            selectedResumeVersionId?: string | null;
            checklist?: Record<string, unknown>;
          }
        >;
      };
    };
    repository.__state.applications.set("app-1", {
      id: "app-1",
      globalJobId: "job-1",
      selectedResumeVersionId: "resume-1",
      checklist: {
        opportunityReviewed: true,
        externalApplicationOpened: true,
      },
    });

    await expect(
      markApplicationSubmitted(repository, {
        userId: "user-1",
        applicationId: "app-1",
        now,
      }),
    ).rejects.toMatchObject({
      code: "application_submission_not_ready",
      status: 409,
      details: { missing: ["compiled_pdf_ready"] },
    });
  });

  it("blocks direct submitted transition when the selected resume belongs to another user", async () => {
    const repository = createRepository() as CareerRepository & {
      __state: {
        applications: Map<
          string,
          {
            id: string;
            globalJobId: string;
            selectedResumeVersionId?: string | null;
            selectedResumeUserId?: string | null;
            checklist?: Record<string, unknown>;
          }
        >;
        compileArtifacts: Array<{
          id: string;
          resumeVersionId: string;
          status: "queued" | "running" | "succeeded" | "failed";
        }>;
      };
    };
    repository.__state.applications.set("app-1", {
      id: "app-1",
      globalJobId: "job-1",
      selectedResumeVersionId: "resume-1",
      selectedResumeUserId: "other-user",
      checklist: {
        opportunityReviewed: true,
        externalApplicationOpened: true,
      },
    });
    repository.__state.compileArtifacts.push({
      id: "compile-ok",
      resumeVersionId: "resume-1",
      status: "succeeded",
    });

    await expect(
      markApplicationSubmitted(repository, {
        userId: "user-1",
        applicationId: "app-1",
        now,
      }),
    ).rejects.toMatchObject({
      code: "application_submission_not_ready",
      status: 409,
      details: { missing: ["resume_selected"] },
    });
  });

  it("marks an application submitted only after checklist, selected resume, and compile are ready", async () => {
    const repository = createRepository() as CareerRepository & {
      __state: {
        applications: Map<
          string,
          {
            id: string;
            globalJobId: string;
            selectedResumeVersionId?: string | null;
            checklist?: Record<string, unknown>;
          }
        >;
        compileArtifacts: Array<{
          id: string;
          resumeVersionId: string;
          status: "queued" | "running" | "succeeded" | "failed";
        }>;
      };
    };
    repository.__state.applications.set("app-1", {
      id: "app-1",
      globalJobId: "job-1",
      selectedResumeVersionId: "resume-1",
      checklist: {
        opportunityReviewed: true,
        externalApplicationOpened: true,
      },
    });
    repository.__state.compileArtifacts.push({
      id: "compile-ok",
      resumeVersionId: "resume-1",
      status: "succeeded",
    });

    await expect(
      markApplicationSubmitted(repository, {
        userId: "user-1",
        applicationId: "app-1",
        now,
      }),
    ).resolves.toEqual({ ok: true });
  });

  it("updates ingestion source metrics with quality derived from accepted and failed counts", async () => {
    const repository = createRepository() as CareerRepository & {
      __state: { metrics: Map<string, Record<string, number | string | null>> };
    };

    await updateSourceMetrics(repository, {
      sourceId: "source-1",
      fetchedCount: 10,
      acceptedCount: 7,
      duplicateCount: 2,
      staleCount: 1,
      failureCount: 1,
      lastSuccessAt: now,
    });

    expect(repository.__state.metrics.get("source-1")).toMatchObject({
      fetchedCount: 10,
      acceptedCount: 7,
      duplicateCount: 2,
      staleCount: 1,
      failureCount: 1,
      quality: 0.63,
    });
  });
});
