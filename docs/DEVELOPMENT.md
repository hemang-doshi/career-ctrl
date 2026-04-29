# Development Guide

## Requirements

- Node.js compatible with Next.js 16.
- npm.
- Optional Supabase project for live auth and persistence.
- Optional Gemini API key for live AI analysis.

## Environment

Create `.env.local` from `.env.example`.

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
GEMINI_API_KEY=
ADZUNA_APP_ID=
ADZUNA_APP_KEY=
CRON_SECRET=
```

The app shell does not run a demo fallback. Missing Supabase env vars or a missing browser session are displayed as raw workspace errors. Sign in through `/login` before using `/app`.

## Commands

```bash
npm install
npm test
npm run lint
npm run build
npm run dev
npm run jobs:worker:once
npm run jobs:scheduler
npm run supabase:start
npm run supabase:status
npm run supabase:stop
```

If `npm run dev` hits `EMFILE: too many open files`, use a production preview:

```bash
npm run build
PORT=3001 npm start
```

Then open `http://localhost:3001/app`.

Signed-in users who have not completed onboarding are hard-gated into the V3 questionnaire before the workspace renders.

For the protected shared-corpus routes, send `Authorization: Bearer $CRON_SECRET`.

## Verification Checklist

Run these before handing off changes:

- `npm test`
- `npm run lint`
- `npm run build`

Useful smoke checks:

```bash
curl -I http://localhost:3001/app
curl -s -X POST http://localhost:3001/api/capture -H 'content-type: application/json' -d '{"url":"https://jobs.lever.co/acme/frontend-engineer","jobDescription":"Acme is hiring a Frontend Engineer in Remote. This role builds React TypeScript Next.js Supabase dashboards and accessibility workflows."}'
curl -s -X POST http://localhost:3001/api/analyze -H 'content-type: application/json' -d '{"resumeText":"Product Engineer\nExperience\nBuilt React TypeScript Supabase dashboards that reduced review time by 35%.\nSkills\nReact, TypeScript, Supabase"}'
curl -s http://localhost:3001/api/ingestion/runs
curl -s -X POST http://localhost:3001/api/ingestion/runs -H 'content-type: application/json' -d '{"url":"https://jobs.lever.co/acme/frontend-engineer","jobDescription":"Acme is hiring a Frontend Engineer in Remote. This role builds React TypeScript dashboards.","processNow":true}'
```

## Supabase Setup

Apply migrations in order in a Supabase project:

- `supabase/migrations/0001_careerctrl_v1.sql`
- `supabase/migrations/0002_careerctrl_v3_onboarding.sql`
- `supabase/migrations/0003_resume_storage.sql`
- `supabase/migrations/0004_job_ingestion_metadata.sql`
- `supabase/migrations/0005_ingestion_queue_foundation.sql`
- `supabase/migrations/0006_optimize_ingestion_queue_policies.sql`
- `supabase/migrations/0007_opportunities_pipeline.sql`
- `supabase/migrations/0008_tailored_resumes_auto_apply_runs.sql`
- `supabase/migrations/0009_global_jobs_ingestion_platform.sql`
- `supabase/migrations/0010_global_jobs_corpus_stabilization.sql`
- `supabase/migrations/0011_connector_instance_metadata.sql`

The migrations create:

- `profiles`
- `user_onboarding_profiles`
- `jobs`
- `applications`
- `capture_drafts`
- `resumes`
- `analysis_runs`
- `tailored_resume_versions`
- `auto_apply_runs`
- `opportunities`
- `job_sources`
- `ingestion_runs`
- `ingestion_tasks`
- `raw_job_documents`
- `connector_instances`
- `crawl_targets`
- `crawl_runs`
- `crawl_tasks`
- `raw_artifacts`
- `canonical_jobs`
- `job_candidates`
- `job_provenance_links`
- `user_job_state`
- `user_fit_overlays`

Each table has row-level security enabled and user-scoped policies.

### Local Supabase + Custom SMTP

`supabase/config.toml` is configured for local custom SMTP:

- `[auth.email.smtp]` points to `host.docker.internal:1025`.
- `[inbucket]` is disabled.
- SMTP auth uses dummy credentials and Mailpit is started with a local STARTTLS certificate so the Auth service can authenticate without hitting the plain-text connection guard.

Start Mailpit locally:

```bash
docker run --rm --name careerctrl-mailpit \
  -e MP_SMTP_AUTH_ACCEPT_ANY=1 \
  -e MP_SMTP_AUTH_ALLOW_INSECURE=1 \
  -p 1025:1025 -p 8025:8025 axllent/mailpit
```

Start Supabase locally:

```bash
npm run supabase:start
```

Inspect outbound auth emails (OTP, magic link, invites) at `http://localhost:8025`.

Check status/stop with:

```bash
npm run supabase:status
npm run supabase:stop
```

These scripts pin npm cache to `./.npm-cache` so it stays local to this repo.

V3 stores:

- Structured onboarding questionnaire answers in `user_onboarding_profiles`.
- High-confidence captures in `jobs` plus `applications`.
- Low-confidence, duplicate, blocked-page, or generic captures in `capture_drafts` with extracted fields, source excerpts, confidence, warnings, and review reasons.
- Resume text in `resumes.extracted_text`.
- Resume file previews in the private Supabase Storage `resumes` bucket with `resumes.file_path`.
- Standalone resume analyses in `analysis_runs.feedback`.
- Queue source/run/task state in the ingestion tables.
- Raw queued capture text snapshots in `raw_job_documents`.
- Shared corpus state in the jobs-platform and connector tables.

## Running The Whole Stack

App shell:

```bash
npm run dev
```

Shared jobs ingestion control plane:

```bash
npm run jobs:scheduler
npm run jobs:worker
```

One-shot worker pass or manual backfill:

```bash
npm run jobs:worker:once
npm run jobs:backfill
```

Protected bootstrap/provision examples:

```bash
curl -X POST http://localhost:3000/api/ingestion/bootstrap \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{}'

curl -X POST http://localhost:3000/api/ingestion/provision \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"targets":[]}'
```

Permissions and host requirements:

- Docker access is required for local Supabase and Mailpit.
- Supabase CLI must be installed for `npm run supabase:*`.
- Network egress is required for live Gemini calls and external job-source ingestion.
- `SUPABASE_SERVICE_ROLE_KEY`, `ADZUNA_*`, and `CRON_SECRET` are required for the shared ingestion platform.

## Testing Notes

The current Vitest suite covers:

- URL capture behavior for ATS and form URLs.
- V2 capture outcomes for auto-create, review, and duplicate states.
- URL normalization.
- Supabase row mappers for applications and capture drafts.
- Onboarding normalization, completion detection, and row mapping.
- Immutable application status updates.
- Standalone resume-readiness scoring and rewrite actions.
- Gemini-backed pasted-text job extraction with deterministic fallback.
- URL fetch/sanitize behavior, invalid URL rejection, pasted fallback, and ingestion review routing.
- Capture confidence labels, inbox grouping, next-action copy, Today’s Quest priorities, ingestion row mappers, and queue input validation.

Add tests in `src/lib/*.test.ts` for domain logic before changing behavior.
