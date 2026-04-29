import json
import subprocess
import sys
from pathlib import Path

import pytest


def test_cli_rejects_missing_task(monkeypatch, tmp_path, capsys):
    from tools.agents import run_workflow

    monkeypatch.setenv("OPENAI_API_KEY", "test-key")

    exit_code = run_workflow.main(["--repo-root", str(tmp_path)])

    assert exit_code == 1
    payload = json.loads(capsys.readouterr().out)
    assert payload["status"] == "failed_execution"
    assert "task" in payload["error"].lower()


def test_documented_script_entrypoint_is_importable():
    repo_root = Path(__file__).resolve().parents[2]

    result = subprocess.run(
        [sys.executable, str(repo_root / "tools/agents/run_workflow.py"), "--help"],
        cwd=repo_root,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 0
    assert "--task" in result.stdout


def test_agent_role_names_are_function_call_safe():
    from tools.agents.prompts import ROLE_PROMPTS

    assert all(role.name.replace("_", "").isalnum() for role in ROLE_PROMPTS)


def test_cli_rejects_missing_openai_key(monkeypatch, tmp_path, capsys):
    from tools.agents import run_workflow

    (tmp_path / ".git").mkdir()
    (tmp_path / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))

    exit_code = run_workflow.main(
        ["--repo-root", str(tmp_path), "--task", "Add a small feature"]
    )

    assert exit_code == 1
    payload = json.loads(capsys.readouterr().out)
    assert payload["status"] == "failed_execution"
    assert "OPENAI_API_KEY" in payload["error"]


def test_cli_rejects_jwt_openai_token(monkeypatch, tmp_path, capsys):
    from tools.agents import run_workflow

    (tmp_path / ".git").mkdir()
    (tmp_path / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "eyJraWQiOiJnot-a-platform-key")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))

    exit_code = run_workflow.main(
        ["--repo-root", str(tmp_path), "--task", "Add a small feature"]
    )

    assert exit_code == 1
    payload = json.loads(capsys.readouterr().out)
    assert payload["status"] == "failed_execution"
    assert "JWT" in payload["error"]
    assert "sk-" in payload["error"]


