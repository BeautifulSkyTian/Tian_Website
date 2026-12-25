import asyncio
import json
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pytest
from app.gateway import Gateway, Problem, admin
from app.main import app
from app.telemetry import Budget, Worker


@pytest.fixture
def worker(monkeypatch):
    monkeypatch.setenv("ANALYTICS_ENABLED", "true")
    monkeypatch.setenv("ANALYTICS_INGEST_KEY", "a" * 43)
    monkeypatch.setenv("SUPABASE_URL", "https://fixture.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    instance = Worker()
    monkeypatch.setattr(app.state, "telemetry", instance, raising=False)
    return instance


def client():
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
        base_url="http://test/api/",
    )


def test_ingestion(worker, monkeypatch):
    async def projects(self, resource, **params):
        assert "Authorization" not in self.headers
        return (
            [{"slug": "test", "has_detail_page": True}]
            if params["detail_slug"] == "test"
            else []
        )

    monkeypatch.setattr(Gateway, "entries", projects)

    async def run():
        async with client() as c:
            path = "analytics/events"
            event = {"type": "view", "page": "/", "id": str(uuid4())}
            assert (await c.post(path, json=event)).status_code == 401
            c.headers["x-analytics-key"] = "bad"
            assert (await c.post(path, json=event)).status_code == 401
            c.headers["x-analytics-key"] = "a" * 43
            assert (await c.post(path, content=b"x")).status_code == 415
            assert (await c.post(path, json={"x": "a" * 513})).status_code == 413
            for invalid in (
                {"extra": 1},
                {"id": "oops"},
                {"type": "click"},
                {"page": "/admin"},
                {"page": "/projects/test?token=secret"},
                {"page": "/projects/missing"},
                {"type": "resume", "page": "/projects/test"},
            ):
                r = await c.post(path, json=event | invalid)
                assert r.status_code == 422 and "secret" not in r.text
            for valid in ({}, {"page": "/projects/test"}, {"type": "resume"}):
                assert (await c.post(path, json=event | valid)).status_code == 202
            assert worker.queue.qsize() == 3
            while not worker.queue.full():
                worker.offer(event)
            assert (await c.post(path, json=event)).status_code == 503
            worker.budget = Budget(0)
            assert (await c.post(path, json=event)).status_code == 429

    asyncio.run(run())


def test_metrics_sanitized_and_nonblocking(worker, monkeypatch):
    async def entries(self, resource, **kwargs):
        if "detail_slug" in kwargs:
            raise Problem(504, "private")
        if resource == "experiences":
            raise RuntimeError("sensitive")
        return []

    monkeypatch.setattr(Gateway, "entries", entries)

    async def run():
        async with client() as c:
            assert (await c.get("http://test/health")).status_code == 200
            assert (await c.get("admin/monitoring/health")).status_code == 401
            assert (await c.get("media/foo")).status_code == 422
            assert (await c.get("projects/foo/bar")).status_code == 404
            assert worker.queue.empty()
            assert (await c.get("projects/private?data=secret")).status_code == 504
            assert (await c.get("experiences")).status_code == 500
            assert (await c.get("admin/summary")).status_code == 401
            assert (await c.get("admin/projects/secret/editor")).status_code == 401
            assert (await c.get("projects")).status_code == 200
            events = [worker.queue.get_nowait() for _ in range(5)]
            assert [e["status"] for e in events] == [504, 500, 401, 401, 200]
            assert events[0]["route"] == "/api/projects/{slug}"
            assert events[3]["route"] == "/api/admin/projects/{item}/editor"
            assert all(
                text not in json.dumps(events)
                for text in ("private", "secret", "sensitive")
            )

            def broken(event):
                raise RuntimeError("private")

            monkeypatch.setattr(worker, "offer", broken)
            assert (await c.get("projects")).status_code == 200

    asyncio.run(run())


def test_flush_retries(worker, caplog):
    worker.write = AsyncMock(side_effect=TimeoutError("private"))
    asyncio.run(worker.flush([]))
    assert worker.status == "degraded" and worker.write.await_count == 3
    assert len({call.args[0] for call in worker.write.await_args_list}) == 1
    assert "private" not in caplog.text
    worker.write = AsyncMock()
    asyncio.run(worker.flush([]))
    assert worker.status == "healthy" and worker.last_flush


def test_weighted_summary(worker):
    def route(count, total, failures):
        return {
            "method": "GET",
            "route_key": "/api/projects",
            "requests": count,
            "duration_ms": total,
            "client_errors": 0,
            "server_errors": failures,
            "success": count - failures,
            "redirects": 0,
        }

    async def rpc(name, **kwargs):
        return {
            "updated": "2026-01-01T00:00:00Z",
            "daily": [
                {
                    "day": "2026-01-01",
                    "views": 0,
                    "projects": 0,
                    "clicks": 0,
                    "observed": True,
                    "checked": True,
                }
            ],
            "routes": [route(9, 90, 0), route(1, 100, 1)],
            "activity": None,
            "errors": None,
            "media": None,
            "pages": None,
            "entries": None,
        }

    async def run():
        api = type("Fixture", (), {"rpc": staticmethod(rpc), "state": app.state})()
        app.dependency_overrides[admin] = lambda: api
        try:
            async with client() as c:
                r = await c.get("admin/monitoring/overview")
                assert r.status_code == 200
                assert r.json()["mean_ms"] == 19
                assert r.json()["error_percent"] == 10
                assert r.json()["daily"][0]["views"] == 0
                assert worker.queue.empty()
        finally:
            del app.dependency_overrides[admin]

    asyncio.run(run())
