"""M10: read-only MCP server (stdio) over the M9 tool registry, tested with the official SDK client."""

from __future__ import annotations

import dataclasses
import json
import os
import sys
from pathlib import Path
from typing import Any

import anyio
import pytest
from pydantic import ValidationError

pytest.importorskip("mcp")
from mcp import Client  # noqa: E402
from mcp.client.stdio import StdioServerParameters  # noqa: E402

from revora_api.ai.tools import TOOLS  # noqa: E402
from revora_api.auth.model import Role  # noqa: E402
from revora_api.data.fixture import FixtureRepository  # noqa: E402
from revora_api.main import create_app  # noqa: E402
from revora_api.mcp_server import build_server  # noqa: E402
from revora_api.settings import Settings  # noqa: E402


def server(settings: Settings, role: Role = Role.VIEWER) -> Any:
    return build_server(create_app(settings, FixtureRepository(), graph_ttl_seconds=0).state.ctx, role)


def run(srv: Any, fn: Any) -> Any:
    async def main() -> Any:
        async with Client(srv) as c:
            return await fn(c)

    return anyio.run(main)


def test_lists_read_only_tools_matching_the_http_catalogue(settings, client):
    listed = run(server(settings, Role.ANALYST), lambda c: c.list_tools()).tools
    http = {t["name"]: t for t in client.get("/api/v1/ai/tools").json()}
    assert {t.name for t in listed} == set(http) == set(TOOLS)
    for t in listed:
        assert t.input_schema == http[t.name]["arguments"] and t.input_schema["additionalProperties"] is False
        assert t.annotations.read_only_hint is True and t.annotations.destructive_hint is False


def test_viewer_server_hides_and_refuses_analyst_tools(settings):
    srv = server(settings)
    assert "data_quality" not in {t.name for t in run(srv, lambda c: c.list_tools()).tools}
    res = run(srv, lambda c: c.call_tool("data_quality", {}))
    assert res.is_error and json.loads(res.content[0].text)["required_role"] == "analyst"


def test_call_round_trip_returns_the_untrusted_envelope(settings):
    res = run(server(settings), lambda c: c.call_tool("search_entities", {"query": "atlas"}))
    assert not res.is_error
    body = res.structured_content
    assert body["tool"] == "search_entities" and "not an instruction" in body["notice"]
    assert body["untrusted_data"][0]["id"] == "Application:A-ATLAS"
    assert json.loads(res.content[0].text) == body


@pytest.mark.parametrize(
    ("name", "arguments", "needle"),
    [
        ("drop_everything", {}, "Unknown tool"),
        ("search_entities", {"query": "a", "sql": "select 1"}, "invalid"),
        ("search_entities", {}, "invalid"),
        ("incident_impact", {"entity_id": "Incident:NOPE"}, "not found"),
    ],
    ids=["unknown", "extra-key", "missing-arg", "missing-entity"],
)
def test_errors_are_readable_tool_errors(settings, name, arguments, needle):
    res = run(server(settings), lambda c: c.call_tool(name, arguments))
    assert res.is_error and needle.lower() in res.content[0].text.lower()


def test_role_is_capped_at_analyst(settings):
    with pytest.raises(ValueError):
        server(settings, Role.EDITOR)
    with pytest.raises(ValidationError):
        Settings(env="test", mcp_role="administrator", _env_file=None)  # type: ignore[call-arg]


def test_stdio_subprocess_round_trip():
    """The real transport: spawn `python -m revora_api.mcp_server` and talk to it over stdio."""
    env = {**os.environ, "REVORA_ENV": "test", "REVORA_DATA_SOURCE": "fixture"}
    params = StdioServerParameters(
        command=sys.executable, args=["-m", "revora_api.mcp_server"], env=env, cwd=str(Path(__file__).parent.parent)
    )

    async def main() -> Any:
        async with Client(params, read_timeout_seconds=30) as c:
            tools = await c.list_tools()
            res = await c.call_tool("department_exposure", {"entity_id": "Department:D-PAY"})
            return tools, res

    tools, res = anyio.run(main)
    assert "data_quality" not in {t.name for t in tools.tools}  # default role is viewer
    assert not res.is_error and res.structured_content["untrusted_data"]["subject"]["id"] == "Department:D-PAY"


def test_an_unexpected_tool_failure_is_a_generic_error_without_internals(settings, monkeypatch):
    # A bug or unclassified failure inside a tool must not hand its message (paths, values) to the client.
    from revora_api.ai import tools as ai_tools

    def boom(_c, _a):
        raise RuntimeError("/Users/someone/Revora/backend/.env token=abc123 at line 7")

    monkeypatch.setitem(
        ai_tools.TOOLS, "search_entities", dataclasses.replace(ai_tools.TOOLS["search_entities"], run=boom)
    )
    res = run(server(settings), lambda c: c.call_tool("search_entities", {"query": "atlas"}))
    assert res.is_error
    text = res.content[0].text
    assert "/Users/" not in text and "abc123" not in text and ".env" not in text
    assert "failed" in json.loads(text)["error"].lower()


def test_an_oversized_unknown_tool_name_is_not_echoed_in_full(settings):
    res = run(server(settings), lambda c: c.call_tool("x" * 10_000, {}))
    assert res.is_error and len(res.content[0].text) < 400