def test_codex_provider_config_allows_jwt_routed_key(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    codex_home = tmp_path / ".codex"
    codex_home.mkdir()
    (codex_home / "config.toml").write_text(
        """
model_provider = "oca"
model = "gpt-5.3-codex"
profile = "gpt-5-3-codex"

[model_providers.oca]
base_url = "https://oca.example.test/v1"
name = "Oracle Code Assist"
wire_api = "responses"
http_headers = { "client" = "codex-cli", "client-version" = "0" }

[profiles.gpt-5-3-codex]
model = "gpt-5.5"
model_provider = "oca"
""".strip(),
        encoding="utf-8",
    )
    (codex_home / "auth.json").write_text(
        json.dumps({"OPENAI_API_KEY": "eyJrouted-token"}),
        encoding="utf-8",
    )
    monkeypatch.setenv("CODEX_HOME", str(codex_home))
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("AGENTS_MODEL", raising=False)

    config = run_workflow.build_config(
        run_workflow.parse_args(["--repo-root", str(repo_root), "--task", "Use routed Codex auth"])
    )

    assert config.model == "gpt-5.5"
    assert config.model_provider.name == "oca"
    assert config.model_provider.base_url == "https://oca.example.test/v1"
    assert config.model_provider.api_key == "eyJrouted-token"
    assert config.model_provider.headers == {"client": "codex-cli", "client-version": "0"}


def test_codex_routed_key_wins_over_direct_openai_key_by_default(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    codex_home = tmp_path / ".codex"
    codex_home.mkdir()
    (codex_home / "config.toml").write_text(
        """
model_provider = "oca"

[model_providers.oca]
base_url = "https://oca.example.test/v1"
name = "Oracle Code Assist"
wire_api = "responses"
""".strip(),
        encoding="utf-8",
    )
    (codex_home / "auth.json").write_text(
        json.dumps({"OPENAI_API_KEY": "eyJrouted-token"}),
        encoding="utf-8",
    )
    monkeypatch.setenv("CODEX_HOME", str(codex_home))
    monkeypatch.setenv("OPENAI_API_KEY", "sk-proj-real-platform-key")
    monkeypatch.delenv("AGENTS_USE_CODEX_PROVIDER", raising=False)
    monkeypatch.delenv("AGENTS_USE_PLATFORM_OPENAI", raising=False)

    config = run_workflow.build_config(
        run_workflow.parse_args(["--repo-root", str(repo_root), "--task", "Use platform auth"])
    )

    assert config.model_provider is not None
    assert config.model_provider.api_key == "eyJrouted-token"
    assert config.model_provider.base_url == "https://oca.example.test/v1"


def test_platform_openai_can_opt_out_of_codex_provider(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    codex_home = tmp_path / ".codex"
    codex_home.mkdir()
    (codex_home / "config.toml").write_text(
        """
model_provider = "oca"

[model_providers.oca]
base_url = "https://oca.example.test/v1"
wire_api = "responses"
""".strip(),
        encoding="utf-8",
    )
    monkeypatch.setenv("CODEX_HOME", str(codex_home))
    monkeypatch.setenv("OPENAI_API_KEY", "sk-proj-real-platform-key")
    monkeypatch.setenv("AGENTS_USE_PLATFORM_OPENAI", "1")

    config = run_workflow.build_config(
        run_workflow.parse_args(["--repo-root", str(repo_root), "--task", "Use platform provider"])
    )

    assert config.model_provider is None


def test_metadata_does_not_write_routed_provider_secret(tmp_path):
    from tools.agents import run_workflow

    config = run_workflow.WorkflowConfig(
        repo_root=tmp_path,
        run_dir=tmp_path,
        task="Task",
        model="gpt-5.5",
        reasoning_effort="xhigh",
        max_turns=1,
        codex_command=("codex", "mcp-server"),
        model_provider=run_workflow.ModelProviderConfig(
            name="oca",
            base_url="https://oca.example.test/v1",
            api_key="eyJsecret",
            headers={"client": "codex-cli", "authorization": "sensitive"},
            wire_api="responses",
            source="codex_config",
        ),
    )

    metadata = run_workflow.metadata_for(config, run_workflow.Status.FAILED_EXECUTION)

    assert "eyJsecret" not in json.dumps(metadata)
    assert metadata["model_provider"] == {
        "name": "oca",
        "base_url": "https://oca.example.test/v1",
        "headers": ["authorization", "client"],
        "wire_api": "responses",
        "source": "codex_config",
    }


def test_codex_exec_prompt_includes_role_context(tmp_path):
    from tools.agents import run_workflow

    prompt = run_workflow.build_codex_exec_prompt(
        system_instructions="You are the Backend Developer.",
        input_text="Create BACKEND.md.",
        repo_root=tmp_path,
    )

    assert "You are the Backend Developer." in prompt
    assert "Create BACKEND.md." in prompt
    assert str(tmp_path) in prompt
    assert "Code Review Graph MCP" in prompt
    assert "Playwright MCP" in prompt


def test_codex_exec_model_wraps_cli_output_as_model_response(tmp_path):
    from tools.agents import run_workflow

    calls = []

    async def fake_executor(prompt, repo_root, output_file):
        calls.append((prompt, repo_root, output_file))
        return "Role artifact written."

    model = run_workflow.CodexExecModel(
        repo_root=tmp_path,
        executor=fake_executor,
    )

    async def exercise():
        from agents.model_settings import ModelSettings
        from agents.models.interface import ModelTracing

        return await model.get_response(
            system_instructions="System",
            input="Input",
            model_settings=ModelSettings(),
            tools=[],
            output_schema=None,
            handoffs=[],
            tracing=ModelTracing.DISABLED,
            previous_response_id=None,
            conversation_id=None,
            prompt=None,
        )

    import asyncio

    response = asyncio.run(exercise())

    assert calls
    assert response.usage.requests == 1
    assert response.output[0].content[0].text == "Role artifact written."


def test_codex_exec_streams_child_output_to_stderr(monkeypatch, tmp_path, capsys):
    from tools.agents import run_workflow

    fake_codex = tmp_path / "codex"
    fake_codex.write_text(
        "#!/bin/sh\n"
        "while IFS= read -r _line; do :; done\n"
        "echo stdout-line\n"
        "echo stderr-line >&2\n",
        encoding="utf-8",
    )
    fake_codex.chmod(0o755)
    monkeypatch.setattr(run_workflow.shutil, "which", lambda name: str(fake_codex) if name == "codex" else None)

    import asyncio

    output = asyncio.run(
        run_workflow.run_codex_exec(
            "prompt",
            tmp_path,
            tmp_path / "last-message.txt",
            stream=True,
            label="tester",
        )
    )

    captured = capsys.readouterr()
    assert output == "stdout-line"
    assert "[tester] stdout-line" in captured.err
    assert "[tester] stderr-line" in captured.err


def test_codex_exec_uses_configured_host_sandbox(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    fake_codex = tmp_path / "codex"
    args_file = tmp_path / "args.txt"
    fake_codex.write_text(
        "#!/bin/sh\n"
        f"printf '%s\\n' \"$@\" > {args_file}\n"
        "while IFS= read -r _line; do :; done\n"
        "echo ok\n",
        encoding="utf-8",
    )
    fake_codex.chmod(0o755)
    monkeypatch.setattr(run_workflow.shutil, "which", lambda name: str(fake_codex) if name == "codex" else None)

    import asyncio

    output = asyncio.run(
        run_workflow.run_codex_exec(
            "prompt",
            tmp_path,
            tmp_path / "last-message.txt",
            sandbox_mode="danger-full-access",
        )
    )

    args = args_file.read_text(encoding="utf-8").splitlines()
    assert output == "ok"
    assert args[args.index("--sandbox") + 1] == "danger-full-access"
    assert "--config" in args
    assert 'approval_policy="never"' in args


def test_codex_exec_model_is_agents_sdk_model(tmp_path):
    from agents.models.interface import Model
    from tools.agents import run_workflow

    assert isinstance(run_workflow.CodexExecModel(repo_root=tmp_path), Model)


def test_codex_exec_agents_are_constructible(tmp_path):
    from tools.agents import run_workflow

    config = run_workflow.WorkflowConfig(
        repo_root=tmp_path,
        run_dir=tmp_path,
        task="Task",
        model="gpt-5.5",
        reasoning_effort="xhigh",
        max_turns=1,
        codex_command=("codex", "mcp-server"),
        model_provider=run_workflow.ModelProviderConfig(
            name="oca",
            base_url="https://oca.example.test/v1",
            api_key="eyJsecret",
            headers={},
            wire_api="responses",
            source="codex_config",
        ),
    )

    agents = run_workflow.build_codex_exec_agents(config)

    assert len(agents) == len(run_workflow.ROLE_PROMPTS)


def test_codex_provider_run_config_does_not_override_agent_model(monkeypatch, tmp_path):
    from agents import Runner
    from tools.agents import run_workflow

    config = run_workflow.WorkflowConfig(
        repo_root=tmp_path,
        run_dir=tmp_path,
        task="Task",
        model="gpt-5.5",
        reasoning_effort="xhigh",
        max_turns=1,
        codex_command=("codex", "mcp-server"),
        model_provider=run_workflow.ModelProviderConfig(
            name="oca",
            base_url="https://oca.example.test/v1",
            api_key="eyJsecret",
            headers={},
            wire_api="responses",
            source="codex_config",
        ),
    )
    calls = []

    async def fake_run(agent, input, max_turns, run_config):
        calls.append((agent.model, run_config.model))

        class Result:
            final_output = "ok"

        return Result()

    monkeypatch.setattr(Runner, "run", staticmethod(fake_run))

    import asyncio

    asyncio.run(run_workflow.run_agent_sequence(config))

    assert calls
    assert all(isinstance(agent_model, run_workflow.CodexExecModel) for agent_model, _ in calls)
    assert all(run_model is None for _, run_model in calls)


def test_implementation_roles_run_in_parallel_by_default(monkeypatch, tmp_path):
    from agents import Runner
    from tools.agents import run_workflow

    config = run_workflow.WorkflowConfig(
        repo_root=tmp_path,
        run_dir=tmp_path,
        task="Task",
        model="gpt-5.5",
        reasoning_effort="xhigh",
        max_turns=1,
        codex_command=("codex", "mcp-server"),
        model_provider=run_workflow.ModelProviderConfig(
            name="oca",
            base_url="https://oca.example.test/v1",
            api_key="eyJsecret",
            headers={},
            wire_api="responses",
            source="codex_config",
        ),
    )
    events = []

    async def fake_run(agent, input, max_turns, run_config):
        loop = __import__("asyncio").get_running_loop()
        events.append(("start", agent.name, loop.time()))
        if agent.name in {"frontend_developer", "backend_developer"}:
            await __import__("asyncio").sleep(0.05)
        events.append(("end", agent.name, loop.time()))

        class Result:
            final_output = "ok"

        return Result()

    monkeypatch.setattr(Runner, "run", staticmethod(fake_run))

    import asyncio

    asyncio.run(run_workflow.run_agent_sequence(config))

    times = {(kind, name): timestamp for kind, name, timestamp in events}
    assert times[("start", "frontend_developer")] < times[("end", "backend_developer")]
    assert times[("start", "backend_developer")] < times[("end", "frontend_developer")]


def test_parallel_implementation_can_be_disabled(monkeypatch, tmp_path):
    from agents import Runner
    from tools.agents import run_workflow

    config = run_workflow.WorkflowConfig(
        repo_root=tmp_path,
        run_dir=tmp_path,
        task="Task",
        model="gpt-5.5",
        reasoning_effort="xhigh",
        max_turns=1,
        codex_command=("codex", "mcp-server"),
        model_provider=run_workflow.ModelProviderConfig(
            name="oca",
            base_url="https://oca.example.test/v1",
            api_key="eyJsecret",
            headers={},
            wire_api="responses",
            source="codex_config",
        ),
        parallel_implementation=False,
    )
    order = []

    async def fake_run(agent, input, max_turns, run_config):
        order.append(agent.name)

        class Result:
            final_output = "ok"

        return Result()

    monkeypatch.setattr(Runner, "run", staticmethod(fake_run))

    import asyncio

    asyncio.run(run_workflow.run_agent_sequence(config))

    assert order == [role.name for role in run_workflow.ROLE_PROMPTS]


def test_cli_flags_control_streaming_and_parallelism(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))

    config = run_workflow.build_config(
        run_workflow.parse_args(
            [
                "--repo-root",
                str(repo_root),
                "--task",
                "Exercise flags",
                "--stream",
                "--no-parallel",
            ]
        )
    )

    assert config.stream_output is True
    assert config.parallel_implementation is False


def test_companion_mcp_servers_are_enabled_by_default(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))
    monkeypatch.delenv("AGENTS_COMPANION_MCP", raising=False)

    config = run_workflow.build_config(
        run_workflow.parse_args(["--repo-root", str(repo_root), "--task", "Exercise MCP defaults"])
    )
    metadata = run_workflow.metadata_for(config, run_workflow.Status.FAILED_EXECUTION)

    assert [server.name for server in config.companion_mcp_servers] == [
        "Code Review Graph",
        "Playwright MCP",
    ]
    assert metadata["companion_mcp_servers"][0]["command"] == "code-review-graph"
    assert metadata["companion_mcp_servers"][1]["args"] == ["-y", "@playwright/mcp@latest"]


def test_companion_mcp_servers_can_be_disabled(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))

    config = run_workflow.build_config(
        run_workflow.parse_args(
            [
                "--repo-root",
                str(repo_root),
                "--task",
                "Exercise MCP opt out",
                "--no-companion-mcp",
            ]
        )
    )

    assert config.companion_mcp_servers == ()


def test_streaming_is_default_and_can_be_disabled(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))
    monkeypatch.delenv("AGENTS_STREAM", raising=False)

    default_config = run_workflow.build_config(
        run_workflow.parse_args(
            ["--repo-root", str(repo_root), "--task", "Exercise streaming defaults"]
        )
    )
    disabled_config = run_workflow.build_config(
        run_workflow.parse_args(
            [
                "--repo-root",
                str(repo_root),
                "--task",
                "Exercise streaming defaults",
                "--no-stream",
            ]
        )
    )

    assert default_config.stream_output is True
    assert disabled_config.stream_output is False


