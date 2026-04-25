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
GEMINI_API_KEY=
```

The app runs without these values in local demo mode.

## Commands

```bash
npm install
npm test
npm run lint
npm run build
npm run dev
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

Useful smoke checks:

```bash
curl -I http://localhost:3001/app
curl -s -X POST http://localhost:3001/api/capture -H 'content-type: application/json' -d '{"url":"https://jobs.lever.co/acme/frontend-engineer"}'
curl -s -X POST http://localhost:3001/api/analyze -H 'content-type: application/json' -d '{"resumeText":"React TypeScript Supabase dashboards","jobDescription":"React TypeScript Postgres AI resume parsing"}'
```

## Supabase Setup

Apply `supabase/migrations/0001_careerctrl_v1.sql` in a Supabase project.

The migration creates:

- `profiles`
- `jobs`
- `applications`
- `capture_drafts`
- `resumes`
- `analysis_runs`

Each table has row-level security enabled and user-scoped policies.

## Testing Notes

The current Vitest suite covers:

- URL capture behavior for ATS and form URLs.
- Immutable application status updates.
- Resume-job keyword scoring and missing keyword reporting.

Add tests in `src/lib/*.test.ts` for domain logic before changing behavior.
