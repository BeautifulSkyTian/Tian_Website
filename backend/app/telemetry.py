"""Loss-tolerant observations. Only the single worker talks to PostgreSQL."""

import asyncio
import json
import logging
import os
import ssl
import time
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from urllib.parse import urlparse
from uuid import uuid4

import asyncpg

from .config import analytics_key

log = logging.getLogger(__name__)


class Budget:
    def __init__(self, limit):
        self.limit = limit
        self.start = time.monotonic()
        self.used = 0

    def allow(self):
        now = time.monotonic()
        if now - self.start >= 60:
            self.start, self.used = now, 0
        if self.used >= self.limit:
            return False
        self.used += 1
        return True


async def verify_writer(connection):
    if not await connection.fetchval(
        """select current_user='portfolio_writer' and not rolsuper and not rolbypassrls
        and not rolcreaterole and not rolcreatedb and not rolreplication
        and not exists (select 1 from pg_auth_members where member=pg_roles.oid)
        and not exists (
          select 1 from pg_namespace n
          where n.nspname in ('public','auth','storage','portfolio_monitoring','portfolio_internal')
          and has_schema_privilege(n.oid,'CREATE')
        )
        and not exists (
          select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
          where n.nspname in ('public','auth','storage','portfolio_monitoring')
          and c.relkind in ('r','p','v','m')
          and (has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
               or has_table_privilege(c.oid,'DELETE,TRUNCATE,TRIGGER'))
        )
        from pg_roles where rolname=current_user"""
    ):
        raise RuntimeError("writer_role_invalid")


class Worker:
    def __init__(self):
        self.queue = asyncio.Queue(maxsize=500)
        self.pool = None
        self.status = "unknown"
        self.last_flush = None
        self.analytics = bool(analytics_key())
        self.budget = Budget(90)
        self.stopping = asyncio.Event()

    def offer(self, event):
        try:
            self.queue.put_nowait({**event, "at": datetime.now(UTC).isoformat()})
            return True
        except asyncio.QueueFull:
            self.status = "degraded"
            return False

    async def write(self, batch, events):
        if self.pool is None:
            url = os.environ["MONITORING_DATABASE_URL"]
            target = urlparse(url)
            if (
                target.scheme not in ("postgres", "postgresql")
                or not target.hostname
                or target.query
                or target.fragment
                or (target.username or "").split(".")[0] != "portfolio_writer"
            ):
                raise ValueError("writer_configuration")
            context = await asyncio.to_thread(
                ssl.create_default_context,
                cafile=os.getenv("MONITORING_CA_FILE") or None,
            )
            self.pool = await asyncpg.create_pool(
                url,
                min_size=0,
                max_size=1,
                ssl=context,
                statement_cache_size=0,
                command_timeout=2,
                timeout=2,
                init=verify_writer,
            )
        await self.pool.execute(
            "select portfolio_monitoring.ingest($1,$2::jsonb,$3)",
            batch,
            json.dumps(events),
            self.analytics,
        )

    async def flush(self, events):
        batch = uuid4()
        for attempt in range(3):
            try:
                async with asyncio.timeout(3):
                    await self.write(batch, events)
                self.status = "healthy"
                self.last_flush = datetime.now(UTC)
                return
            except Exception:  # noqa: BLE001 - never log connection details or stop the worker
                self.status = "degraded"
                if attempt < 2:
                    await asyncio.sleep(0.25 * 2**attempt)
        log.warning("monitoring_batch_unavailable")

    async def run(self):
        await self.flush([])
        while not self.stopping.is_set() or not self.queue.empty():
            events = []
            if not self.stopping.is_set():
                try:
                    await asyncio.wait_for(self.stopping.wait(), timeout=2)
                except TimeoutError:
                    pass
            while not self.queue.empty() and len(events) < 100:
                events.append(self.queue.get_nowait())
            if (
                events
                or not self.last_flush
                or (datetime.now(UTC) - self.last_flush).total_seconds() >= 300
            ):
                await self.flush(events)


@asynccontextmanager
async def monitoring_worker(app):
    app.state.telemetry = None
    if os.getenv("MONITORING_ENABLED") != "true":
        yield
        return
    worker = Worker()
    app.state.telemetry = worker
    task = asyncio.create_task(worker.run())
    try:
        yield
    finally:
        app.state.telemetry = None
        worker.stopping.set()
        try:
            await asyncio.wait_for(task, timeout=4)
        except TimeoutError:
            log.warning("monitoring_shutdown_incomplete")
        finally:
            if worker.pool:
                worker.pool.terminate()


class Metrics:
    """Observe the completed ASGI response, including unhandled exceptions."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        worker = getattr(scope["app"].state, "telemetry", None)
        if not worker:
            return await self.app(scope, receive, send)
        started = time.monotonic()
        status = 500

        async def observe(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, observe)
        finally:
            try:
                route = scope.get("route")
                path = getattr(route, "path", "")
                # FastAPI keeps nested router templates relative to the
                # including router. Only use registered templates, never scope["path"].
                if path.startswith(("/projects", "/experiences")):
                    path = "/api/admin" + path
                if (
                    scope["method"] in (getattr(route, "methods", None) or ())
                    and path.startswith(
                        ("/api/admin/", "/api/projects", "/api/experiences")
                    )
                    and not path.startswith("/api/admin/monitoring/")
                    and not (
                        scope["method"] == "GET" and path == "/api/admin/media/{item}"
                    )
                ):
                    worker.offer(
                        {
                            "type": "api",
                            "method": scope["method"],
                            "route": path,
                            "status": status,
                            "ms": min(
                                3600000, round(1000 * (time.monotonic() - started))
                            ),
                        }
                    )
            except Exception:  # noqa: BLE001 - observations cannot alter the actual response
                log.warning("monitoring_observation_unavailable")