def test_host_execution_is_default_for_browser_e2e(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))
    monkeypatch.setattr(run_workflow.shutil, "which", lambda name: "/usr/local/bin/codex" if name == "codex" else None)

    config = run_workflow.build_config(
        run_workflow.parse_args(
            ["--repo-root", str(repo_root), "--task", "Exercise host execution"]
        )
    )

    assert config.execution_mode == "host"
    assert config.codex_sandbox_mode == "danger-full-access"
    assert 'sandbox_mode="danger-full-access"' in config.codex_command


def test_sandboxed_execution_can_be_requested(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))
    monkeypatch.setattr(run_workflow.shutil, "which", lambda name: "/usr/local/bin/codex" if name == "codex" else None)

    config = run_workflow.build_config(
        run_workflow.parse_args(
            [
                "--repo-root",
                str(repo_root),
                "--task",
                "Exercise sandboxed execution",
                "--sandboxed-execution",
            ]
        )
    )

    assert config.execution_mode == "sandbox"
    assert config.codex_sandbox_mode == "workspace-write"
    assert 'sandbox_mode="workspace-write"' in config.codex_command


def test_build_config_can_resume_existing_run_without_task(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    run_dir = repo_root / ".agent-runs" / "20260429T071317Z-existing"
    run_dir.mkdir(parents=True)
    (run_dir / "TASK.md").write_text("Resume this exact task\n", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))

    config = run_workflow.build_config(
        run_workflow.parse_args(["--repo-root", str(repo_root), "--resume-run", str(run_dir)])
    )

    assert config.run_dir == run_dir
    assert config.task == "Resume this exact task"
    assert config.resuming is True


