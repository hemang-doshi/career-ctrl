from __future__ import annotations

import argparse
import asyncio
from contextlib import AsyncExitStack
import json
import os
import re
import shutil
import sys
import tempfile
import tomllib
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Any, AsyncIterator, Awaitable, Callable, Iterable, Sequence

REPO_ROOT_FOR_IMPORTS = Path(__file__).resolve().parents[2]
if str(REPO_ROOT_FOR_IMPORTS) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT_FOR_IMPORTS))

from tools.agents.prompts import ROLE_PROMPTS, RolePrompt


class Status(str, Enum):
    PASSED = "passed"
    FAILED_EXECUTION = "failed_execution"
    FAILED_QUALITY_GATE = "failed_quality_gate"


REQUIRED_ARTIFACTS = (
    "TASK.md",
    "REQUIREMENTS.md",
    "AGENT_TASKS.md",
    "ARCHITECTURE_REVIEW.md",
    "DESIGN_SPEC.md",
    "SECURITY_REVIEW.md",
    "QA_REPORT.md",
    "run_metadata.json",
    "TRACE_NOTES.md",
)

QUALITY_GATE_ARTIFACTS = ("SECURITY_REVIEW.md", "QA_REPORT.md")
CHECKPOINTS_FILE = "role_checkpoints.json"
REPAIR_ROLE_NAMES = ("frontend_developer", "backend_developer", "security_reviewer", "tester")
DEFAULT_MODEL = "gpt-5.5"
DEFAULT_REASONING_EFFORT = "xhigh"
DEFAULT_MAX_TURNS = 60
DEFAULT_MAX_REPAIR_ATTEMPTS = 3
DEFAULT_EXECUTION_MODE = "host"
EXECUTION_MODE_SANDBOXES = {
    "host": "danger-full-access",
    "sandbox": "workspace-write",
}
MCP_TOOLING_NOTES = """
Companion MCP tooling:
- Code Review Graph MCP is expected for graph-aware code review, impact analysis,
  and architecture queries when the local `code-review-graph` command is available.
- Playwright MCP is expected for browser inspection, screenshots, and interactive
  E2E debugging when the local `npx` command can launch `@playwright/mcp`.
""".strip()
OPENAI_API_KEY_HELP = (
    "OPENAI_API_KEY must be a valid OpenAI Platform API key, typically starting "
    "with sk-. The current value looks like a JWT/OAuth token or was rejected by "
    "the OpenAI API issuer check. Create a project API key in the OpenAI Platform "
    "dashboard, then set OPENAI_API_KEY to the raw sk-... value in the shell or "
    ".env.local."
)


class WorkflowError(Exception):
    """Raised when workflow setup or execution fails before quality gates."""


@dataclass(frozen=True)
class ValidationResult:
    status: Status
    message: str


@dataclass(frozen=True)
class ModelProviderConfig:
    name: str
    base_url: str
    api_key: str
    headers: dict[str, str]
    wire_api: str | None
    source: str


@dataclass(frozen=True)
class CompanionMcpServerConfig:
    name: str
    command: str
    args: tuple[str, ...]


DEFAULT_COMPANION_MCP_SERVERS = (
    CompanionMcpServerConfig(
        name="Code Review Graph",
        command="code-review-graph",
        args=("serve",),
    ),
    CompanionMcpServerConfig(
        name="Playwright MCP",
        command="npx",
        args=("-y", "@playwright/mcp@latest"),
    ),
)


@dataclass(frozen=True)
class WorkflowConfig:
    repo_root: Path
    run_dir: Path
    task: str
    model: str
    reasoning_effort: str
    max_turns: int
    codex_command: tuple[str, ...]
    model_provider: ModelProviderConfig | None = None
    parallel_implementation: bool = True
    stream_output: bool = True
    execution_mode: str = DEFAULT_EXECUTION_MODE
    codex_sandbox_mode: str = EXECUTION_MODE_SANDBOXES[DEFAULT_EXECUTION_MODE]
    resuming: bool = False
    repair_iteration: int = 0
    max_repair_attempts: int = DEFAULT_MAX_REPAIR_ATTEMPTS
    repair_context: str | None = None
    companion_mcp_servers: tuple[CompanionMcpServerConfig, ...] = DEFAULT_COMPANION_MCP_SERVERS


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the repo-local Agents SDK workflow.")
    parser.add_argument("--task", help="Task text to run through the agent workflow.")
    parser.add_argument("--task-file", type=Path, help="Path to a markdown/text task file.")
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path.cwd(),
        help="Repository root. Defaults to the current working directory.",
    )
    parser.add_argument(
        "--max-turns",
        type=int,
        default=None,
        help=f"Maximum turns per agent run. Defaults to AGENTS_MAX_TURNS or {DEFAULT_MAX_TURNS}.",
    )
    parser.add_argument(
        "--stream",
        action="store_true",
        help="Stream role progress and codex exec output to stderr. This is the default.",
    )
    parser.add_argument(
        "--no-stream",
        action="store_true",
        help="Disable streaming role progress and codex exec output.",
    )
    parser.add_argument(
        "--no-parallel",
        action="store_true",
        help="Run implementation roles sequentially instead of running frontend/backend in parallel.",
    )
    parser.add_argument(
        "--no-companion-mcp",
        action="store_true",
        help="Do not attach Code Review Graph and Playwright MCP companion servers.",
    )
    execution_group = parser.add_mutually_exclusive_group()
    execution_group.add_argument(
        "--host-execution",
        action="store_true",
        help=(
            "Run agent shell commands with Codex danger-full-access so local app "
            "servers and browser E2E can bind ports. This is the default."
        ),
    )
    execution_group.add_argument(
        "--sandboxed-execution",
        action="store_true",
        help="Run agent shell commands in Codex workspace-write sandbox mode.",
    )
    resume_group = parser.add_mutually_exclusive_group()
    resume_group.add_argument(
        "--resume-run",
        type=Path,
        help="Resume an existing run directory, skipping roles with explicit passed checkpoints.",
    )
    resume_group.add_argument(
        "--resume-latest",
        action="store_true",
        help="Resume the newest run under .agent-runs/.",
    )
    parser.add_argument(
        "--max-repair-attempts",
        type=int,
        default=None,
        help=(
            "Maximum self-correction attempts after failed validation or quality gates. "
            f"Defaults to AGENTS_MAX_REPAIR_ATTEMPTS or {DEFAULT_MAX_REPAIR_ATTEMPTS}."
        ),
    )
    return parser.parse_args(argv)


