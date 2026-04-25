# CareerCtrl Architecture

CareerCtrl V1 is a Next.js app for tracking job applications, capturing job URLs into reviewable drafts, and comparing resume text against job descriptions.

## Runtime Shape

- `src/app/app/career-dashboard.tsx` owns the current client-side workspace experience.
- `src/lib/career-data.ts` contains the V1 domain types, seeded demo data, URL capture heuristics, application status movement, and deterministic resume-job analysis fallback.
- `src/lib/ai-adapter.ts` keeps provider-specific AI behavior behind a small internal boundary.
- `src/lib/supabase.ts` creates the browser Supabase client only when public Supabase env vars are configured.
- `src/app/api/*` exposes server routes for capture, analysis, and resume parsing.
- `supabase/migrations/0001_careerctrl_v1.sql` defines the SaaS-ready database schema and row-level security policies.

## Data Model

The schema separates job metadata from user application state.

- `jobs` stores title, company, source URL, description, and extraction confidence.
- `applications` stores user-specific pipeline state and notes for a job.
- `capture_drafts` stores unconfirmed URL extractions so weak parses do not pollute the active tracker.
- `resumes` stores uploaded resume metadata, extracted text, and parsed JSON.
- `analysis_runs` stores scorecards and provider metadata.

This split keeps V1 simple while preserving clean joins for later analytics.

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

The UI works in local demo mode without Supabase credentials. When Supabase env vars are present, `/login` sends magic links through Supabase Auth.

The migration is user-scoped from day one. Every table enables RLS and uses `auth.uid()` policies so a later multi-user product does not require a schema rewrite.

## Deferred Work

- Persist tracker actions to Supabase from the UI.
- Store uploaded PDFs in Supabase Storage.
- Fetch and sanitize remote page content for richer URL extraction.
- Replace seeded demo data with authenticated queries.
- Add analytics, job discovery, reminders, and browser extension workflows.