def test_resume_latest_uses_newest_existing_run(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    old_run = repo_root / ".agent-runs" / "20260429T071300Z-old"
    new_run = repo_root / ".agent-runs" / "20260429T071400Z-new"
    old_run.mkdir(parents=True)
    new_run.mkdir(parents=True)
    (old_run / "TASK.md").write_text("Old task\n", encoding="utf-8")
    (new_run / "TASK.md").write_text("New task\n", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))

    config = run_workflow.build_config(
        run_workflow.parse_args(["--repo-root", str(repo_root), "--resume-latest"])
    )

    assert config.run_dir == new_run
    assert config.task == "New task"
    assert config.resuming is True


def test_resume_skips_only_explicit_passed_checkpoints(monkeypatch, tmp_path):
    from agents import Runner
    from tools.agents import run_workflow

    run_dir = tmp_path / ".agent-runs" / "run"
    run_dir.mkdir(parents=True)
    (run_dir / "ARCHITECTURE_REVIEW.md").write_text(
        "Artifact alone is not an explicit pass\n",
        encoding="utf-8",
    )
    (run_dir / run_workflow.CHECKPOINTS_FILE).write_text(
        json.dumps(
            {
                "roles": {
                    "product_manager": {
                        "status": "passed",
                        "updated_at": "2026-04-29T00:00:00+00:00",
                        "output": "pm complete",
                    },
                    "frontend_developer": {
                        "status": "failed",
                        "updated_at": "2026-04-29T00:00:01+00:00",
                        "error": "interrupted",
                    },
                }
            }
        ),
        encoding="utf-8",
    )
    config = run_workflow.WorkflowConfig(
        repo_root=tmp_path,
        run_dir=run_dir,
        task="Task",
        model="gpt-5.5",
        reasoning_effort="xhigh",
        max_turns=1,
        codex_command=("codex", "mcp-server"),
        model_provider=run_workflow.ModelProviderConfig(
            name="oca",
            base_url="https://oca.example.test/v1",
            api_key="eyJsecret",
            headers={},
            wire_api="responses",
            source="codex_config",
        ),
        resuming=True,
    )
    calls = []

    async def fake_run(agent, input, max_turns, run_config):
        calls.append(agent.name)

        class Result:
            final_output = f"{agent.name} complete"

        return Result()

    monkeypatch.setattr(Runner, "run", staticmethod(fake_run))

    import asyncio

    asyncio.run(run_workflow.run_agent_sequence(config))

    assert "product_manager" not in calls
    assert "architect" in calls
    assert "frontend_developer" in calls
    checkpoints = json.loads((run_dir / run_workflow.CHECKPOINTS_FILE).read_text(encoding="utf-8"))
    assert checkpoints["roles"]["product_manager"]["output"] == "pm complete"
    assert checkpoints["roles"]["architect"]["status"] == "passed"
    assert checkpoints["roles"]["frontend_developer"]["status"] == "passed"


