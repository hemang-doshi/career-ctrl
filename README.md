# CareerCtrl

CareerCtrl is a job search command center focused on the V1 workflows from the approved plan:

- Application tracker with board and table views.
- Capture inbox for pasted job, ATS, and form URLs.
- Resume text workspace and resume-vs-job scorecard.
- Supabase-authenticated workspace, schema, and storage boundary.
- Gemini-first AI adapter with deterministic analysis only as a development fallback.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000/app](http://localhost:3000/app) with your browser to use the app after signing in.

Copy `.env.example` to `.env.local` and fill in Supabase values before using workspace surfaces. Production workspace data requires Supabase configuration and an authenticated session; missing Supabase values show setup errors instead of falling back to seeded demo data.

Useful commands:

```bash
npm test
npm run lint
npm run build
```

Agent/MCP helpers:

```bash
npm run mcp:code-review-graph
npm run mcp:playwright
python tools/agents/run_workflow.py --task-file .agent-task.md
```

## Supabase

Apply the migrations in `supabase/migrations/` in order. The Command Center migration adds authenticated opportunity, apply queue, resume version, ingestion, and compile artifact tables with row-level security.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Development Guide](docs/DEVELOPMENT.md)
- [Agents Workflow](docs/AGENTS_WORKFLOW.md)

## Routes

- `/app`: main workspace.
- `/app/tracker`: tracker view.
- `/app/inbox`: capture inbox view.
- `/app/resumes`: resume workspace.
- `/app/analysis`: resume-job scorecard.
- `/login`: Supabase magic-link entry.

## API

- `POST /api/capture` with `{ "url": "..." }`.
- `POST /api/analyze` with `{ "resumeText": "...", "jobDescription": "..." }`.
- `POST /api/resumes/parse` with multipart `file`.
