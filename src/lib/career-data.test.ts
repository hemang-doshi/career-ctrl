import { describe, expect, it } from "vitest";
import {
  analyzeResumeStandalone,
  applications,
  buildCaptureResult,
  captureJobFromUrl,
  isOnboardingComplete,
  mapOnboardingProfileRow,
  mapApplicationRow,
  mapCaptureDraftRow,
  type ResumeProfile,
  normalizeSourceUrl,
  normalizeOnboardingProfile,
  moveApplication,
} from "./career-data";

describe("captureJobFromUrl", () => {
  it("extracts confident job metadata from ATS URLs", () => {
    const draft = captureJobFromUrl(
      "https://boards.greenhouse.io/openai/jobs/1234567?gh_jid=1234567",
    );

    expect(draft.company).toBe("Openai");
    expect(draft.sourceType).toBe("greenhouse");
    expect(draft.confidence.company).toBeGreaterThanOrEqual(0.8);
    expect(draft.reviewRequired).toBe(true);
  });

  it("keeps low-structure form URLs as reviewable drafts", () => {
    const draft = captureJobFromUrl(
      "https://docs.google.com/forms/d/e/example/viewform",
    );

    expect(draft.sourceType).toBe("form");
    expect(draft.title).toBe("Imported application form");
    expect(draft.confidence.company).toBeLessThan(0.5);
    expect(draft.reviewRequired).toBe(true);
  });
});

describe("buildCaptureResult", () => {
  it("auto-creates high-confidence captures from URL and pasted job text", () => {
    const result = buildCaptureResult({
      sourceUrl: "https://jobs.lever.co/acme/senior-product-engineer",
      jobDescription:
        "Acme is hiring a Senior Product Engineer in Remote. You will build React, TypeScript, Next.js, Supabase, and analytics workflows.",
      existingJobs: [],
    });

    expect(result.outcome).toBe("auto_created");
    expect(result.draft.reviewRequired).toBe(false);
    expect(result.draft.title).toBe("Senior Product Engineer");
    expect(result.draft.company).toBe("Acme");
    expect(result.draft.confidence.description).toBeGreaterThanOrEqual(0.8);
  });

  it("routes weak captures to review", () => {
    const result = buildCaptureResult({
      sourceUrl: "https://docs.google.com/forms/d/e/example/viewform",
      jobDescription: "",
      existingJobs: [],
    });

    expect(result.outcome).toBe("needs_review");
    expect(result.draft.reviewRequired).toBe(true);
  });

  it("detects duplicate captures by normalized URL", () => {
    const result = buildCaptureResult({
      sourceUrl: "https://jobs.lever.co/acme/senior-product-engineer?utm_source=x",
      jobDescription:
        "Acme is hiring a Senior Product Engineer. React TypeScript Next.js Supabase.",
      existingJobs: [
        {
          id: "job-existing",
          title: "Senior Product Engineer",
          company: "Acme",
          location: "Remote",
          sourceUrl: "https://jobs.lever.co/acme/senior-product-engineer",
          description: "Existing role",
          confidence: {},
        },
      ],
    });

    expect(result.outcome).toBe("duplicate");
    expect(result.duplicateJobId).toBe("job-existing");
  });
});

describe("normalizeSourceUrl", () => {
  it("removes tracking parameters and trailing slash noise", () => {
    expect(
      normalizeSourceUrl(
        "https://jobs.lever.co/acme/senior-product-engineer/?utm_source=linkedin&gh_jid=123",
      ),
    ).toBe("https://jobs.lever.co/acme/senior-product-engineer");
  });
});

describe("moveApplication", () => {
  it("returns a new list with only the selected application status changed", () => {
    const moved = moveApplication(applications, "app-1", "interview");

    expect(moved).not.toBe(applications);
    expect(moved.find((application) => application.id === "app-1")?.status).toBe(
      "interview",
    );
    expect(moved.find((application) => application.id === "app-2")?.status).toBe(
      applications.find((application) => application.id === "app-2")?.status,
    );
  });
});

describe("analyzeResumeStandalone", () => {
  it("scores recruiter readiness without requiring a job description", () => {
    const analysis = analyzeResumeStandalone({
      resumeText:
        "Product Engineer\nExperience\nBuilt React TypeScript dashboards for support teams. Improved workflow speed by 32% across 40 users.\nSkills\nReact, TypeScript, Supabase, Postgres",
    });

    expect(analysis.overallScore).toBeGreaterThan(50);
    expect(analysis.sectionScores.impact).toBeGreaterThan(50);
    expect(analysis.strengths.length).toBeGreaterThan(0);
    expect(analysis.prioritizedRewriteActions.length).toBeGreaterThan(0);
    expect(analysis.atsView.detectedSections).toContain("experience");
  });
});