def test_role_failure_is_checkpointed_for_resume(monkeypatch, tmp_path):
    from agents import Runner
    from tools.agents import run_workflow

    run_dir = tmp_path / ".agent-runs" / "run"
    run_dir.mkdir(parents=True)
    config = run_workflow.WorkflowConfig(
        repo_root=tmp_path,
        run_dir=run_dir,
        task="Task",
        model="gpt-5.5",
        reasoning_effort="xhigh",
        max_turns=1,
        codex_command=("codex", "mcp-server"),
        model_provider=run_workflow.ModelProviderConfig(
            name="oca",
            base_url="https://oca.example.test/v1",
            api_key="eyJsecret",
            headers={},
            wire_api="responses",
            source="codex_config",
        ),
    )

    async def fake_run(agent, input, max_turns, run_config):
        if agent.name == "architect":
            raise RuntimeError("architect boom")

        class Result:
            final_output = f"{agent.name} complete"

        return Result()

    monkeypatch.setattr(Runner, "run", staticmethod(fake_run))

    import asyncio

    with pytest.raises(run_workflow.WorkflowError):
        asyncio.run(run_workflow.run_agent_sequence(config))

    checkpoints = json.loads((run_dir / run_workflow.CHECKPOINTS_FILE).read_text(encoding="utf-8"))
    assert checkpoints["roles"]["product_manager"]["status"] == "passed"
    assert checkpoints["roles"]["architect"]["status"] == "failed"
    assert "architect boom" in checkpoints["roles"]["architect"]["error"]


