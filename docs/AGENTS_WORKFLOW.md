# Multi-Agent Agents SDK Workflow

This repo includes a Python Agents SDK workflow that coordinates specialist roles
through Codex MCP. It is intended for repo-local automation, auditability, and
repeatable quality gates.

## Setup

Install JavaScript dependencies:

```bash
npm install
```

Install Python workflow dependencies in a virtual environment:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-agents.txt
```

Install Playwright browsers for E2E verification:

```bash
npx playwright install chromium
```

Install the Code Review Graph MCP server with the Python agent dependencies:

```bash
python -m pip install -r requirements-agents.txt
```

Add the required OpenAI key to `.env.local` or the shell environment:

```bash
OPENAI_API_KEY=sk-...
AGENTS_USE_PLATFORM_OPENAI=
AGENTS_USE_CODEX_PROVIDER=
AGENTS_MODEL=gpt-5.5
AGENTS_REASONING_EFFORT=xhigh
AGENTS_MAX_TURNS=60
AGENTS_MAX_REPAIR_ATTEMPTS=3
AGENTS_EXECUTION_MODE=host
AGENTS_STREAM=
AGENTS_PARALLEL_IMPLEMENTATION=
AGENTS_COMPANION_MCP=
```

By default, the workflow reuses the configured Codex model provider from
`$CODEX_HOME/config.toml` or `~/.codex/config.toml` when that provider has a
`base_url` and `$CODEX_HOME/auth.json` or `~/.codex/auth.json` contains the
routed `OPENAI_API_KEY`. This supports Oracle Code Assist/Codex routing where
the token is JWT-shaped and the provider requires custom headers.

For routed Codex providers, the workflow uses the Agents SDK with a custom model
adapter that delegates each role to `codex exec`. This avoids sending OCA traffic
through the OpenAI Python SDK `responses.create` adapter, because the OCA route
can return plain text where the SDK expects a structured Responses object.

Set `AGENTS_USE_PLATFORM_OPENAI=1` to bypass the Codex provider and use a direct
OpenAI Platform project key from `OPENAI_API_KEY` instead. Set
`AGENTS_USE_CODEX_PROVIDER=0` to disable Codex-provider detection.

Shell environment values take precedence over `.env.local`.

## Running

Run an inline task:

```bash
python tools/agents/run_workflow.py --task "Add the requested feature"
```

Run from a task file:

```bash
python tools/agents/run_workflow.py --task-file docs/task.md
```

Streaming is enabled by default. Live workflow progress and `codex exec` output
go to stderr, while the final machine-readable JSON result stays on stdout.
Use `--no-stream` or `AGENTS_STREAM=0` only when you need quiet terminal output:

```bash
python tools/agents/run_workflow.py --task-file docs/task.md --no-stream
```

The workflow validates the repo root, requires `OPENAI_API_KEY`, starts Codex as
an MCP server, and runs these role stages:

1. Product Manager
2. Architect
3. UI/UX Designer
4. Frontend Developer and Backend Developer in parallel
5. Security Reviewer
6. Tester

Frontend Developer and Backend Developer run in parallel by default. Use
`--no-parallel` or `AGENTS_PARALLEL_IMPLEMENTATION=0` only as an explicit
fallback to run every role sequentially. The `--stream` flag is still accepted
for compatibility, but streaming is already on unless disabled.

The workflow requires a trusted local `codex` executable on `PATH`; it refuses
to fetch and run an unpinned remote Codex package fallback. It starts Codex with
`approval_policy="never"`, runs with the repository root as the working
directory, and instructs the roles not to create automatic commits.

## MCP Servers

This repo includes `.mcp.json` with two companion MCP servers:

- `code-review-graph`: graph-aware review, impact radius, flow, and architecture
  queries through `code-review-graph serve`.
- `playwright`: browser inspection and interactive E2E debugging through
  `npx -y @playwright/mcp@latest`.

For Codex CLI sessions, copy or merge `tools/agents/codex-mcp.example.toml` into
`$CODEX_HOME/config.toml` or `~/.codex/config.toml`. The current multi-agent
harness also attaches these companion MCP servers automatically in direct
OpenAI Platform mode. In routed Codex-provider mode, role execution delegates to
`codex exec`, so the role agents use whatever MCP servers are configured in the
active Codex config.

Disable companion MCP startup only when debugging a server install problem:

```bash
python tools/agents/run_workflow.py --task-file .agent-task.md --no-companion-mcp
```

or:

```bash
AGENTS_COMPANION_MCP=0
```

Generated state stays local. `.code-review-graph/graph.db` contains absolute
paths and code metadata, and `.playwright-mcp/` contains browser snapshots and
logs; neither should be committed.

## Execution Mode

Host execution is the default:

```bash
python tools/agents/run_workflow.py --task-file docs/task.md
```

In host execution mode, role shell commands use Codex `danger-full-access`. This
is intentionally less restrictive so roles can start local app servers, bind
localhost ports, and run browser-based Playwright E2E checks.

Use sandboxed execution only when you want the older restricted behavior:

```bash
python tools/agents/run_workflow.py --task-file docs/task.md --sandboxed-execution
```

or:

```bash
AGENTS_EXECUTION_MODE=sandbox
```

Accepted `AGENTS_EXECUTION_MODE` values are `host` and `sandbox`.

## Resume and Self-Correction

Each role writes an explicit checkpoint to `role_checkpoints.json` in the run
directory. A resume skips only roles whose checkpoint status is `passed`;
existing artifacts alone are not treated as a pass.

Resume a specific interrupted run:

```bash
python tools/agents/run_workflow.py --task-file docs/task.md --resume-run .agent-runs/<run>
```

Resume the newest run under `.agent-runs/`:

```bash
python tools/agents/run_workflow.py --resume-latest
```

The task is read from the resumed run's `TASK.md` when `--task` or `--task-file`
is omitted. If a task is supplied while resuming, it must match the existing
`TASK.md`.

After a run completes, the harness validates required artifacts and quality
gates. If validation fails, it enters a bounded self-correction loop: the
failure is passed into the next iteration, implementation/review/test checkpoints
are reopened for quality-gate failures, and the workflow repeats until the gates
pass or the repair limit is reached. Configure the limit with:

```bash
python tools/agents/run_workflow.py --task-file docs/task.md --max-repair-attempts 3
```

or:

```bash
AGENTS_MAX_REPAIR_ATTEMPTS=3
```

Set the value to `0` to disable automatic repair iterations.

## Artifacts

Each run writes artifacts under `.agent-runs/<timestamp-slug>/`, which is ignored
by git. Source edits stay in normal repo files for `git diff` review.

Required artifacts:

- `TASK.md`
- `REQUIREMENTS.md`
- `AGENT_TASKS.md`
- `ARCHITECTURE_REVIEW.md`
- `DESIGN_SPEC.md`
- `SECURITY_REVIEW.md`
- `QA_REPORT.md`
- `TRACE_NOTES.md`
- `run_metadata.json`

`SECURITY_REVIEW.md` and `QA_REPORT.md` must include one of these markers as the
first non-heading status line:

```text
QUALITY_GATE: pass
QUALITY_GATE: fail
```

Additional harness artifacts:

- `role_checkpoints.json`
- `SELF_CORRECTION.md` when one or more repair iterations run

## Statuses

The CLI prints JSON with one status:

- `passed`: all required artifacts exist and quality gates passed.
- `failed_quality_gate`: security or QA reported `QUALITY_GATE: fail`.
- `failed_execution`: task/env/repo validation failed, Codex MCP startup failed,
  Agents SDK execution failed, or required artifacts are missing.

## Verification

Useful repo checks:

```bash
npm test
npm run lint
npm run build
npm run test:e2e
npm run test:all
PYTHONPATH=/tmp/careerctrl-pydeps python3 -m pytest tests/agents/test_run_workflow.py
```

For normal development, install the Python dependencies in `.venv` and run:

```bash
python -m pytest tests/agents/test_run_workflow.py
```
