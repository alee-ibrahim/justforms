"""The MCP server (DESIGN 12.7): transport and auth, the person on each call, scopes, and
every tool running with that person's own roles."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.models import (
    ActorType,
    AuditLog,
    FormDraftHistory,
    FormPermission,
    FormRecord,
    FormRole,
    FormVersion,
    OrgMembership,
    OrgRole,
    User,
)
from app.services.users import create_admin
from tests.conftest import RecordingQueue
from tests.helpers import admin_client, field, publish
from tests.insights_fixture import seed

TOKEN = "mcp-test-token-not-real"
ADMIN = "admin@example.org"
PERSON_HEADER = "X-Test-User"


@pytest.fixture
def settings() -> Settings:
    return Settings(
        environment="test",
        oidc_issuer=None,
        public_url="http://testserver",
        mcp_token=TOKEN,
        mcp_user_header=PERSON_HEADER,
        mcp_scopes=["read", "write"],
    )


def headers(person: str | None = ADMIN, **extra: str) -> dict[str, str]:
    out = {"Authorization": f"Bearer {TOKEN}", "Accept": "application/json, text/event-stream"}
    if person is not None:
        out[PERSON_HEADER] = person
    return {**out, **extra}


async def rpc(
    client: AsyncClient,
    method: str,
    params: dict[str, Any] | None = None,
    *,
    person: str | None = ADMIN,
) -> dict[str, Any]:
    # The studio session cookie, if the test client has one, plays no part: only the bearer
    # token and the person header count.
    res = await client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 7, "method": method, "params": params or {}},
        headers=headers(person),
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["id"] == 7 and body["jsonrpc"] == "2.0"
    return dict(body)


async def call(
    client: AsyncClient, tool: str, arguments: dict[str, Any], *, person: str | None = ADMIN
) -> tuple[bool, dict[str, Any]]:
    body = await rpc(client, "tools/call", {"name": tool, "arguments": arguments}, person=person)
    result = body["result"]
    assert result["content"][0]["type"] == "text"
    return not result["isError"], result["structuredContent"]


async def member(db: AsyncSession, org_id: str, email: str, role: OrgRole = OrgRole.MEMBER) -> User:
    user = User(email=email, display_name=email.split("@")[0])
    db.add(user)
    await db.flush()
    db.add(OrgMembership(org_id=uuid.UUID(org_id), user_id=user.id, role=role))
    await db.commit()
    return user


# ------------------------------------------------------------------------------------------
# Transport and auth
# ------------------------------------------------------------------------------------------


async def test_off_without_a_token(client: AsyncClient, settings: Settings) -> None:
    settings.mcp_token = None
    res = await client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"})
    assert res.status_code == 404


async def test_auth_and_transport_refusals(client: AsyncClient) -> None:
    ping = {"jsonrpc": "2.0", "id": 1, "method": "ping"}
    res = await client.post("/mcp", json=ping)
    assert res.status_code == 401 and res.headers["www-authenticate"] == "Bearer"
    res = await client.post("/mcp", json=ping, headers={"Authorization": "Bearer wrong"})
    assert res.status_code == 401
    # Through a proxy (the public web container adds X-Forwarded-For): not there at all.
    res = await client.post("/mcp", json=ping, headers=headers(**{"X-Forwarded-For": "1.2.3.4"}))
    assert res.status_code == 404
    # From a browser page.
    res = await client.post("/mcp", json=ping, headers=headers(Origin="https://evil.example"))
    assert res.status_code == 403
    res = await client.get("/mcp", headers=headers())
    assert res.status_code == 405 and res.headers["allow"] == "POST"
    res = await client.post("/mcp", content=b"{not json", headers=headers())
    assert res.json()["error"]["code"] == -32700
    res = await client.post("/mcp", json=[ping], headers=headers())
    assert res.json()["error"]["code"] == -32600
    # Notifications get no answer.
    res = await client.post(
        "/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"}, headers=headers()
    )
    assert res.status_code == 202
    # Never under /api (the web container proxies /api/ to the API).
    res = await client.post("/api/mcp", json=ping, headers=headers())
    assert res.status_code == 404


async def test_initialize_and_ping(client: AsyncClient) -> None:
    body = await rpc(client, "initialize", {"protocolVersion": "2025-06-18"})
    result = body["result"]
    assert result["protocolVersion"] == "2025-06-18"
    assert result["capabilities"] == {"tools": {"listChanged": False}}
    assert result["serverInfo"]["name"] == "justforms"
    newest = await rpc(client, "initialize", {"protocolVersion": "1999-01-01"})
    assert newest["result"]["protocolVersion"] == "2026-07-28"
    assert (await rpc(client, "ping"))["result"] == {}
    assert (await rpc(client, "resources/list"))["error"]["code"] == -32601


async def test_tools_list_follows_the_scopes(client: AsyncClient, settings: Settings) -> None:
    # tools/list needs no person.
    body = await rpc(client, "tools/list", person=None)
    tools = {t["name"]: t for t in body["result"]["tools"]}
    assert set(tools) == {
        "whoami",
        "list_forms",
        "get_form",
        "describe_submissions",
        "query_submissions",
        "read_answers",
        "list_submissions",
        "create_form",
        "edit_form",
        "publish_form",
    }
    for tool in tools.values():
        assert tool["inputSchema"]["type"] == "object" and tool["description"]
    assert tools["publish_form"]["annotations"]["destructiveHint"] is True
    assert tools["list_forms"]["annotations"]["readOnlyHint"] is True
    assert "formId" in tools["query_submissions"]["inputSchema"]["required"]
    ops = tools["edit_form"]["inputSchema"]["properties"]["operations"]["items"]["anyOf"]
    assert {o["properties"]["tool"]["enum"][0] for o in ops} >= {"add_field", "set_logic"}
    # Read only: no write tools, and calling one is an unknown tool.
    settings.mcp_scopes = ["read"]
    body = await rpc(client, "tools/list", person=None)
    assert {t["name"] for t in body["result"]["tools"]}.isdisjoint(
        {"create_form", "edit_form", "publish_form"}
    )
    body = await rpc(client, "tools/call", {"name": "create_form", "arguments": {"title": "x"}})
    assert body["error"]["code"] == -32602


# ------------------------------------------------------------------------------------------
# The person
# ------------------------------------------------------------------------------------------


async def test_calls_need_a_known_person(
    client: AsyncClient, db: AsyncSession, settings: Settings
) -> None:
    ok, out = await call(client, "whoami", {}, person=None)
    assert not ok and "did not say who" in out["error"]
    ok, out = await call(client, "whoami", {}, person="nobody@example.org")
    assert not ok and "no account" in out["error"]
    ok, out = await call(client, "whoami", {}, person="not an email")
    assert not ok
    await create_admin(db, settings, ADMIN)
    await db.commit()
    ok, out = await call(client, "whoami", {}, person="ADMIN@Example.org")
    assert ok and out["email"] == ADMIN and out["superadmin"] is True
    assert out["organisations"][0]["canCreateForms"] is True
    assert out["scopes"] == ["read", "write"]


# ------------------------------------------------------------------------------------------
# Forms
# ------------------------------------------------------------------------------------------


async def test_list_and_get_forms_respect_roles(
    client: AsyncClient, db: AsyncSession, settings: Settings, queue: RecordingQueue
) -> None:
    me = await admin_client(client, db, settings, queue)
    org_id = me["orgs"][0]["id"]
    shared = await publish(client, me, [field("name")], title="Leave request")
    await publish(client, me, [field("q")], title="Staff survey")
    viewer = await member(db, org_id, "viewer@example.org")
    outsider = await member(db, org_id, "outsider@example.org")
    db.add(FormPermission(form_id=uuid.UUID(shared.id), user_id=viewer.id, role=FormRole.VIEWER))
    await db.commit()

    ok, out = await call(client, "list_forms", {})
    assert ok and {f["title"] for f in out["forms"]} == {"Leave request", "Staff survey"}
    ok, out = await call(client, "list_forms", {"query": "leave"})
    assert [f["title"] for f in out["forms"]] == ["Leave request"]
    assert out["forms"][0]["role"] == "owner" and out["forms"][0]["liveVersion"] == 1

    ok, out = await call(client, "list_forms", {}, person="viewer@example.org")
    assert ok and [(f["title"], f["role"]) for f in out["forms"]] == [("Leave request", "viewer")]
    assert out["forms"][0]["studioUrl"].endswith(f"/forms/{shared.id}/submissions")
    ok, out = await call(client, "list_forms", {}, person="outsider@example.org")
    assert ok and out["forms"] == []
    assert outsider.id

    # Viewers get the live version, never the draft.
    ok, out = await call(client, "get_form", {"formId": shared.id}, person="viewer@example.org")
    assert ok and out["version"] == "live" and "draftRevision" not in out
    assert out["form"]["pages"][0]["elements"][0]["id"] == "name"
    ok, out = await call(
        client, "get_form", {"formId": shared.id, "version": "draft"}, person="viewer@example.org"
    )
    assert not ok and "editors" in out["error"]
    # Someone without access: not found, never "forbidden".
    ok, out = await call(client, "get_form", {"formId": shared.id}, person="outsider@example.org")
    assert not ok and out["error"].startswith("There is no form")
    ok, out = await call(client, "get_form", {"formId": shared.id})
    assert ok and out["version"] == "draft" and out["draftRevision"] >= 1
    assert out["hasUnpublishedChanges"] is False


async def test_create_edit_and_publish(
    client: AsyncClient, db: AsyncSession, settings: Settings, queue: RecordingQueue
) -> None:
    me = await admin_client(client, db, settings, queue)
    org_id = me["orgs"][0]["id"]
    ok, out = await call(client, "create_form", {"title": "Training request"})
    assert ok and out["status"] == "draft", out
    fid, revision = out["id"], out["draftRevision"]
    form = await db.get(FormRecord, uuid.UUID(fid))
    assert form is not None and form.created_by is not None

    ok, out = await call(
        client,
        "edit_form",
        {
            "formId": fid,
            "baseRevision": revision,
            "operations": [
                {
                    "tool": "add_field",
                    "arguments": {
                        "parentId": "page_1",
                        "field": {"type": "short_text", "label": "Full name", "required": True},
                    },
                },
                {
                    "tool": "add_field",
                    "arguments": {
                        "parentId": "page_1",
                        "field": {
                            "type": "single_choice",
                            "label": "Course",
                            "options": ["First aid", "Excel"],
                        },
                    },
                },
            ],
        },
    )
    assert ok and out["changed"] is True, out
    assert out["draftRevision"] == revision + 1
    assert [o["id"] for o in out["operations"]] == ["full_name", "course"]
    # One history entry for the whole edit (one Undo), marked as done by an AI.
    rows = (
        await db.scalars(select(FormDraftHistory).where(FormDraftHistory.form_id == form.id))
    ).all()
    assert len(rows) == 1 and rows[0].actor_type == ActorType.AI

    # A stale revision changes nothing.
    ok, out = await call(
        client,
        "edit_form",
        {
            "formId": fid,
            "baseRevision": revision,
            "operations": [{"tool": "update_settings", "arguments": {"title": "Other"}}],
        },
    )
    assert not ok and "changed since" in out["error"]
    # A failing operation keeps nothing, not even the operations before it.
    ok, out = await call(
        client,
        "edit_form",
        {
            "formId": fid,
            "operations": [
                {"tool": "update_settings", "arguments": {"title": "Renamed"}},
                {"tool": "remove_field", "arguments": {"id": "no_such_question"}},
            ],
        },
    )
    assert not ok and "Operation 2" in out["error"]
    await db.refresh(form)
    assert form.title == "Training request" and form.draft_revision == revision + 1

    # Members with the viewer role can't edit or publish.
    viewer = await member(db, org_id, "viewer@example.org")
    db.add(FormPermission(form_id=form.id, user_id=viewer.id, role=FormRole.VIEWER))
    await db.commit()
    ok, out = await call(
        client,
        "edit_form",
        {"formId": fid, "operations": [{"tool": "update_settings", "arguments": {"title": "x"}}]},
        person="viewer@example.org",
    )
    assert not ok and "editor" in out["error"]
    ok, out = await call(client, "publish_form", {"formId": fid}, person="viewer@example.org")
    assert not ok
    # Members can't create forms.
    ok, out = await call(client, "create_form", {"title": "x"}, person="viewer@example.org")
    assert not ok and "can't create forms" in out["error"]

    ok, out = await call(client, "publish_form", {"formId": fid})
    assert ok and out["version"] == 1 and out["status"] == "live", out
    assert await db.scalar(select(FormVersion.version).where(FormVersion.form_id == form.id)) == 1

    actions = {
        (a.action, a.meta.get("via"), a.meta.get("tool"))
        for a in (await db.scalars(select(AuditLog))).all()
    }
    assert ("form.create", "mcp", None) in actions
    assert ("form.publish", "mcp", None) in actions
    assert ("mcp.tool_call", None, "edit_form") in actions
    failed = (
        await db.scalars(
            select(AuditLog).where(
                AuditLog.action == "mcp.tool_call", AuditLog.actor_id == viewer.id
            )
        )
    ).all()
    assert failed and all(a.meta["ok"] is False for a in failed)


async def test_create_form_asks_which_organisation(
    client: AsyncClient, db: AsyncSession, settings: Settings, queue: RecordingQueue
) -> None:
    me = await admin_client(client, db, settings, queue)
    # A superadmin creates forms in every organisation: with two, the client must choose.
    other = await seed(db)
    ok, out = await call(client, "create_form", {"title": "Where?"})
    assert not ok and len(out["organisations"]) == 2
    ok, out = await call(client, "create_form", {"title": "Here", "orgId": str(other.org.id)})
    assert ok and out["organisation"] == other.org.name
    assert me


# ------------------------------------------------------------------------------------------
# Submissions
# ------------------------------------------------------------------------------------------


async def test_submissions_follow_the_forms_ai_reading_setting(
    client: AsyncClient, db: AsyncSession, settings: Settings, queue: RecordingQueue
) -> None:
    await admin_client(client, db, settings, queue)
    s = await seed(db)
    fid = str(s.form.id)

    ok, out = await call(client, "describe_submissions", {"formId": fid})
    assert ok and out["submissions"] == 5 and out["readAnswers"] is False
    assert "note" in out and any(q["key"] == "atoll" for q in out["questions"])

    ok, out = await call(
        client, "query_submissions", {"formId": fid, "groupBy": [{"field": "atoll"}]}
    )
    assert ok and out["matched"] == {"submissions": 5}, out
    # With reading answers off, groups under the minimum size merge into one.
    assert len(out["groups"]) == 1 and out["groups"][0]["submissions"] == 5, out
    assert out["groups"][0]["label"]["atoll"].startswith("Fewer than"), out
    # Reading answers is refused while the owner hasn't allowed AI to read them.
    ok, out = await call(client, "read_answers", {"formId": fid, "fields": ["mission"]})
    assert not ok and "Allow AI to read answers" in out["error"]
    ok, out = await call(client, "list_submissions", {"formId": fid, "fields": ["contact"]})
    assert not ok

    s.form.settings = {**(s.form.settings or {}), "aiReadAnswers": True}
    await db.commit()
    ok, out = await call(client, "read_answers", {"formId": fid, "fields": ["mission"]})
    assert ok and out["returned"] == 5, out
    # Respondents' text is labelled as untrusted data.
    assert any("untrustedAnswers" in a for a in out["answers"])
    audit = (
        await db.scalars(
            select(AuditLog).where(
                AuditLog.action == "mcp.tool_call", AuditLog.target_id == s.form.id
            )
        )
    ).all()
    reads = [a for a in audit if a.meta["tool"] == "read_answers" and a.meta["ok"]]
    assert reads and reads[0].meta["fields"] == ["mission"] and reads[0].meta["count"] == 5

    ok, out = await call(client, "query_submissions", {"formId": fid, "where": "nope"})
    assert not ok and "Invalid arguments" in out["error"]
    ok, out = await call(client, "query_submissions", {"formId": "not-an-id"})
    assert not ok
