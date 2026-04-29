# CareerCtrl Architecture

CareerCtrl V3 is a Next.js app for an onboarding-first capture-to-apply workflow: understand the user, ingest and analyze a resume with minimal friction, capture jobs, prepare applications, and track progress.

## Runtime Shape

- `src/app/app/career-dashboard.tsx` owns the V3 client workspace shell, first-login onboarding gate, settings/logout surface, tracker, inbox, resumes, analysis, and apply prep. It is composed from shadcn/ui components and Motion animations.
- `src/app/providers.tsx` installs tooltip, toast, and Motion configuration providers.
- `src/lib/career-data.ts` contains domain types, onboarding normalization/completion helpers, seeded demo data, capture classification, duplicate detection, row mappers, application status movement, and deterministic standalone resume analysis fallback.
- `src/lib/job-ingestion.ts` owns URL validation, remote page fetching, HTML sanitization, pasted fallback, and capture orchestration.
- `src/lib/ingestion-queue.ts` provides the synchronous queue foundation for manual ingestion runs and tasks without changing `/api/capture`.
- `src/lib/ingestion-ui.ts` contains reusable capture confidence, inbox grouping, next-action, source-domain, and Today’s Quest helpers.
- `src/lib/career-store.ts` is the browser persistence boundary. It requires Supabase configuration and an authenticated browser session; missing configuration/session now throws instead of falling back to seeded data.
- `src/lib/ai-adapter.ts` keeps provider-specific AI behavior behind a small internal boundary.
- `src/lib/supabase.ts` creates the browser Supabase client only when public Supabase env vars are configured.
- `src/app/api/*` exposes server routes for capture, analysis, resume parsing, live resume intake, and current-resume analysis repair.
- `supabase/migrations/0001_careerctrl_v1.sql` defines the V1 user-scoped job/resume schema and row-level security policies.
- `supabase/migrations/0002_careerctrl_v3_onboarding.sql` adds structured onboarding profile persistence.
- `supabase/migrations/0003_resume_storage.sql` adds resume file storage metadata and private Storage policies.
- `supabase/migrations/0004_job_ingestion_metadata.sql` adds ingestion metadata to jobs and capture drafts.
- `supabase/migrations/0005_ingestion_queue_foundation.sql` adds the queue foundation tables for sources, runs, tasks, and raw documents.
- `supabase/migrations/0006_optimize_ingestion_queue_policies.sql` adds queue result indexes and optimizes the new queue RLS policies with `(select auth.uid())`.
- `supabase/migrations/0007_opportunities_pipeline.sql` adds opportunities ranking and user-scoped opportunity persistence.
- `supabase/migrations/0008_tailored_resumes_auto_apply_runs.sql` adds per-application tailored resume versions and supervised auto-apply run records.
- `supabase/migrations/0009_global_jobs_ingestion_platform.sql` adds the shared global jobs corpus, managed connectors, and worker control-plane schema.
- `supabase/migrations/0010_global_jobs_corpus_stabilization.sql` tightens shared-corpus dedupe and lifecycle behavior.
- `supabase/migrations/0011_connector_instance_metadata.sql` extends managed connector metadata for bootstrap and diagnostics.

## Data Model

The schema separates job metadata from user application state.

- `user_onboarding_profiles` stores structured MCQ onboarding answers, reusable application defaults, safety preferences, and `completed_at`.
- `jobs` stores title, company, source URL, source type, source excerpt, description, extraction confidence, and ingestion metadata.
- `applications` stores user-specific pipeline state and notes for a job.
- `capture_drafts` stores unconfirmed URL extractions, source excerpts, confidence, and ingestion diagnostics so weak parses do not pollute the active tracker.
- `resumes` stores uploaded resume metadata, private Storage path, MIME type, extracted text, and parsed JSON.
- `analysis_runs` stores scorecards and provider metadata.
- `tailored_resume_versions` stores per-application resume variants, selection state, and generation context.
- `auto_apply_runs` stores draft automation attempts, statuses, and approval timestamps.
- `job_sources` stores user-configured ingestion sources such as manual captures, URLs, saved searches, and ATS companies.
- `ingestion_runs` stores a batch/run for a source, including status, timing, stats, and error metadata.
- `ingestion_tasks` stores individual URL tasks in a run and links completed work to a resulting job or capture draft.
- `raw_job_documents` preserves raw fetched or pasted text snapshots for later reprocessing.
- `connector_instances`, `crawl_targets`, `crawl_runs`, `crawl_tasks`, `raw_artifacts`, `canonical_jobs`, `job_candidates`, `job_provenance_links`, `user_job_state`, and `user_fit_overlays` back the global jobs ingestion control plane.

This split keeps job metadata separate from user workflow state while preserving clean joins for later analytics.

## Ingestion Queue Foundation

Phase 2 adds a queue foundation, not a crawler or background worker. The existing `POST /api/capture` route remains backward compatible and continues to run the current fetch/sanitize/extract path directly.

New authenticated routes under `/api/ingestion/*` expose the queue:

- `/api/ingestion/sources` lists and creates user-scoped source records.
- `/api/ingestion/runs` lists recent runs and can enqueue a manual URL capture.
- `/api/ingestion/tasks` lists tasks and can synchronously process a queued task when `processNow` is true.