def resolve_task(task: str | None, task_file: Path | None) -> str:
    if task and task_file:
        raise WorkflowError("Provide only one task source: --task or --task-file.")
    if task:
        resolved = task.strip()
    elif task_file:
        if not task_file.exists():
            raise WorkflowError(f"Task file does not exist: {task_file}")
        resolved = task_file.read_text(encoding="utf-8").strip()
    else:
        raise WorkflowError("A non-empty task is required via --task or --task-file.")

    if not resolved:
        raise WorkflowError("A non-empty task is required via --task or --task-file.")
    return resolved


def load_local_env(repo_root: Path) -> None:
    env_file = repo_root / ".env.local"
    if not env_file.exists():
        return

    try:
        from dotenv import load_dotenv

        load_dotenv(env_file, override=False)
        return
    except ImportError:
        pass

    for line in env_file.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, value = stripped.split("=", 1)
        key = key.strip()
        value = value.strip().strip("'\"")
        if key and key not in os.environ:
            os.environ[key] = value


def codex_home() -> Path:
    raw = os.getenv("CODEX_HOME")
    return Path(raw).expanduser() if raw else Path.home() / ".codex"


def read_toml(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        return tomllib.loads(path.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError) as exc:
        raise WorkflowError(f"Could not read Codex config at {path}: {exc}") from exc


def read_json(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise WorkflowError(f"Could not read Codex auth at {path}: {exc}") from exc
    return payload if isinstance(payload, dict) else {}


def as_string(value: Any) -> str:
    return value.strip() if isinstance(value, str) else ""


def truthy_env(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in {"1", "true", "yes", "on"}


def disabled_env(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in {"0", "false", "no", "off"}


def looks_like_platform_key(value: str) -> bool:
    return value.startswith("sk-")


def resolve_codex_model(config_data: dict[str, Any]) -> str:
    profile_name = as_string(config_data.get("profile"))
    profiles = config_data.get("profiles")
    if profile_name and isinstance(profiles, dict):
        profile = profiles.get(profile_name)
        if isinstance(profile, dict):
            model = as_string(profile.get("model"))
            if model:
                return model

    return as_string(config_data.get("model")) or DEFAULT_MODEL


def resolve_codex_model_provider() -> ModelProviderConfig | None:
    home = codex_home()
    config_data = read_toml(home / "config.toml")
    auth_data = read_json(home / "auth.json")
    env_api_key = as_string(os.getenv("OPENAI_API_KEY"))
    routed_api_key = as_string(auth_data.get("OPENAI_API_KEY"))
    use_codex_provider = not disabled_env("AGENTS_USE_CODEX_PROVIDER")
    if truthy_env("AGENTS_USE_PLATFORM_OPENAI"):
        return None
    if not use_codex_provider and looks_like_platform_key(env_api_key):
        return None

    provider_name = as_string(config_data.get("model_provider"))
    providers = config_data.get("model_providers")
    if not provider_name or not isinstance(providers, dict):
        return None

    provider = providers.get(provider_name)
    if not isinstance(provider, dict):
        return None

    base_url = as_string(provider.get("base_url"))
    if not base_url:
        return None

    api_key = (
        as_string(os.getenv("AGENTS_OPENAI_API_KEY"))
        or (routed_api_key if use_codex_provider else "")
        or env_api_key
    )
    if not api_key:
        return None

    raw_headers = provider.get("http_headers")
    headers = {
        str(key): str(value)
        for key, value in (raw_headers.items() if isinstance(raw_headers, dict) else [])
        if str(key) and str(value)
    }

    return ModelProviderConfig(
        name=provider_name,
        base_url=base_url,
        api_key=api_key,
        headers=headers,
        wire_api=as_string(provider.get("wire_api")) or None,
        source="codex_config",
    )


def require_openai_key(model_provider: ModelProviderConfig | None = None) -> None:
    key = os.getenv("OPENAI_API_KEY", "").strip()
    if model_provider:
        return
    if not key:
        raise WorkflowError(
            "OPENAI_API_KEY is required in the shell environment or .env.local, "
            "unless ~/.codex/config.toml defines a model provider with base_url and "
            "~/.codex/auth.json contains a routed OPENAI_API_KEY."
        )
    if key.lower().startswith("bearer "):
        raise WorkflowError(
            "OPENAI_API_KEY should contain only the raw API key, without a Bearer prefix. "
            + OPENAI_API_KEY_HELP
        )
    if key.startswith("eyJ"):
        raise WorkflowError(
            "OPENAI_API_KEY appears to be a JWT token, not an OpenAI Platform API key. "
            + OPENAI_API_KEY_HELP
        )


def format_workflow_exception(exc: Exception) -> str:
    message = str(exc)
    lowered = message.lower()
    if "invalid_issuer" in lowered or "not from a valid issuer" in lowered:
        return OPENAI_API_KEY_HELP
    return f"Codex MCP or Agents SDK execution failed: {message}"


def validate_repo_root(repo_root: Path) -> Path:
    resolved = repo_root.resolve()
    if not resolved.exists() or not resolved.is_dir():
        raise WorkflowError(f"Invalid repo root: {resolved}")
    if not (resolved / ".git").exists():
        raise WorkflowError(f"Invalid repo root, missing .git: {resolved}")
    if not (resolved / "package.json").exists():
        raise WorkflowError(f"Invalid repo root, missing package.json: {resolved}")
    return resolved


def env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise WorkflowError(f"{name} must be an integer.") from exc
    if value <= 0:
        raise WorkflowError(f"{name} must be greater than zero.")
    return value


def env_nonnegative_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise WorkflowError(f"{name} must be an integer.") from exc
    if value < 0:
        raise WorkflowError(f"{name} must be zero or greater.")
    return value


def resolve_execution_mode(args: argparse.Namespace) -> str:
    raw_env = os.getenv("AGENTS_EXECUTION_MODE", "").strip().lower()
    if raw_env:
        aliases = {
            "host": "host",
            "danger": "host",
            "danger-full-access": "host",
            "full": "host",
            "sandbox": "sandbox",
            "sandboxed": "sandbox",
            "workspace-write": "sandbox",
        }
        if raw_env not in aliases:
            raise WorkflowError("AGENTS_EXECUTION_MODE must be either 'host' or 'sandbox'.")
        return aliases[raw_env]

    if args.sandboxed_execution or disabled_env("AGENTS_HOST_EXECUTION"):
        return "sandbox"
    if args.host_execution or truthy_env("AGENTS_HOST_EXECUTION"):
        return "host"
    return DEFAULT_EXECUTION_MODE


def slugify(text: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", text.lower()).strip("-")
    return slug[:48] or "task"


def create_run_dir(repo_root: Path, task: str) -> Path:
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    base = repo_root / ".agent-runs" / f"{timestamp}-{slugify(task)}"
    for suffix in ("", *(f"-{index}" for index in range(2, 1000))):
        run_dir = Path(str(base) + suffix)
        try:
            run_dir.mkdir(parents=True, exist_ok=False)
            return run_dir
        except FileExistsError:
            continue
    raise WorkflowError(f"Could not create a unique run directory under {repo_root / '.agent-runs'}")


def resolve_resume_run_dir(repo_root: Path, resume_run: Path | None, resume_latest: bool) -> Path | None:
    if not resume_run and not resume_latest:
        return None

    if resume_latest:
        runs_root = repo_root / ".agent-runs"
        if not runs_root.exists():
            raise WorkflowError("No .agent-runs directory exists to resume from.")
        candidates = sorted(path for path in runs_root.iterdir() if path.is_dir())
        if not candidates:
            raise WorkflowError("No existing agent runs were found under .agent-runs/.")
        return candidates[-1].resolve()

    assert resume_run is not None
    raw_path = resume_run.expanduser()
    candidate = raw_path if raw_path.is_absolute() else repo_root / raw_path
    resolved = candidate.resolve()
    if not resolved.exists() or not resolved.is_dir():
        raise WorkflowError(f"Resume run directory does not exist: {resolved}")
    try:
        resolved.relative_to(repo_root)
    except ValueError as exc:
        raise WorkflowError(f"Resume run directory must be inside the repo root: {resolved}") from exc
    return resolved


def resolve_resume_task(task: str | None, task_file: Path | None, run_dir: Path) -> str:
    supplied = resolve_task(task, task_file) if task or task_file else None
    task_path = run_dir / "TASK.md"
    existing = task_path.read_text(encoding="utf-8").strip() if task_path.exists() else ""

    if supplied and existing and supplied != existing:
        raise WorkflowError(
            "The supplied task does not match the TASK.md in the resumed run. "
            "Resume with the original task or omit --task/--task-file."
        )
    if supplied:
        return supplied
    if existing:
        return existing
    raise WorkflowError("Cannot resume a run without TASK.md unless --task or --task-file is provided.")


def choose_codex_command(sandbox_mode: str) -> tuple[str, ...]:
    codex_args = (
        "mcp-server",
        "--config",
        f'sandbox_mode="{sandbox_mode}"',
        "--config",
        'approval_policy="never"',
    )
    local_codex = shutil.which("codex")
    if local_codex:
        return (local_codex, *codex_args)
    raise WorkflowError(
        "Install the Codex CLI locally and ensure `codex` is on PATH before running "
        "the workflow. Refusing to execute an unpinned remote Codex package fallback."
    )


def resolve_companion_mcp_servers(args: argparse.Namespace) -> tuple[CompanionMcpServerConfig, ...]:
    if args.no_companion_mcp or disabled_env("AGENTS_COMPANION_MCP"):
        return ()
    return DEFAULT_COMPANION_MCP_SERVERS


def build_config(args: argparse.Namespace) -> WorkflowConfig:
    repo_root = args.repo_root.resolve()
    load_local_env(repo_root)
    resume_run_dir = resolve_resume_run_dir(repo_root, args.resume_run, args.resume_latest)
    if resume_run_dir:
        task = resolve_resume_task(args.task, args.task_file, resume_run_dir)
    else:
        task = resolve_task(args.task, args.task_file)
    model_provider = resolve_codex_model_provider()
    require_openai_key(model_provider)
    repo_root = validate_repo_root(repo_root)
    max_turns = args.max_turns or env_int("AGENTS_MAX_TURNS", DEFAULT_MAX_TURNS)
    if args.max_repair_attempts is not None and args.max_repair_attempts < 0:
        raise WorkflowError("--max-repair-attempts must be zero or greater.")
    max_repair_attempts = (
        args.max_repair_attempts
        if args.max_repair_attempts is not None
        else env_nonnegative_int("AGENTS_MAX_REPAIR_ATTEMPTS", DEFAULT_MAX_REPAIR_ATTEMPTS)
    )
    execution_mode = resolve_execution_mode(args)
    codex_sandbox_mode = EXECUTION_MODE_SANDBOXES[execution_mode]
    run_dir = resume_run_dir or create_run_dir(repo_root, task)
    return WorkflowConfig(
        repo_root=repo_root,
        run_dir=run_dir,
        task=task,
        model=os.getenv(
            "AGENTS_MODEL",
            resolve_codex_model(read_toml(codex_home() / "config.toml"))
            if model_provider
            else DEFAULT_MODEL,
        ),
        reasoning_effort=os.getenv("AGENTS_REASONING_EFFORT", DEFAULT_REASONING_EFFORT),
        max_turns=max_turns,
        codex_command=choose_codex_command(codex_sandbox_mode),
        model_provider=model_provider,
        parallel_implementation=not args.no_parallel and not disabled_env("AGENTS_PARALLEL_IMPLEMENTATION"),
        stream_output=(not args.no_stream) and (args.stream or not disabled_env("AGENTS_STREAM")),
        execution_mode=execution_mode,
        codex_sandbox_mode=codex_sandbox_mode,
        resuming=resume_run_dir is not None,
        max_repair_attempts=max_repair_attempts,
        companion_mcp_servers=resolve_companion_mcp_servers(args),
    )


def metadata_for(config: WorkflowConfig, status: Status, error: str | None = None) -> dict[str, object]:
    metadata: dict[str, object] = {
        "status": status.value,
        "repo_root": str(config.repo_root),
        "run_dir": str(config.run_dir),
        "task": config.task,
        "model": config.model,
        "reasoning_effort": config.reasoning_effort,
        "max_turns": config.max_turns,
        "codex_command": list(config.codex_command),
        "parallel_implementation": config.parallel_implementation,
        "stream_output": config.stream_output,
        "execution_mode": config.execution_mode,
        "codex_sandbox_mode": config.codex_sandbox_mode,
        "resuming": config.resuming,
        "repair_iteration": config.repair_iteration,
        "max_repair_attempts": config.max_repair_attempts,
        "companion_mcp_servers": [
            {
                "name": server.name,
                "command": server.command,
                "args": list(server.args),
            }
            for server in config.companion_mcp_servers
        ],
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if config.repair_context:
        metadata["repair_context"] = config.repair_context
    if error:
        metadata["error"] = error
    if config.model_provider:
        metadata["model_provider"] = {
            "name": config.model_provider.name,
            "base_url": config.model_provider.base_url,
            "headers": sorted(config.model_provider.headers),
            "wire_api": config.model_provider.wire_api,
            "source": config.model_provider.source,
        }
    return metadata


def write_metadata(config: WorkflowConfig, status: Status, error: str | None = None) -> None:
    (config.run_dir / "run_metadata.json").write_text(
        json.dumps(metadata_for(config, status, error), indent=2) + "\n",
        encoding="utf-8",
    )


def write_initial_artifacts(config: WorkflowConfig) -> None:
    task_path = config.run_dir / "TASK.md"
    if not task_path.exists() or not task_path.read_text(encoding="utf-8").strip():
        task_path.write_text(config.task + "\n", encoding="utf-8")
    write_metadata(config, Status.FAILED_EXECUTION)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def load_checkpoints(run_dir: Path) -> dict[str, Any]:
    path = run_dir / CHECKPOINTS_FILE
    if not path.exists():
        return {"roles": {}}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise WorkflowError(f"Could not read workflow checkpoints at {path}: {exc}") from exc
    if not isinstance(payload, dict):
        return {"roles": {}}
    roles = payload.get("roles")
    if not isinstance(roles, dict):
        payload["roles"] = {}
    return payload


def write_checkpoints(run_dir: Path, checkpoints: dict[str, Any]) -> None:
    checkpoints["updated_at"] = now_iso()
    (run_dir / CHECKPOINTS_FILE).write_text(
        json.dumps(checkpoints, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )


def role_checkpoint(run_dir: Path, role_name: str) -> dict[str, Any]:
    checkpoints = load_checkpoints(run_dir)
    entry = checkpoints.get("roles", {}).get(role_name)
    return entry if isinstance(entry, dict) else {}


def role_has_passed_checkpoint(run_dir: Path, role_name: str) -> bool:
    return role_checkpoint(run_dir, role_name).get("status") == "passed"


def update_role_checkpoint(
    run_dir: Path,
    role_name: str,
    status: str,
    *,
    output: str | None = None,
    error: str | None = None,
    repair_iteration: int = 0,
    reason: str | None = None,
) -> None:
    checkpoints = load_checkpoints(run_dir)
    roles = checkpoints.setdefault("roles", {})
    if not isinstance(roles, dict):
        roles = {}
        checkpoints["roles"] = roles

    previous = roles.get(role_name)
    previous_output = previous.get("output") if isinstance(previous, dict) else None
    entry: dict[str, Any] = {
        "status": status,
        "updated_at": now_iso(),
        "repair_iteration": repair_iteration,
    }
    if output is not None:
        entry["output"] = output
    elif previous_output:
        entry["previous_output"] = previous_output
    if error:
        entry["error"] = error
    if reason:
        entry["reason"] = reason
    roles[role_name] = entry
    write_checkpoints(run_dir, checkpoints)


def invalidate_role_checkpoint(
    run_dir: Path,
    role_name: str,
    *,
    repair_iteration: int,
    reason: str,
) -> None:
    current = role_checkpoint(run_dir, role_name)
    if current.get("status") != "passed":
        return
    update_role_checkpoint(
        run_dir,
        role_name,
        "needs_repair",
        repair_iteration=repair_iteration,
        reason=reason,
    )


def write_trace_notes(
    config: WorkflowConfig,
    trace_id: str | None,
    role_outputs: Iterable[tuple[str, str]],
) -> None:
    lines = [
        "# Trace Notes",
        "",
        f"- Workflow: CareerCtrl multi-agent workflow",
        f"- Trace ID: {trace_id or 'unavailable'}",
        f"- Model: {config.model}",
        f"- Reasoning effort: {config.reasoning_effort}",
        f"- Execution mode: {config.execution_mode}",
        f"- Codex sandbox mode: {config.codex_sandbox_mode}",
        f"- Codex MCP command: {' '.join(config.codex_command)}",
        "",
        "The Agents SDK records prompts, tool calls, MCP activity, handoffs, and agent spans",
        "through its tracing system when tracing is enabled for the environment.",
        "",
        "## Role Outputs",
    ]
    for role, output in role_outputs:
        summary = output.strip().replace("\n", " ")
        if len(summary) > 500:
            summary = summary[:497] + "..."
        lines.append(f"- {role}: {summary or 'No final output'}")
    (config.run_dir / "TRACE_NOTES.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def first_quality_gate_value(path: Path) -> str | None:
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        match = re.fullmatch(r"QUALITY_GATE:\s*(pass|fail)", stripped, flags=re.IGNORECASE)
        if match:
            return match.group(1).lower()
        return None
    return None


def validate_run_artifacts(run_dir: Path) -> ValidationResult:
    missing = [
        filename
        for filename in REQUIRED_ARTIFACTS
        if not (run_dir / filename).exists() or not (run_dir / filename).read_text(encoding="utf-8").strip()
    ]
    if missing:
        return ValidationResult(
            Status.FAILED_EXECUTION,
            "Missing required role artifacts: " + ", ".join(missing),
        )

    for filename in QUALITY_GATE_ARTIFACTS:
        gate = first_quality_gate_value(run_dir / filename)
        if gate is None:
            return ValidationResult(
                Status.FAILED_EXECUTION,
                f"{filename} is missing a QUALITY_GATE: pass/fail marker.",
            )
        if gate == "fail":
            return ValidationResult(
                Status.FAILED_QUALITY_GATE,
                f"{filename} reported QUALITY_GATE: fail.",
            )

    return ValidationResult(Status.PASSED, "All required artifacts and quality gates passed.")


def repair_roles_for(validation: ValidationResult) -> tuple[str, ...]:
    if validation.status == Status.FAILED_QUALITY_GATE:
        return REPAIR_ROLE_NAMES
    return tuple(role.name for role in ROLE_PROMPTS)


def append_self_correction_note(config: WorkflowConfig, validation: ValidationResult, roles: Sequence[str]) -> None:
    path = config.run_dir / "SELF_CORRECTION.md"
    if path.exists():
        content = path.read_text(encoding="utf-8").rstrip() + "\n\n"
    else:
        content = "# Self-Correction Log\n\n"
    content += "\n".join(
        [
            f"## Iteration {config.repair_iteration}",
            "",
            f"- Previous status: {validation.status.value}",
            f"- Previous failure: {validation.message}",
            f"- Roles reopened: {', '.join(roles)}",
            "",
        ]
    )
    path.write_text(content, encoding="utf-8")


def prepare_repair_iteration(config: WorkflowConfig, validation: ValidationResult) -> None:
    roles_to_reopen = repair_roles_for(validation)
    append_self_correction_note(config, validation, roles_to_reopen)
    for role_name in roles_to_reopen:
        invalidate_role_checkpoint(
            config.run_dir,
            role_name,
            repair_iteration=config.repair_iteration,
            reason=validation.message,
        )


def role_context(config: WorkflowConfig, role: RolePrompt) -> str:
    repair_block = ""
    if config.repair_iteration > 0:
        repair_block = f"""

Self-correction iteration:
{config.repair_iteration} of {config.max_repair_attempts}

Previous failure to fix:
{config.repair_context or "Previous validation or quality gate failed."}

Repair instruction:
Inspect the prior artifacts, repo diff, and failing report. If you own code changes,
fix the underlying issue before updating your artifact. Do not only restate the
failure unless this role is review-only.
""".rstrip()

    return f"""
Task:
{config.task}

Repository root:
{config.repo_root}

Run artifact directory:
{config.run_dir}

Execution mode:
{config.execution_mode} (Codex sandbox: {config.codex_sandbox_mode})

{MCP_TOOLING_NOTES}

Role instruction:
{role.run_message}

Required run artifact filenames:
{", ".join(REQUIRED_ARTIFACTS)}
{repair_block}
""".strip()


def build_model_settings(reasoning_effort: str):
    from agents import ModelSettings
    from openai.types.shared import Reasoning

    return ModelSettings(reasoning=Reasoning(effort=reasoning_effort), verbosity="medium")


def stringify_model_input(input_value: str | list[Any]) -> str:
    if isinstance(input_value, str):
        return input_value
    return json.dumps(input_value, indent=2, default=str)


def build_codex_exec_prompt(
    *,
    system_instructions: str | None,
    input_text: str,
    repo_root: Path,
    execution_mode: str = DEFAULT_EXECUTION_MODE,
    sandbox_mode: str = EXECUTION_MODE_SANDBOXES[DEFAULT_EXECUTION_MODE],
) -> str:
    return f"""
You are running as one role in the CareerCtrl multi-agent workflow.

Repository root:
{repo_root}

Execution mode:
{execution_mode} (Codex sandbox: {sandbox_mode})

{MCP_TOOLING_NOTES}

Role system instructions:
{system_instructions or "No additional role instructions provided."}

Task input:
{input_text}

Execution requirements:
- Use the repository files directly.
- Write required role artifacts to the run artifact directory named in the task input.
- In host execution mode, start local app servers and run browser-based E2E checks when needed.
- Do not create git commits, tags, or branches.
- Keep final output concise and list changed files or blockers.
""".strip()


def stream_log(config: WorkflowConfig, message: str) -> None:
    if config.stream_output:
        print(f"[workflow] {message}", file=sys.stderr, flush=True)


def stream_child_output(label: str, text: str) -> None:
    for line in text.splitlines(keepends=True):
        sys.stderr.write(f"[{label}] {line}")
        if not line.endswith("\n"):
            sys.stderr.write("\n")
    sys.stderr.flush()


async def read_process_stream(
    reader: asyncio.StreamReader,
    chunks: list[str],
    *,
    stream: bool,
    label: str,
) -> None:
    while True:
        chunk = await reader.readline()
        if not chunk:
            return
        text = chunk.decode("utf-8", errors="replace")
        chunks.append(text)
        if stream:
            stream_child_output(label, text)


async def run_codex_exec(
    prompt: str,
    repo_root: Path,
    output_file: Path,
    *,
    stream: bool = False,
    label: str | None = None,
    sandbox_mode: str = EXECUTION_MODE_SANDBOXES[DEFAULT_EXECUTION_MODE],
) -> str:
    command = shutil.which("codex") or "codex"
    process = await asyncio.create_subprocess_exec(
        command,
        "exec",
        "--cd",
        str(repo_root),
        "--sandbox",
        sandbox_mode,
        "--config",
        'approval_policy="never"',
        "--output-last-message",
        str(output_file),
        "-",
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    if not stream:
        stdout, stderr = await process.communicate(prompt.encode("utf-8"))
    else:
        if process.stdin is None or process.stdout is None or process.stderr is None:
            raise WorkflowError("codex exec did not expose expected stdin/stdout/stderr streams.")
        process.stdin.write(prompt.encode("utf-8"))
        await process.stdin.drain()
        process.stdin.close()
        try:
            await process.stdin.wait_closed()
        except (BrokenPipeError, ConnectionResetError):
            pass

        stream_label = label or "codex"
        stdout_chunks: list[str] = []
        stderr_chunks: list[str] = []
        await asyncio.gather(
            read_process_stream(process.stdout, stdout_chunks, stream=True, label=stream_label),
            read_process_stream(process.stderr, stderr_chunks, stream=True, label=stream_label),
        )
        await process.wait()
        stdout = "".join(stdout_chunks).encode("utf-8")
        stderr = "".join(stderr_chunks).encode("utf-8")

    if process.returncode != 0:
        details = stderr.decode("utf-8", errors="replace") or stdout.decode("utf-8", errors="replace")
        raise WorkflowError(f"codex exec failed with exit code {process.returncode}: {details.strip()}")

    if output_file.exists() and output_file.read_text(encoding="utf-8").strip():
        return output_file.read_text(encoding="utf-8").strip()

    return stdout.decode("utf-8", errors="replace").strip()


from agents.models.interface import Model


class CodexExecModel(Model):
    def __init__(
        self,
        repo_root: Path,
        executor: Callable[[str, Path, Path], Awaitable[str]] = run_codex_exec,
        execution_mode: str = DEFAULT_EXECUTION_MODE,
        sandbox_mode: str = EXECUTION_MODE_SANDBOXES[DEFAULT_EXECUTION_MODE],
    ) -> None:
        self.repo_root = repo_root
        self.executor = executor
        self.execution_mode = execution_mode
        self.sandbox_mode = sandbox_mode

    async def get_response(
        self,
        system_instructions: str | None,
        input: str | list[Any],
        model_settings: Any,
        tools: list[Any],
        output_schema: Any,
        handoffs: list[Any],
        tracing: Any,
        *,
        previous_response_id: str | None,
        conversation_id: str | None,
        prompt: Any,
    ):
        from agents.items import ModelResponse
        from agents.usage import Usage
        from openai.types.responses import ResponseOutputMessage, ResponseOutputText

        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            delete=False,
            prefix="careerctrl-codex-role-",
            suffix=".txt",
        ) as handle:
            output_path = Path(handle.name)

        try:
            role_prompt = build_codex_exec_prompt(
                system_instructions=system_instructions,
                input_text=stringify_model_input(input),
                repo_root=self.repo_root,
                execution_mode=self.execution_mode,
                sandbox_mode=self.sandbox_mode,
            )
            output_text = await self.executor(role_prompt, self.repo_root, output_path)
        finally:
            try:
                output_path.unlink(missing_ok=True)
            except OSError:
                pass

        message = ResponseOutputMessage(
            id=f"codex_exec_{datetime.now(timezone.utc).timestamp()}",
            content=[
                ResponseOutputText(
                    annotations=[],
                    text=output_text,
                    type="output_text",
                )
            ],
            role="assistant",
            status="completed",
            type="message",
        )

        return ModelResponse(
            output=[message],
            usage=Usage(requests=1),
            response_id=None,
        )

    async def stream_response(
        self,
        system_instructions: str | None,
        input: str | list[Any],
        model_settings: Any,
        tools: list[Any],
        output_schema: Any,
        handoffs: list[Any],
        tracing: Any,
        *,
        previous_response_id: str | None,
        conversation_id: str | None,
        prompt: Any,
    ) -> AsyncIterator[Any]:
        raise NotImplementedError("CodexExecModel does not support streaming.")


def configure_agents_model_provider(config: WorkflowConfig) -> None:
    if not config.model_provider:
        return

    from openai import AsyncOpenAI
    from agents import set_default_openai_client, set_tracing_disabled

    client = AsyncOpenAI(
        base_url=config.model_provider.base_url,
        api_key=config.model_provider.api_key,
        default_headers=config.model_provider.headers or None,
    )
    set_default_openai_client(client, use_for_tracing=False)
    set_tracing_disabled(True)


def build_agents(mcp_servers: Sequence[Any], config: WorkflowConfig):
    from agents import Agent
    from agents.extensions.handoff_prompt import RECOMMENDED_PROMPT_PREFIX

    model_settings = build_model_settings(config.reasoning_effort)
    agent_mcp_servers = list(mcp_servers)

    def make_agent(role: RolePrompt, handoffs=None):
        return Agent(
            name=role.name,
            handoff_description=role.handoff_description,
            instructions=RECOMMENDED_PROMPT_PREFIX + role.instructions,
            model=config.model,
            model_settings=model_settings,
            mcp_servers=agent_mcp_servers,
            handoffs=handoffs or [],
        )

    downstream = [make_agent(role) for role in ROLE_PROMPTS[1:]]
    pm = make_agent(ROLE_PROMPTS[0], handoffs=downstream)
    return [pm, *downstream]


def codex_executor_for(config: WorkflowConfig, role_name: str) -> Callable[[str, Path, Path], Awaitable[str]]:
    async def executor(prompt: str, repo_root: Path, output_file: Path) -> str:
        return await run_codex_exec(
            prompt,
            repo_root,
            output_file,
            stream=config.stream_output,
            label=role_name,
            sandbox_mode=config.codex_sandbox_mode,
        )

    return executor


def build_codex_exec_agents(config: WorkflowConfig):
    from agents import Agent
    from agents.extensions.handoff_prompt import RECOMMENDED_PROMPT_PREFIX

    return [
        Agent(
            name=role.name,
            handoff_description=role.handoff_description,
            instructions=RECOMMENDED_PROMPT_PREFIX + role.instructions,
            model=CodexExecModel(
                config.repo_root,
                executor=codex_executor_for(config, role.name),
                execution_mode=config.execution_mode,
                sandbox_mode=config.codex_sandbox_mode,
            ),
            model_settings=build_model_settings(config.reasoning_effort),
        )
        for role in ROLE_PROMPTS
    ]


def workflow_role_stages(parallel_implementation: bool) -> tuple[tuple[str, ...], ...]:
    if not parallel_implementation:
        return tuple((role.name,) for role in ROLE_PROMPTS)

    return (
        ("product_manager",),
        ("architect",),
        ("ui_ux_designer",),
        ("frontend_developer", "backend_developer"),
        ("security_reviewer",),
        ("tester",),
    )


async def run_role(
    runner,
    agent,
    role: RolePrompt,
    config: WorkflowConfig,
    run_config,
    checkpoint_lock: asyncio.Lock,
) -> tuple[str, str]:
    stream_log(config, f"starting {role.name}")
    async with checkpoint_lock:
        update_role_checkpoint(
            config.run_dir,
            role.name,
            "running",
            repair_iteration=config.repair_iteration,
            reason=config.repair_context,
        )
    try:
        result = await runner.run(
            agent,
            role_context(config, role),
            max_turns=config.max_turns,
            run_config=run_config,
        )
    except Exception as exc:
        async with checkpoint_lock:
            update_role_checkpoint(
                config.run_dir,
                role.name,
                "failed",
                error=str(exc),
                repair_iteration=config.repair_iteration,
                reason=config.repair_context,
            )
        stream_log(config, f"failed {role.name}: {exc}")
        raise

    output = getattr(result, "final_output", "")
    async with checkpoint_lock:
        update_role_checkpoint(
            config.run_dir,
            role.name,
            "passed",
            output=output,
            repair_iteration=config.repair_iteration,
        )
    stream_log(config, f"finished {role.name}")
    return role.name, output


async def run_role_stages(runner, roles: Sequence[RolePrompt], agents: Sequence[Any], config: WorkflowConfig, run_config) -> list[tuple[str, str]]:
    pairs = {role.name: (role, agent) for role, agent in zip(roles, agents, strict=True)}
    role_outputs: list[tuple[str, str]] = []
    checkpoint_lock = asyncio.Lock()

    for stage in workflow_role_stages(config.parallel_implementation):
        stage_tasks = []
        for role_name in stage:
            if role_has_passed_checkpoint(config.run_dir, role_name):
                checkpoint = role_checkpoint(config.run_dir, role_name)
                output = str(checkpoint.get("output") or checkpoint.get("previous_output") or "")
                role_outputs.append((role_name, f"Skipped; checkpoint already passed. {output}".strip()))
                stream_log(config, f"skipping {role_name}; checkpoint already passed")
                continue
            stage_tasks.append(
                run_role(
                    runner,
                    pairs[role_name][1],
                    pairs[role_name][0],
                    config,
                    run_config,
                    checkpoint_lock,
                )
            )
        if not stage_tasks:
            continue
        if len(stage_tasks) == 1:
            role_outputs.append(await stage_tasks[0])
        else:
            stream_log(config, "starting parallel stage: " + ", ".join(stage))
            results = await asyncio.gather(*stage_tasks, return_exceptions=True)
            for result in results:
                if isinstance(result, Exception):
                    raise result
                role_outputs.append(result)
            stream_log(config, "finished parallel stage: " + ", ".join(stage))

    return role_outputs


async def run_agent_sequence(config: WorkflowConfig) -> None:
    try:
        from agents import RunConfig, Runner, flush_traces, set_tracing_disabled, trace
        from agents.mcp import MCPServerStdio
    except ImportError as exc:
        raise WorkflowError(
            "Install Python agent dependencies with: python -m pip install -r requirements-agents.txt"
        ) from exc

    role_outputs: list[tuple[str, str]] = []
    trace_id: str | None = None

    try:
        if config.model_provider:
            set_tracing_disabled(True)
            agents = build_codex_exec_agents(config)
            run_config = RunConfig(
                model=None,
                model_settings=build_model_settings(config.reasoning_effort),
                workflow_name="CareerCtrl multi-agent workflow",
            )

            role_outputs.extend(await run_role_stages(Runner, ROLE_PROMPTS, agents, config, run_config))
            return

        command = config.codex_command[0]
        args = list(config.codex_command[1:])
        configure_agents_model_provider(config)
        async with AsyncExitStack() as stack:
            codex_mcp_server = await stack.enter_async_context(
                MCPServerStdio(
                    name="Codex CLI",
                    params={"command": command, "args": args, "cwd": str(config.repo_root)},
                    client_session_timeout_seconds=360000,
                )
            )
            mcp_servers = [codex_mcp_server]
            for companion in config.companion_mcp_servers:
                if not shutil.which(companion.command):
                    stream_log(
                        config,
                        f"skipping {companion.name} MCP; command not found: {companion.command}",
                    )
                    continue
                stream_log(config, f"starting {companion.name} MCP")
                mcp_servers.append(
                    await stack.enter_async_context(
                        MCPServerStdio(
                            name=companion.name,
                            params={
                                "command": companion.command,
                                "args": list(companion.args),
                                "cwd": str(config.repo_root),
                            },
                            client_session_timeout_seconds=360000,
                        )
                    )
                )

            agents = build_agents(mcp_servers, config)
            run_config = RunConfig(
                model=config.model,
                model_settings=build_model_settings(config.reasoning_effort),
                workflow_name="CareerCtrl multi-agent workflow",
            )

            with trace(
                "CareerCtrl multi-agent workflow",
                group_id=config.run_dir.name,
                metadata={"repo_root": str(config.repo_root), "run_dir": str(config.run_dir)},
            ) as workflow_trace:
                trace_id = getattr(workflow_trace, "trace_id", None)
                role_outputs.extend(await run_role_stages(Runner, ROLE_PROMPTS, agents, config, run_config))
    except WorkflowError:
        raise
    except Exception as exc:
        raise WorkflowError(format_workflow_exception(exc)) from exc
    finally:
        try:
            flush_traces()
        except Exception:
            pass
        write_trace_notes(config, trace_id, role_outputs)


async def execute(args: argparse.Namespace) -> tuple[Status, Path | None, str | None]:
    base_config = build_config(args)
    write_initial_artifacts(base_config)

    validation: ValidationResult | None = None
    for repair_iteration in range(base_config.max_repair_attempts + 1):
        config = replace(
            base_config,
            repair_iteration=repair_iteration,
            repair_context=validation.message if validation else None,
        )
        if validation is not None:
            stream_log(
                config,
                (
                    f"starting self-correction iteration {repair_iteration}/"
                    f"{config.max_repair_attempts}: {validation.message}"
                ),
            )
            prepare_repair_iteration(config, validation)

        await run_agent_sequence(config)
        validation = validate_run_artifacts(config.run_dir)
        write_metadata(
            config,
            validation.status,
            None if validation.status == Status.PASSED else validation.message,
        )
        if validation.status == Status.PASSED:
            return (validation.status, config.run_dir, None)
        if repair_iteration >= config.max_repair_attempts:
            return (validation.status, config.run_dir, validation.message)

        stream_log(config, f"validation failed; scheduling repair: {validation.message}")

    assert validation is not None
    return (validation.status, base_config.run_dir, validation.message)


def emit(status: Status, run_dir: Path | None = None, error: str | None = None) -> None:
    payload: dict[str, object] = {"status": status.value}
    if run_dir:
        payload["run_dir"] = str(run_dir)
    if error:
        payload["error"] = error
    print(json.dumps(payload, indent=2))


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        status, run_dir, error = asyncio.run(execute(args))
    except WorkflowError as exc:
        emit(Status.FAILED_EXECUTION, error=str(exc))
        return 1

    emit(status, run_dir=run_dir, error=error)
    return 0 if status == Status.PASSED else 1


if __name__ == "__main__":
    sys.exit(main())
