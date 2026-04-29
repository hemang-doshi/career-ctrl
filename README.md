# CareerCtrl

CareerCtrl is a job search command center focused on the V3 onboarding-to-apply workflow:

- Hard-gated first-login onboarding for application automation preferences.
- Settings view with account, profile, resume status, and logout.
- Application tracker with board and table views.
- shadcn/ui workspace with semantic tokens, Plus Jakarta Sans, and smooth Motion animations.
- URL job ingestion with remote fetch, sanitized page text, pasted fallback, auto-create, duplicate, and review outcomes.
- Capture inbox for low-confidence, duplicate, blocked-page, or generic imports with extraction diagnostics.
- Polished job detail drawer with extraction signal, evidence, warnings, review reasons, and application notes.
- Today’s Quest command-center panel for the next job-search action.
- Queue-based ingestion foundation with sources, runs, tasks, and raw job document preservation.
- Single-resume upload that persists the original file privately, parses, saves, analyzes, previews the current resume, and shows the latest analysis automatically.
- Apply prep surface with readiness checklist, resume gaps, and tracker details.
- Supabase-backed auth and persistence with no demo fallback in the app shell.
- Gemini-first AI adapter with local deterministic fallbacks.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000/app](http://localhost:3000/app) with your browser to use the app.

Copy `.env.example` to `.env.local` and fill in Supabase/Gemini values before opening `/app`. Missing Supabase env vars or a missing browser session are shown as raw workspace errors for rapid development.

Useful commands:

```bash
npm test
npm run lint
npm run build
npm run jobs:worker:once
npm run jobs:scheduler
npm run supabase:start
```

## Supabase

Apply the Supabase migrations in order:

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

The schema is user-scoped with row-level security for profiles, onboarding profiles, jobs, applications, capture drafts, resumes, analysis runs, tailored resume versions, auto-apply runs, opportunities, ingestion sources, ingestion runs, ingestion tasks, connector instances, crawl targets, canonical jobs, and raw artifacts. `/app` requires Supabase env vars and an authenticated browser session. First-time live users must complete onboarding before entering the workspace. Without a session, the app displays the raw load error and links to `/login`.

### Local custom SMTP (Supabase Auth)

This repo now includes `supabase/config.toml` with a local custom SMTP setup:

- Supabase Auth SMTP is enabled at `host.docker.internal:1025`.
- Built-in inbucket is disabled.
- Sender defaults to `no-reply@careerctrl.local`.
- SMTP auth uses dummy credentials and the local Mailpit server is started with STARTTLS so Supabase Auth can authenticate over an encrypted connection.

Start a local SMTP server (Mailpit):

```bash
docker run --rm --name careerctrl-mailpit \
  -e MP_SMTP_AUTH_ACCEPT_ANY=1 \
  -e MP_SMTP_AUTH_ALLOW_INSECURE=1 \
  -p 1025:1025 -p 8025:8025 axllent/mailpit
```

Then run your local Supabase stack (after installing Supabase CLI):

```bash
npm run supabase:start
```

Open Mailpit UI at [http://localhost:8025](http://localhost:8025) to inspect OTP/magic-link emails sent by local Supabase Auth.

The Supabase npm scripts use a project-local npm cache at `./.npm-cache` (not `/tmp`).

### Environment

Copy `.env.example` to `.env.local` and provide the values you need for your current workflow:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`
- `ADZUNA_APP_ID`
- `ADZUNA_APP_KEY`
- `CRON_SECRET`

`SUPABASE_SERVICE_ROLE_KEY`, `ADZUNA_*`, and `CRON_SECRET` are required for the shared jobs ingestion platform and its protected cron/bootstrap endpoints.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Development Guide](docs/DEVELOPMENT.md)

## Routes

- `/app`: authenticated workspace shell, defaulting to opportunities.
- `/app/opportunities`: global jobs discovery view.
- `/app/tracker`: tracker view.
- `/app/apply`: tailored resume and auto-apply prep view.
- `/app/resumes`: resume workspace.
- `/app/analysis`: standalone resume analysis.
- `/app/prep`: application readiness detail view.
- `/app/settings`: account, onboarding, resume, and logout settings.
- `/login`: Supabase magic-link entry.

## API

- `POST /api/capture` with `{ "url": "...", "pageText"?: "...", "jobDescription"?: "...", "existingJobs"?: [] }`.
- `POST /api/analyze` with `{ "resumeText": "..." }`.
- `GET /api/jobs` and `POST /api/jobs/[id]/{save,dismiss}` for the shared global jobs corpus.
- `GET /api/opportunities`, `POST /api/opportunities/refresh`, and `POST /api/opportunities/[id]/{save,dismiss}` for user-scoped opportunity workflows.
- `POST /api/resumes/parse` with multipart `file` for local parsing.
- `POST /api/resumes/intake` with multipart `file` for authenticated persistent intake.
- `POST /api/resumes/analyze-current` to backfill the current resume analysis.
- `GET/POST /api/applications/[id]/tailored-resumes` and `POST /api/applications/[id]/tailored-resumes/[versionId]/select`.
- `GET/POST /api/applications/[id]/auto-apply-runs` and `POST /api/applications/[id]/auto-apply-runs/[runId]/approve`.
- `GET/POST /api/ingestion/sources` for authenticated source records.
- `GET/POST /api/ingestion/runs` for queue runs and manual URL enqueueing.
- `GET/POST /api/ingestion/tasks` for task listing and synchronous task processing.
- `POST /api/ingestion/provision`, `POST /api/ingestion/bootstrap`, `GET /api/ingestion/health`, and `GET /api/ingestion/cron` for managed shared-corpus operations.