describe("onboarding profile helpers", () => {
  it("normalizes onboarding answers for application automation", () => {
    const profile = normalizeOnboardingProfile({
      targetRoles: [" Product Engineer ", "", "AI Engineer"],
      workModes: ["remote", "hybrid"],
      defaultAnswers: {
        portfolioUrl: " https://portfolio.example ",
      },
      applicationPreferences: {
        requiredHumanReview: false,
      },
    });

    expect(profile.targetRoles).toEqual(["Product Engineer", "AI Engineer"]);
    expect(profile.workModes).toEqual(["remote", "hybrid"]);
    expect(profile.defaultAnswers.portfolioUrl).toBe("https://portfolio.example");
    expect(profile.applicationPreferences.requiredHumanReview).toBe(false);
    expect(profile.applicationPreferences.neverSubmitWithoutReview).toBe(true);
  });

  it("uses completedAt as the canonical onboarding completion flag", () => {
    const complete = normalizeOnboardingProfile({
      targetRoles: ["Product Engineer"],
      seniority: "Senior",
      workModes: ["remote"],
      locations: ["Remote"],
      workAuthorization: "Authorized",
      completedAt: "2026-04-25T00:00:00.000Z",
    });

    expect(isOnboardingComplete(complete)).toBe(true);
    expect(isOnboardingComplete({ ...complete, completedAt: undefined })).toBe(false);
    expect(isOnboardingComplete({ ...complete, targetRoles: [] })).toBe(true);
  });

  it("maps onboarding rows into normalized profile records", () => {
    const profile = mapOnboardingProfileRow({
      id: "profile-1",
      user_id: "user-1",
      target_roles: ["Frontend Engineer"],
      seniority: "Senior",
      industries: ["SaaS"],
      company_stages: ["Series A"],
      work_modes: ["remote"],
      locations: ["India"],
      relocation_preference: "No",
      work_authorization: "Authorized",
      sponsorship_requirement: "No sponsorship",
      notice_period: "30 days",
      compensation_range: "40-60 LPA",
      dealbreakers: ["Unpaid assignment"],
      schedule_constraints: ["No night shift"],
      top_skills: ["React"],
      strongest_stories: ["Built an onboarding flow"],
      leadership_examples: ["Led frontend migration"],
      impact_examples: ["Cut review time by 35%"],
      default_answers: { whyRole: "I like product engineering." },
      application_preferences: { jobsToAvoid: ["staffing"], requiredHumanReview: true },
      completed_at: "2026-04-25T00:00:00.000Z",
      created_at: "2026-04-25T00:00:00.000Z",
      updated_at: "2026-04-25T00:00:00.000Z",
    });

    expect(profile.id).toBe("profile-1");
    expect(profile.targetRoles).toEqual(["Frontend Engineer"]);
    expect(profile.defaultAnswers.whyRole).toBe("I like product engineering.");
    expect(profile.applicationPreferences.neverSubmitWithoutReview).toBe(true);
    expect(isOnboardingComplete(profile)).toBe(true);
  });
});

describe("Supabase row mappers", () => {
  it("maps application rows with nested job rows into UI records", () => {
    const mapped = mapApplicationRow({
      id: "app-1",
      job_id: "job-1",
      status: "applied",
      applied_date: "2026-04-25",
      notes: "Follow up Monday",
      contact: "Recruiter",
      interview_date: null,
      jobs: {
        id: "job-1",
        title: "Frontend Engineer",
        company: "Acme",
        location: "Remote",
        source_url: "https://jobs.lever.co/acme/frontend-engineer",
        description: "React TypeScript",
        confidence: { title: 0.9 },
      },
    });

    expect(mapped.application.status).toBe("applied");
    expect(mapped.job.company).toBe("Acme");
    expect(mapped.application.contact).toBe("Recruiter");
  });

  it("maps capture draft rows from extracted_fields JSON", () => {
    const draft = mapCaptureDraftRow({
      id: "draft-1",
      source_url: "https://example.com/job",
      extracted_fields: {
        sourceType: "generic",
        title: "AI Engineer",
        company: "Example",
        location: "Remote",
        description: "Build AI workflows",
        reviewRequired: true,
      },
      confidence: { title: 0.8, company: 0.7, location: 0.4, description: 0.8 },
      review_status: "needs_review",
      created_at: "2026-04-25T00:00:00Z",
    });

    expect(draft.title).toBe("AI Engineer");
    expect(draft.company).toBe("Example");
    expect(draft.reviewRequired).toBe(true);
  });
});

describe("resume profile model", () => {
  it("supports durable file preview and analysis status metadata", () => {
    const resume: ResumeProfile = {
      id: "resume-1",
      name: "resume.pdf",
      text: "Experience\nBuilt workflow tools.",
      skills: [],
      experience: [],
      filePath: "user-1/resume-1/current.pdf",
      previewUrl: "https://example.supabase.co/signed/resume.pdf",
      mimeType: "application/pdf",
      analysisStatus: "ready",
    };

    expect(resume.filePath).toContain("current.pdf");
    expect(resume.previewUrl).toContain("signed");
    expect(resume.analysisStatus).toBe("ready");
  });
});