def test_execute_self_corrects_until_quality_gates_pass(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))
    calls = []

    async def fake_run_agent_sequence(config):
        calls.append(config.repair_iteration)
        for filename in run_workflow.REQUIRED_ARTIFACTS:
            if filename == "SECURITY_REVIEW.md":
                content = "QUALITY_GATE: pass\n"
            elif filename == "QA_REPORT.md":
                content = (
                    "QUALITY_GATE: fail\n\nBuild failed\n"
                    if config.repair_iteration == 0
                    else "QUALITY_GATE: pass\n\nBuild passed\n"
                )
            else:
                content = "ok\n"
            (config.run_dir / filename).write_text(content, encoding="utf-8")

    monkeypatch.setattr(run_workflow, "run_agent_sequence", fake_run_agent_sequence)

    import asyncio

    status, run_dir, error = asyncio.run(
        run_workflow.execute(
            run_workflow.parse_args(
                [
                    "--repo-root",
                    str(repo_root),
                    "--task",
                    "Exercise self correction",
                    "--max-repair-attempts",
                    "2",
                ]
            )
        )
    )

    assert status == run_workflow.Status.PASSED
    assert error is None
    assert calls == [0, 1]
    metadata = json.loads((run_dir / "run_metadata.json").read_text(encoding="utf-8"))
    assert metadata["status"] == "passed"
    assert metadata["repair_iteration"] == 1
    assert metadata["max_repair_attempts"] == 2


def test_execute_stops_self_correction_after_limit(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / ".codex"))
    calls = []

    async def fake_run_agent_sequence(config):
        calls.append(config.repair_iteration)
        for filename in run_workflow.REQUIRED_ARTIFACTS:
            content = "QUALITY_GATE: fail\n" if filename == "QA_REPORT.md" else "ok\n"
            if filename == "SECURITY_REVIEW.md":
                content = "QUALITY_GATE: pass\n"
            (config.run_dir / filename).write_text(content, encoding="utf-8")

    monkeypatch.setattr(run_workflow, "run_agent_sequence", fake_run_agent_sequence)

    import asyncio

    status, run_dir, error = asyncio.run(
        run_workflow.execute(
            run_workflow.parse_args(
                [
                    "--repo-root",
                    str(repo_root),
                    "--task",
                    "Exercise repair limit",
                    "--max-repair-attempts",
                    "1",
                ]
            )
        )
    )

    assert status == run_workflow.Status.FAILED_QUALITY_GATE
    assert "QA_REPORT.md" in error
    assert calls == [0, 1]
    metadata = json.loads((run_dir / "run_metadata.json").read_text(encoding="utf-8"))
    assert metadata["status"] == "failed_quality_gate"
    assert metadata["repair_iteration"] == 1


def test_openai_invalid_issuer_errors_get_actionable_message():
    from tools.agents import run_workflow

    message = run_workflow.format_workflow_exception(
        Exception(
            "Error code: 401 - {'error': {'message': 'Your authentication token "
            "is not from a valid issuer.', 'code': 'invalid_issuer'}}"
        )
    )

    assert "OPENAI_API_KEY" in message
    assert "valid OpenAI Platform API key" in message


