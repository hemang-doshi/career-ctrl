# Development Guide

## Requirements

- Node.js compatible with Next.js 16.
- npm.
- Supabase project for authenticated workspace auth and persistence.
- Optional Gemini API key for live AI analysis.

## Environment

Create `.env.local` from `.env.example`.

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_RESUME_ARTIFACTS_BUCKET=resume-artifacts
CRON_SECRET=
GEMINI_API_KEY=
```

The production workspace does not run in local demo mode. Missing Supabase values are shown as setup errors, and `/app` requires a Supabase-authenticated session.

Job source configuration:

```bash
ADZUNA_APP_ID=
ADZUNA_APP_KEY=
ADZUNA_COUNTRY=us
ADZUNA_QUERY=software engineer
GREENHOUSE_BOARD_TOKENS=stripe,airbnb,figma,airtable,databricks
LEVER_COMPANIES=
JOB_FEED_URLS=https://example.com/jobs.json
CAREERCTRL_BASE_URL=http://127.0.0.1:3000
```

## Commands

```bash
npm install
npm test
npm run lint
npm run build
npm run dev
npm run mcp:code-review-graph
npm run mcp:playwright
npm run ingestion:provision
npm run ingestion:schedule
npm run ingestion:worker
```

If `npm run dev` hits `EMFILE: too many open files`, use a production preview:

```bash
npm run build
PORT=3001 npm start
```

Then open `http://localhost:3001/app`.

## Verification Checklist

Run these before handing off changes:

- `npm test`
- `npm run lint`
- `npm run build`
- `npm run test:e2e`
- `PYTHONPATH=/tmp/careerctrl-pydeps python3 -m pytest tests/agents/test_run_workflow.py`

Useful smoke checks:

```bash
curl -I http://localhost:3001/app
curl -s -X POST http://localhost:3001/api/capture -H 'content-type: application/json' -d '{"url":"https://jobs.lever.co/acme/frontend-engineer"}'
curl -s -X POST http://localhost:3001/api/analyze -H 'content-type: application/json' -d '{"resumeText":"React TypeScript Supabase dashboards","jobDescription":"React TypeScript Postgres AI resume parsing"}'
```

## Supabase Setup

Apply the migrations in `supabase/migrations/` in order.

The initial migration creates:

- `profiles`
- `jobs`
- `applications`
- `capture_drafts`
- `resumes`
- `analysis_runs`

Each table has row-level security enabled and user-scoped policies.

The Command Center migration adds:

- `global_jobs`
- `connector_instances`
- `crawl_targets`
- `crawl_runs`
- `crawl_tasks`
- `job_provenance`
- `source_metrics`
- `user_job_state`
- `resume_versions`
- `latex_compile_artifacts`
- `application_resume_selections`

Ingestion and compile workers use the service role key only on server routes and worker commands. Do not expose `SUPABASE_SERVICE_ROLE_KEY` to client code.

## Ingestion And Worker Flow

Provision once after configuring source env vars:

```bash
CRON_SECRET=... CAREERCTRL_BASE_URL=http://127.0.0.1:3000 npm run ingestion:provision
```

Schedule repeatedly from cron:

```bash
CRON_SECRET=... CAREERCTRL_BASE_URL=https://your-app.example npm run ingestion:schedule
```

Drain crawl tasks and queued LaTeX compile artifacts:

```bash
CRON_SECRET=... CAREERCTRL_BASE_URL=https://your-app.example npm run ingestion:worker
```

The same operations are available as cron-safe endpoints guarded by `CRON_SECRET`:

- `POST /api/ingestion/provision`
- `POST /api/ingestion/cron`
- `POST /api/ingestion/worker`

Cron endpoints require `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>`. Do not place cron secrets in query strings.

Authenticated users can read corpus health at `GET /api/ingestion/health`.

## Agent Workflow Notes

Future multi-agent runs should place handoff instructions in `.agent-task.md` at the repository root. The file is ignored by git; copy durable requirements into tracked docs or source changes when they need review.

The workflow expects Code Review Graph and Playwright MCP to be available for
agent-assisted review and browser testing. Generic MCP clients can import
`.mcp.json`; Codex users can merge `tools/agents/codex-mcp.example.toml` into
their `$CODEX_HOME/config.toml`.

## Testing Notes

The current Vitest suite covers:

- URL capture behavior for ATS and form URLs.
- Immutable application status updates.
- Resume-job keyword scoring and missing keyword reporting.

Add tests in `src/lib/*.test.ts` for domain logic before changing behavior.