Processing is synchronous for now. `processIngestionTask` loads the task, marks it running, reuses `ingestJobCapture`, stores a `raw_job_documents` snapshot, persists the same job/draft outcome shape used by capture, and updates task/run status and stats. Future workers can claim queued `ingestion_tasks` without changing the normalized capture output already stored in `jobs.extraction_metadata` and `capture_drafts.extraction_metadata`.

## Shared Jobs Platform

The later migrations add a second ingestion tier for a repo-managed global jobs corpus:

- `src/lib/jobs-platform/*` contains canonicalization, parser, registry, scheduler, provisioning, connector planning, worker runtime, and query services.
- `src/app/api/ingestion/bootstrap` provisions the checked-in starter catalog, ensures shared connector instances and crawl targets exist, and queues a shared backfill wave.
- `src/app/api/ingestion/provision`, `health`, `cron`, and `tasks` expose the protected control plane for managed ingestion.
- `GET /api/jobs` serves paginated global opportunities, and the app can save or dismiss those jobs into user workflow state through `/api/jobs/[id]/*`.

This lets the app mix user-scoped capture flows with a shared corpus that can be refreshed by scheduler/worker scripts outside the request path.

## Onboarding Flow

1. Live signed-in users load workspace data plus their onboarding profile.
2. If no profile exists or `completed_at` is missing, the dashboard renders the onboarding wizard instead of the main workspace.
3. The wizard captures target roles, seniority, industries, company stage, work mode, locations, authorization, sponsorship, notice period, compensation, dealbreakers, skills, reusable stories, default application answers, and agent safety preferences.
4. Completion upserts `user_onboarding_profiles` and opens the workspace.

There is no app-shell demo fallback. Missing Supabase state is shown as a raw workspace load error.

## Capture Flow

1. The user submits a job URL and may paste fallback job text.
2. The server validates `http`/`https`, fetches the remote page with timeout and content-type guard, sanitizes readable text, and falls back to pasted text if the page is blocked or too weak.
3. Gemini extracts structured job fields when configured; deterministic URL/text extraction is used when Gemini is unavailable or invalid.
4. The pipeline records fetch status, source type, source excerpt, confidence, warnings, review reasons, responsibilities, requirements, work mode, compensation, and evidence snippets.
5. `buildCaptureResultFromDraft` checks duplicate jobs by normalized URL first, then company/title.
6. High-confidence captures with no review reasons create a job plus wishlist application automatically.
7. Low-confidence, duplicate, generic/form, blocked-page, or incomplete captures are stored as `capture_drafts` for inbox review.

Capture outcomes are `auto_created`, `needs_review`, `duplicate`, and `failed`. Low-structure pages such as Google Forms remain review-required drafts.

## Resume Analysis Flow

1. The user uploads a PDF or text resume.
2. In live mode, `/api/resumes/intake` validates the authenticated user, extracts text, stores the original file in private Supabase Storage, saves or replaces the current resume row, runs analysis, persists the analysis run, and returns a signed preview URL.
3. `/api/resumes/parse` remains available as a low-level parsing route, but the workspace uses authenticated persistent intake.
4. If `GEMINI_API_KEY` is present, Gemini is asked for schema-constrained JSON.
5. If Gemini is unavailable or returns invalid JSON, the deterministic local analyzer returns a recruiter-readiness review.
6. The analysis page reads the latest stored result on load. If a live user has a resume but no analysis run, `/api/resumes/analyze-current` prepares and persists one automatically.

The analysis includes overall readiness, section scores, strengths, weaknesses, impact gaps, clarity issues, prioritized rewrite actions, and an ATS-style plain text view.

## Auth And Persistence

The UI requires Supabase credentials and a browser session. `/login` sends magic links through Supabase Auth and the app reads the browser session through the Supabase client.

Onboarding profiles, tracker status changes, application detail edits, capture drafts, confirmed jobs, resumes, and analysis runs persist to Supabase. Settings exposes the active email, onboarding summary, resume status, and Supabase logout. If env vars are missing or the browser is signed out, the workspace displays the raw error instead of seeding demo state.

The migration is user-scoped. Every table enables RLS and uses `auth.uid()` policies so a later multi-user product does not require a schema rewrite.

## Runtime Operations

- `npm run dev` runs the Next.js app.
- `npm run jobs:scheduler`, `npm run jobs:worker`, and `npm run jobs:worker:once` run the shared jobs control plane against `.env` or `.env.local`.
- `npm run supabase:start|status|stop` manage the local Supabase stack and expect Docker plus the Supabase CLI.
- Local auth email delivery uses Mailpit on ports `1025` and `8025`.

## UI System

- shadcn/ui is initialized with Tailwind v4, RSC, TypeScript, lucide icons, and `@/components/ui` aliases.
- Global tokens use a restrained CareerCtrl light SaaS palette: professional blue primary, sky accent, green success accent, off-white background, white panels, and high-contrast text.
- Motion animations are intentionally restrained: shell entrance, view transitions, kanban layout movement, inbox item enter/exit, and onboarding card entrance. `MotionConfig` respects reduced-motion preferences.
- Capture confidence language is centralized so tracker cards, table rows, inbox cards, and the job detail drawer use the same diagnostic labels.
- The workspace includes a compact Today’s Quest panel plus a Sheet-based job detail surface for confirmed jobs and capture drafts.

## Deferred Work

- Add a supervised auto-apply assistant after job ingestion and onboarding are stable.
