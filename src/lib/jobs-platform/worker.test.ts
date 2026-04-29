import { describe, expect, it, vi } from "vitest";
import {
  processCrawlTaskWithRepository,
  runClaimedCrawlTasksWithRepository,
  type WorkerRepository,
} from "./worker";

const NOW = "2026-04-28T10:00:00.000Z";

function createRepository(overrides?: Partial<WorkerRepository>): WorkerRepository {
  return {
    getTask: vi.fn().mockResolvedValue({
      id: "task-fetch",
      crawlRunId: "run-1",
      connectorInstanceId: "connector-1",
      crawlTargetId: "target-1",
      taskKind: "fetch",
      status: "queued",
      priority: 100,
      attemptCount: 0,
      availableAt: NOW,
      lockedAt: null,
      rawArtifactId: null,
      jobCandidateId: null,
      canonicalJobId: null,
      input: {
        connectorType: "ats_company",
        targetType: "greenhouse_board",
        targetKey: "greenhouse:acme",
      },
      output: {},
      error: null,
      createdAt: NOW,
      updatedAt: NOW,
    }),
    claimTasks: vi.fn().mockResolvedValue([]),
    markTaskRunning: vi.fn().mockResolvedValue(undefined),
    completeTask: vi.fn().mockResolvedValue(undefined),
    retryTask: vi.fn().mockResolvedValue(undefined),
    failTask: vi.fn().mockResolvedValue(undefined),
    createTask: vi.fn().mockResolvedValue({ id: "next-task" }),
    fetchArtifacts: vi.fn().mockResolvedValue([
      {
        artifactKind: "posting",
        sourceIdentifier: "gh:123",
        sourceUrl: "https://boards.greenhouse.io/acme/jobs/123",
        rawText: JSON.stringify({
          absolute_url: "https://boards.greenhouse.io/acme/jobs/123",
          title: "Senior Product Engineer",
          location: { name: "Remote - India" },
          content: "<p>Build React systems.</p>",
        }),
        metadata: { companyName: "Acme" },
      },
    ]),
    insertRawArtifact: vi.fn().mockResolvedValue({
      id: "artifact-1",
      connectorInstanceId: "connector-1",
      crawlRunId: "run-1",
      crawlTaskId: "task-fetch",
      artifactKind: "posting",
      sourceIdentifier: "gh:123",
      sourceUrl: "https://boards.greenhouse.io/acme/jobs/123",
      contentType: "application/json",
      storagePath: null,
      rawText: '{"title":"Senior Product Engineer"}',
      contentHash: "hash-1",
      fetchedAt: NOW,
      metadata: {},
      createdAt: NOW,
    }),
    getRawArtifact: vi.fn().mockResolvedValue({
      id: "artifact-1",
      connectorInstanceId: "connector-1",
      crawlRunId: "run-1",
      crawlTaskId: "task-parse",
      artifactKind: "posting",
      sourceIdentifier: "gh:123",
      sourceUrl: "https://boards.greenhouse.io/acme/jobs/123",
      contentType: "application/json",
      storagePath: null,
      rawText: JSON.stringify({
        absolute_url: "https://boards.greenhouse.io/acme/jobs/123",
        title: "Senior Product Engineer",
        location: { name: "Remote - India" },
        content: "<p>Build React systems.</p>",
      }),
      contentHash: "hash-1",
      fetchedAt: NOW,
      metadata: { companyName: "Acme" },
      createdAt: NOW,
    }),
    upsertJobCandidate: vi.fn().mockResolvedValue({
      id: "candidate-1",
      rawArtifactId: "artifact-1",
      connectorInstanceId: "connector-1",
      crawlTaskId: "task-parse",
      provider: "greenhouse",
      providerJobKey: "gh:123",
      sourceUrl: "https://boards.greenhouse.io/acme/jobs/123",
      canonicalUrl: "https://boards.greenhouse.io/acme/jobs/123",
      title: "Senior Product Engineer",
      companyName: "Acme",
      locationText: "Remote - India",
      descriptionText: "Build React systems.",
      remoteMode: "remote",
      employmentType: "unknown",
      compensation: {},
      fingerprint: "fingerprint-1",
      parseStatus: "parsed",
      parserVersion: "jobs-platform-v1",
      postedAt: null,
      metadata: {},
      createdAt: NOW,
      updatedAt: NOW,
    }),
    getJobCandidate: vi.fn().mockResolvedValue({
      id: "candidate-1",
      rawArtifactId: "artifact-1",
      connectorInstanceId: "connector-1",
      crawlTaskId: "task-canonicalize",
      provider: "greenhouse",
      providerJobKey: "gh:123",
      sourceUrl: "https://boards.greenhouse.io/acme/jobs/123",
      canonicalUrl: "https://boards.greenhouse.io/acme/jobs/123",
      title: "Senior Product Engineer",
      companyName: "Acme",
      locationText: "Remote - India",
      descriptionText: "Build React systems.",
      remoteMode: "remote",
      employmentType: "unknown",
      compensation: {},
      fingerprint: "fingerprint-1",
      parseStatus: "parsed",
      parserVersion: "jobs-platform-v1",
      postedAt: null,
      metadata: {},
      createdAt: NOW,
      updatedAt: NOW,
    }),
    upsertCanonicalJob: vi.fn().mockResolvedValue({ id: "canonical-1" }),
    upsertProvenanceLink: vi.fn().mockResolvedValue({ id: "provenance-1" }),
    refreshRunState: vi.fn().mockResolvedValue(undefined),
    deactivateStaleJobs: vi.fn().mockResolvedValue(0),
    ...(overrides ?? {}),
  };
}