def test_cli_accepts_inline_task_and_task_file(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    task_file = tmp_path / "task.md"
    task_file.write_text("Ship the workflow", encoding="utf-8")

    inline = run_workflow.resolve_task(task="Ship inline", task_file=None)
    from_file = run_workflow.resolve_task(task=None, task_file=task_file)

    assert inline == "Ship inline"
    assert from_file == "Ship the workflow"


def test_artifact_validation_fails_when_required_outputs_are_missing(tmp_path):
    from tools.agents import run_workflow

    run_dir = tmp_path / ".agent-runs" / "run"
    run_dir.mkdir(parents=True)
    (run_dir / "REQUIREMENTS.md").write_text("ok", encoding="utf-8")

    result = run_workflow.validate_run_artifacts(run_dir)

    assert result.status == run_workflow.Status.FAILED_EXECUTION
    assert "AGENT_TASKS.md" in result.message


def test_quality_gate_failures_are_not_execution_failures(tmp_path):
    from tools.agents import run_workflow

    run_dir = tmp_path / ".agent-runs" / "run"
    run_dir.mkdir(parents=True)
    for filename in run_workflow.REQUIRED_ARTIFACTS:
        if filename == "SECURITY_REVIEW.md":
            content = "# Security\n\nQUALITY_GATE: pass\n"
        elif filename == "QA_REPORT.md":
            content = "# QA\n\nQUALITY_GATE: fail\n\nFinding: broken smoke test\n"
        else:
            content = "ok\n"
        (run_dir / filename).write_text(content, encoding="utf-8")

    result = run_workflow.validate_run_artifacts(run_dir)

    assert result.status == run_workflow.Status.FAILED_QUALITY_GATE
    assert "QA_REPORT.md" in result.message


def test_workflow_uses_runner_and_mcp_without_calling_real_api(monkeypatch, tmp_path):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")

    async def fake_run_agent_sequence(config):
        for filename in run_workflow.REQUIRED_ARTIFACTS:
            if filename in {"SECURITY_REVIEW.md", "QA_REPORT.md"}:
                content = "QUALITY_GATE: pass\n"
            else:
                content = "ok\n"
            (config.run_dir / filename).write_text(content, encoding="utf-8")

    monkeypatch.setattr(run_workflow, "run_agent_sequence", fake_run_agent_sequence)

    exit_code = run_workflow.main(
        ["--repo-root", str(repo_root), "--task", "Exercise mocked workflow"]
    )

    assert exit_code == 0
    runs = sorted((repo_root / ".agent-runs").iterdir())
    assert runs
    metadata = json.loads((runs[-1] / "run_metadata.json").read_text(encoding="utf-8"))
    assert metadata["status"] == "passed"


def test_codex_mcp_startup_failure_is_failed_execution(monkeypatch, tmp_path, capsys):
    from tools.agents import run_workflow

    repo_root = tmp_path / "repo"
    repo_root.mkdir()
    (repo_root / ".git").mkdir()
    (repo_root / "package.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")

    async def fake_run_agent_sequence(config):
        raise run_workflow.WorkflowError("Codex MCP startup failed")

    monkeypatch.setattr(run_workflow, "run_agent_sequence", fake_run_agent_sequence)

    exit_code = run_workflow.main(
        ["--repo-root", str(repo_root), "--task", "Exercise startup failure"]
    )

    assert exit_code == 1
    payload = json.loads(capsys.readouterr().out)
    assert payload["status"] == "failed_execution"
    assert "Codex MCP" in payload["error"]


def test_choose_codex_command_requires_local_codex(monkeypatch):
    from tools.agents import run_workflow

    monkeypatch.setattr(run_workflow.shutil, "which", lambda name: None)

    with pytest.raises(run_workflow.WorkflowError, match="Install the Codex CLI"):
        run_workflow.choose_codex_command("workspace-write")


def test_choose_codex_command_uses_local_codex(monkeypatch):
    from tools.agents import run_workflow

    monkeypatch.setattr(run_workflow.shutil, "which", lambda name: "/usr/local/bin/codex")

    assert run_workflow.choose_codex_command("workspace-write") == (
        "/usr/local/bin/codex",
        "mcp-server",
        "--config",
        'sandbox_mode="workspace-write"',
        "--config",
        'approval_policy="never"',
    )
