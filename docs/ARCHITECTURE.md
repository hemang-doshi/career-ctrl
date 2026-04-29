# CareerCtrl Architecture

CareerCtrl is a Next.js app for discovering opportunities, preparing application packets, tracking manual external submissions, and comparing resume text against job descriptions.

## Runtime Shape

- `src/app/app/page.tsx` hosts the authenticated Command Center workspace.
- `src/features/career/**` owns opportunity, apply queue, resume lab, job detail, and corpus health UI modules.
- `src/server/career/**` owns the service, repository, ingestion, and compile-worker boundaries.
- `src/lib/career-data.ts` contains legacy V1 helpers and deterministic resume-job analysis fallback used outside the production Command Center data path.
- `src/lib/ai-adapter.ts` keeps provider-specific AI behavior behind a small internal boundary.
- `src/lib/supabase.ts` creates the browser Supabase client only when public Supabase env vars are configured.
- `src/app/api/*` exposes authenticated workspace routes, ingestion worker routes, capture, analysis, and resume parsing.
- `supabase/migrations/*.sql` defines the database schema and row-level security policies.

## Data Model

The schema separates job metadata from user application state.

- `jobs` stores title, company, source URL, description, and extraction confidence.
- `applications` stores user-specific pipeline state and notes for a job.
- `capture_drafts` stores unconfirmed URL extractions so weak parses do not pollute the active tracker.
- `resumes` stores uploaded resume metadata, extracted text, and parsed JSON.
- `analysis_runs` stores scorecards and provider metadata.

The Command Center adds a global opportunity corpus plus user-scoped overlays so CareerCtrl can scale source ingestion while keeping applications, resume versions, compile artifacts, and submission state user-owned.

## Capture Flow

1. The user pastes a job, ATS, or form URL.
2. `/api/capture` calls `extractJobFromPage`.
3. The adapter currently returns deterministic URL heuristics unless richer page text and AI behavior are added.
4. The app creates a draft with field-level confidence.
5. The user confirms the draft before it becomes a tracked application.

Low-structure pages such as Google Forms are allowed, but they remain review-required drafts.

## Resume Analysis Flow

1. The user edits or uploads resume text.
2. The user selects a target job.
3. `/api/analyze` calls `analyzeWithGeminiOrFallback`.
4. If `GEMINI_API_KEY` is present, Gemini is asked for strict JSON.
5. If Gemini is unavailable or returns invalid JSON, the deterministic local analyzer returns a scorecard.

The scorecard includes match score, matched keywords, missing keywords, evidence gaps, suggested edits, and an ATS-style plain text view.

## Auth And Persistence

Production workspace surfaces require Supabase credentials and an authenticated session. Missing Supabase values are setup errors, not a seeded demo fallback. `/login` sends magic links through Supabase Auth.

The migrations are user-scoped where data is user-owned. RLS uses `auth.uid()` policies for user state, applications, resume versions, compile artifacts, and resume selections; shared source configuration is exposed to authenticated users only through redacted source summaries.

## Deferred Work

- Fetch and sanitize remote page content for richer URL extraction.
- Add analytics, job discovery, reminders, and browser extension workflows.