describe("jobs-platform worker", () => {
  it("processes fetch tasks into raw artifacts and parse tasks", async () => {
    const repository = createRepository();

    const result = await processCrawlTaskWithRepository(repository, "task-fetch", { now: NOW });

    expect(result.status).toBe("completed");
    expect(repository.insertRawArtifact).toHaveBeenCalledTimes(1);
    expect(repository.createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        taskKind: "parse",
        rawArtifactId: "artifact-1",
      }),
    );
    expect(repository.completeTask).toHaveBeenCalledWith(
      "task-fetch",
      expect.objectContaining({
        artifactCount: 1,
      }),
    );
  });

  it("replays canonicalization idempotently for the same candidate", async () => {
    const repository = createRepository({
      getTask: vi
        .fn()
        .mockResolvedValueOnce({
          id: "task-canonicalize-1",
          crawlRunId: "run-1",
          connectorInstanceId: "connector-1",
          crawlTargetId: "target-1",
          taskKind: "canonicalize",
          status: "queued",
          priority: 100,
          attemptCount: 0,
          availableAt: NOW,
          lockedAt: null,
          rawArtifactId: "artifact-1",
          jobCandidateId: "candidate-1",
          canonicalJobId: null,
          input: {},
          output: {},
          error: null,
          createdAt: NOW,
          updatedAt: NOW,
        })
        .mockResolvedValueOnce({
          id: "task-canonicalize-2",
          crawlRunId: "run-1",
          connectorInstanceId: "connector-1",
          crawlTargetId: "target-1",
          taskKind: "canonicalize",
          status: "queued",
          priority: 100,
          attemptCount: 0,
          availableAt: NOW,
          lockedAt: null,
          rawArtifactId: "artifact-1",
          jobCandidateId: "candidate-1",
          canonicalJobId: null,
          input: {},
          output: {},
          error: null,
          createdAt: NOW,
          updatedAt: NOW,
        }),
    });

    await processCrawlTaskWithRepository(repository, "task-canonicalize-1", { now: NOW });
    await processCrawlTaskWithRepository(repository, "task-canonicalize-2", { now: NOW });

    expect(repository.upsertCanonicalJob).toHaveBeenCalledTimes(2);
    expect(repository.upsertProvenanceLink).toHaveBeenCalledTimes(2);
    expect(repository.upsertCanonicalJob).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        dedupe_key: expect.any(String),
      }),
    );
    expect(repository.upsertCanonicalJob).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        dedupe_key: expect.any(String),
      }),
    );
  });

  it("degrades locally when a single connector task fails", async () => {
    const repository = createRepository({
      fetchArtifacts: vi.fn().mockRejectedValue(new Error("connector timeout")),
    });

    const result = await processCrawlTaskWithRepository(repository, "task-fetch", { now: NOW });

    expect(result.status).toBe("retryable");
    expect(repository.retryTask).toHaveBeenCalledWith(
      "task-fetch",
      expect.stringContaining("connector timeout"),
      expect.objectContaining({
        stage: "fetch",
      }),
      expect.objectContaining({
        availableAt: expect.any(String),
      }),
    );
  });

  it("claims queued tasks and processes them without a specific task id", async () => {
    const repository = createRepository({
      claimTasks: vi.fn().mockResolvedValue([
        {
          id: "claimed-1",
          crawlRunId: "run-1",
          connectorInstanceId: "connector-1",
          crawlTargetId: "target-1",
          taskKind: "fetch",
          status: "running",
          priority: 100,
          attemptCount: 1,
          availableAt: NOW,
          lockedAt: NOW,
          rawArtifactId: null,
          jobCandidateId: null,
          canonicalJobId: null,
          input: {
            connectorType: "ats_company",
            targetType: "greenhouse_board",
            targetKey: "greenhouse:acme",
          },
          output: {},
          error: null,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ]),
    });

    const result = await runClaimedCrawlTasksWithRepository(repository, { now: NOW, limit: 2 });

    expect(result.claimed).toBe(1);
    expect(result.staleDeactivated).toBe(0);
    expect(result.results[0]?.status).toBe("completed");
    expect(repository.markTaskRunning).not.toHaveBeenCalled();
    expect(repository.deactivateStaleJobs).toHaveBeenCalledWith({ now: NOW });
  });
});
