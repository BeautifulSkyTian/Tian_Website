"""Exercise HTTP handlers against real migrations without touching hosted data."""

import asyncio
import json
import subprocess
from pathlib import Path

import httpx
import pytest
from app.gateway import Gateway, Problem
from app.main import app


@pytest.fixture
def database(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    with subprocess.Popen(
        ["node", "backend/tests/rpc.mjs"],
        cwd=Path(__file__).resolve().parents[2],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    ) as process:

        async def request(self, method, path, **kwargs):
            if path == "/auth/v1/user":
                return {"id": "7d4b7da3-12c5-4a92-bcf5-9410b9a7f26c"}
            if path.endswith("/media_assets"):
                return []
            assert path.startswith("/rest/v1/rpc/")
            command = {
                "name": path.split("/")[-1],
                "args": kwargs["json"],
                "authenticated": "Authorization" in self.headers,
            }
            process.stdin.write(json.dumps(command) + "\n")
            process.stdin.flush()
            reply = json.loads(process.stdout.readline())
            if reply.get("error") in ("PT409", "23505"):
                raise Problem(409, "Conflict")
            return reply["result"]

        async def identity(self, token):
            return (await self.request("GET", "/auth/v1/user"))["id"]

        monkeypatch.setattr(Gateway, "identity", identity)
        monkeypatch.setattr(Gateway, "request", request)
        yield
        process.stdin.close()


def test_draft_to_public_and_archive(database):
    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test/api/"
        ) as c:
            headers = {"Authorization": "Bearer test"}

            async def send(method, path, status=200, **data):
                r = await c.request(method, path, headers=headers, json=data)
                assert r.status_code == status, r.text[:240]
                return r.json()

            assert len((await c.get("projects")).json()) == 4
            project = await send(
                "POST", "admin/projects", 201, slug="new-work", title="New"
            )
            base = "admin/projects/" + project["id"]
            await send("POST", base + "/publish", 422, revision=1)
            await send(
                "PATCH",
                base + "/draft",
                revision=1,
                description="A description",
                content_markdown="Private",
            )
            await send("POST", base + "/publish", revision=2)
            assert (await c.get("projects/new-work")).status_code == 404
            await send(
                "PATCH",
                base + "/draft",
                revision=3,
                title="Revised",
                has_detail_page=True,
                content_markdown="# Overview",
            )
            assert "Revised" not in (await c.get("projects")).text
            assert (await send("GET", base))[
                "status"
            ] == "Published with unpublished changes"
            await send("POST", base + "/publish", 409, revision=2)
            await send("POST", base + "/publish", revision=4)
            assert (await c.get("projects/new-work")).json()[
                "content_markdown"
            ] == "# Overview"
            await send("POST", base + "/archive", revision=5)
            assert (await c.get("projects/new-work")).status_code == 404
            assert (await send("GET", "admin/archive"))["projects"][0]["id"] == project[
                "id"
            ]
            await send("POST", base + "/restore", revision=6)
            assert (await send("GET", base))["status"] == "Draft"
            await send("POST", base + "/archive", revision=7)
            await send("DELETE", base, revision=8, confirmed=True)
            job = await send(
                "POST",
                "admin/experiences",
                201,
                organization="Demo",
                role="Engineer",
                start_date="2025-05-01",
                description="Built an app",
            )
            await send(
                "POST", "admin/experiences/" + job["id"] + "/publish", revision=1
            )
            assert len((await c.get("experiences")).json()) == 2
            report = "admin/monitoring/overview"
            assert (await c.get(report)).status_code == 401
            await send("GET", report + "?range=9d", 422)
            await send("GET", report + "?limit=101", 422)
            result = await send("GET", report + "?range=30d&limit=2")
            assert len(result["daily"]) == 30
            assert result["daily"][0]["views"] is None
            assert (
                result["mean_ms"]
                is result["error_percent"]
                is result["requests"]
                is None
            )
            assert result["health"]["database"] == "healthy"
            assert len(result["activity"]) == 2
            assert result["next_activity"] == result["activity"][-1]["id"]
            older = await send("GET", report + "?activity=" + result["next_activity"])
            assert older["activity"][0]["action"] == "delete"

    asyncio.run(scenario())
