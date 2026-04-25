# CareerCtrl

CareerCtrl is a job search command center focused on the V1 workflows from the approved plan:

- Application tracker with board and table views.
- Capture inbox for pasted job, ATS, and form URLs.
- Resume text workspace and resume-vs-job scorecard.
- Supabase-ready auth, schema, and storage boundary.
- Gemini-first AI adapter with local deterministic fallbacks.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000/app](http://localhost:3000/app) with your browser to use the app.

Copy `.env.example` to `.env.local` and fill in Supabase/Gemini values when wiring live services. Without those values, the app runs in local demo mode with seeded data and deterministic AI fallbacks.

Useful commands:

```bash
npm test
npm run lint
npm run build
```

## Supabase

Apply `supabase/migrations/0001_careerctrl_v1.sql` to create the V1 schema with row-level security for profiles, jobs, applications, capture drafts, resumes, and analysis runs.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Development Guide](docs/DEVELOPMENT.md)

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
