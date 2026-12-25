"""Run from backend with python tests/benchmark.py [dev|start|public].

Private measurements use disposable loopback fixtures. The public mode performs
only GETs through FastAPI using the configured anonymous Supabase client.
"""

import asyncio
import json
import os
import re
import secrets
import shutil
import socket
import statistics
import sys
import tempfile
import time
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
import jwt
import uvicorn
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI, Request, Response

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
BASE = "http://127.0.0.1:"
AUTH = BASE + "18081"
SITE = BASE + "34191"
UID = "b211d087-8454-4156-a719-5630cc7ce276"
PROJECT = "f53f0ae4-0829-4a85-bd32-48ac10014d26"
calls = []
refreshes = []
collect = "--monitoring" in sys.argv or "--browser" in sys.argv
rpc_lock = asyncio.Lock()
record = {
    "id": PROJECT,
    "slug": "fixture",
    "status": "Draft",
    "revision": 1,
    "draft": {
        "title": "Sample",
        "description": "Example",
        "content_markdown": "# Hello",
    },
}
fixture = FastAPI()
key = ec.generate_private_key(ec.SECP256R1())
user = {
    "id": UID,
    "aud": "authenticated",
    "role": "authenticated",
    "email": "admin@example.invalid",
    "app_metadata": {},
    "user_metadata": {},
}


async def rpc(name, **args):
    command = {
        "name": name,
        "args": args,
        "authenticated": name in ("monitoring_report", "edit_entry"),
    }
    async with rpc_lock:
        database.stdin.write((json.dumps(command) + "\n").encode())
        result = json.loads(await database.stdout.readline())
        assert "error" not in result, result
        return result["result"]


@asynccontextmanager
async def isolated_monitoring():
    global database
    from app.telemetry import Worker

    database = await asyncio.create_subprocess_exec(
        "node",
        "backend/tests/rpc.mjs",
        cwd=ROOT,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
    )

    async def write(self, batch, events):
        await rpc(
            "ingest", batch_id=str(batch), events=json.dumps(events), analytics=True
        )

    Worker.write = write
    try:
        await rpc(
            "edit_entry",
            resource="projects",
            action="create",
            item=PROJECT,
            expected=0,
            payload={
                "slug": "fixture",
                "title": "Fixture",
                "description": "Example",
                "has_detail_page": True,
                "content_markdown": "# Test",
            },
        )
        await rpc(
            "edit_entry",
            resource="projects",
            action="publish",
            item=PROJECT,
            expected=1,
        )
        await rpc("monitoring_report", days=1)
        yield
    finally:
        database.stdin.close()
        await database.wait()


@fixture.api_route("/{path:path}", methods=["GET", "POST", "HEAD"])
async def mock(path: str, request: Request, response: Response):
    calls.append(path)
    await asyncio.sleep(0.25 if "--browser" in sys.argv else 0.05)
    if path == "rest/v1/entries" and "--browser" in sys.argv and record["revision"] > 1:
        # Give the browser time to interrupt a streamed dashboard navigation.
        await asyncio.sleep(1.5)
    if path.endswith("jwks.json"):
        public = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(key.public_key()))
        return {"keys": [dict(public, alg="ES256", use="sig", kid="fixture")]}
    if path == "auth/v1/token":
        now = int(time.time())
        claims = {
            "iss": AUTH + "/auth/v1",
            "sub": UID,
            "iat": now,
            "exp": now + 3600,
            "role": "authenticated",
            "aud": "authenticated",
            "is_anonymous": False,
        }
        if (
            request.query_params.get("grant_type") == "password"
            and (await request.json()).get("password") == "invalid"
        ):
            response.status_code = 400
            return {"code": "invalid_credentials", "message": "Invalid credentials"}
        if request.query_params.get("grant_type") == "refresh_token":
            refreshes.append(True)
        short = "--browser" in sys.argv and not refreshes
        return {
            "user": user,
            "access_token": jwt.encode(
                claims, key, algorithm="ES256", headers={"kid": "fixture"}
            ),
            "expires_in": 10 if short else 3600,
            "refresh_token": "fixture",
            "token_type": "bearer",
        }
    if path.endswith("read_entries") and not request.headers.get("authorization"):
        return await rpc("read_entries", **await request.json())
    assert request.headers.get("authorization", "").startswith("Bearer ")
    if path.endswith("monitoring_report"):
        return await rpc("monitoring_report", **await request.json())
    if path == "auth/v1/user":
        return user
    if path == "auth/v1/logout":
        return {}
    if path.endswith("portfolio_admin"):
        return True
    if path.endswith("edit_entry"):
        body = await request.json()
        assert body["expected"] == record["revision"]
        if body["action"] == "save" and record["status"] == "Published":
            record["status"] = "Published with unpublished changes"
        if body["action"] == "publish":
            record["status"] = "Published"
        if body["action"] == "archive":
            record["status"] = "Archived"
        if body["action"] == "delete":
            assert body["confirmed"] is True and record["status"] == "Archived"
            record["status"] = "Deleted"
        record["draft"].update(body["payload"])
        record["revision"] += 1
        return PROJECT
    if path.endswith("read_entries"):
        body = await request.json()
        if body.get("item") == "00000000-0000-4000-a000-000000000000":
            response.status_code = 503
            return {}
        archived = body.get("archived", False)
        if body.get("resource") == "experiences":
            if "--browser" in sys.argv and not archived:
                return [
                    {
                        "id": UID,
                        "revision": 1,
                        "status": "Draft",
                        "draft": {"organization": "Sample studio", "role": "Designer"},
                    }
                ]
            return []
        if record["status"] == "Deleted" or archived != (
            record["status"] == "Archived"
        ):
            return []
        return [record]
    if (
        path == "rest/v1/media_assets"
        and "--browser" in sys.argv
        and request.method == "GET"
    ):
        if request.query_params.get("state"):
            return []
        date = "2026-01-05T00:00:00Z"
        return [
            {
                "id": UID,
                "state": "uploading",
                "created_at": date,
                "byte_size": 2048,
                "mime_type": "image/webp",
                "archived_at": date
                if request.query_params.get("archived_at")
                else None,
            }
        ]
    if path.endswith("edit_asset"):
        # Model a reference conflict. No actual Storage operation is involved.
        response.status_code = 409
        return {"code": "PT409"}
    if path in ("rest/v1/media_assets", "rest/v1/entries"):
        response.headers["Content-Range"] = "0-0/1"
        return [{"kind": "projects"}] if path.endswith("entries") else []
    raise AssertionError("unexpected fixture request")


def report(label, values, counts):
    print(
        label,
        "first",
        values[0],
        "warm",
        values[1:],
        "median",
        statistics.median(values[1:]),
        "requests",
        counts,
        flush=True,
    )


async def measure(client, mode):
    if mode == "public":
        values = []
        for _ in range(6):
            start = time.perf_counter()
            r = await client.get("/api/projects")
            assert r.status_code == 200 and len(r.json()) >= 1
            values.append(round(1000 * (time.perf_counter() - start)))
        report("public", values, [])
        return
    for _ in range(12):
        try:
            page = await client.get("/admin/login")
            break
        except httpx.TransportError:
            await asyncio.sleep(0.25)
    else:
        raise RuntimeError("Next.js did not become ready")
    assert page.status_code == 200

    def action(r):
        return re.search(r'name="(\$ACTION_ID_[^"]+)"', r.text)[1]

    form = {action(page): "", "email": user["email"], "password": "fixture-only"}
    for label, path, expected in [
        ("login", "/admin/login", "/admin"),
        ("dashboard", "/admin", "Portfolio dashboard"),
        ("monitoring", "/admin/monitoring", "Daily views"),
        ("editor", f"/admin/projects/{PROJECT}/edit", "Edit project"),
        ("documentation", f"/admin/projects/{PROJECT}/content", "Documentation"),
    ]:
        values, counts = [], []
        for _ in range(6):
            if label == "login":
                client.cookies.clear()
            calls.clear()
            start = time.perf_counter()
            if label == "login":
                r = await client.post(
                    path, files={k: (None, v) for k, v in form.items()}
                )
                assert r.status_code == 303 and r.headers["location"] == expected, (
                    r.status_code,
                    r.headers.get("location"),
                    calls,
                )
                # HTTPX requires HTTPS for Secure cookies even on loopback.
                # Only the in-process fixture's disposable cookies are used.
                for cookie in client.cookies.jar:
                    cookie.secure = False
            else:
                r = await client.get(path)
                assert r.status_code == 200 and expected in r.text, (
                    r.status_code,
                    label,
                    calls,
                )
                assert "no-store" in r.headers["cache-control"]
            values.append(round(1000 * (time.perf_counter() - start)))
            counts.append(len(calls))
        report(label, values, counts)
    r = await client.post(path, files={action(r): (None, "")})
    assert r.status_code == 303 and r.headers["location"] == "/admin/login"
    assert "auth/v1/logout" in calls
    print("logout OK")
    async with httpx.AsyncClient(base_url=BASE + "18080", trust_env=False) as public:
        await measure(public, "public")
    times = []
    for _ in range(6):
        start = time.perf_counter()
        r = await client.get("/")
        assert r.status_code == 200 and "ORION" in r.text
        times.append(round(1000 * (time.perf_counter() - start)))
    report("home SSR", times, [])


async def main(mode):
    os.environ.update(
        MONITORING_ENABLED="false",
        ANALYTICS_ENABLED="false",
        MONITORING_DATABASE_URL="",
    )
    if mode != "public":
        os.environ.update(
            APP_ENV="development",
            SUPABASE_URL=AUTH,
            NEXT_PUBLIC_SUPABASE_URL=AUTH,
            SUPABASE_PUBLISHABLE_KEY="sb_publishable_fixture",
            NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="sb_publishable_fixture",
            FASTAPI_BASE_URL=BASE + "18080",
            NEXT_TELEMETRY_DISABLED="1",
            MONITORING_ENABLED=str(collect).lower(),
            ANALYTICS_ENABLED=str(collect).lower(),
            ANALYTICS_ORIGIN=SITE,
            ANALYTICS_INGEST_KEY=secrets.token_urlsafe(32),
        )
    from app.main import app

    if mode == "public":
        async with (
            app.router.lifespan_context(app),
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url=BASE + "18080"
            ) as client,
        ):
            await measure(client, mode)
        return
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 34191))
    # Keep disposable keys and the dev server lock out of the normal build.
    cache = ROOT / ".next"
    cache.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=cache, prefix="fixture-") as tmp:
        work = Path(tmp)
        for folder in ("app", "lib", "public"):
            shutil.copytree(ROOT / folder, work / folder)
        for name in ("next.config.ts", "tsconfig.json", "package.json", "proxy.ts"):
            shutil.copyfile(ROOT / name, work / name)
        async with isolated_monitoring():
            await serve(mode, app, work)


async def serve(mode, app, work):
    cmd = ["node", str(ROOT / "node_modules/next/dist/bin/next")]
    if mode == "start":
        build = await asyncio.create_subprocess_exec(*cmd, "build", cwd=work)
        if await build.wait():
            raise RuntimeError("Fixture build failed")
    servers = [
        uvicorn.Server(uvicorn.Config(a, host="127.0.0.1", port=p, log_level="error"))
        for a, p in [(fixture, 18081), (app, 18080)]
    ]
    tasks = [asyncio.create_task(s.serve()) for s in servers]
    try:
        while not all(s.started for s in servers):
            assert not any(t.done() for t in tasks)
            await asyncio.sleep(0.05)
        proc = await asyncio.create_subprocess_exec(
            *cmd, mode, "-H", "127.0.0.1", "-p", "34191", cwd=work
        )
        try:
            if "--browser" in sys.argv:
                test = await asyncio.create_subprocess_exec(
                    "node", "backend/tests/navigation.mjs", cwd=ROOT
                )
                if await test.wait():
                    raise RuntimeError("Browser test failed")
                assert refreshes, "expected near-expiry session to refresh"
                print("PASS: refreshed the expiring fixture session")
            else:
                async with httpx.AsyncClient(
                    base_url=SITE,
                    headers={"Origin": SITE},
                    timeout=60,
                    trust_env=False,
                ) as client:
                    await measure(client, mode)
        finally:
            if proc.returncode is None:
                proc.terminate()
            await proc.wait()
    finally:
        for server in servers:
            server.should_exit = True
        await asyncio.gather(*tasks)


if __name__ == "__main__":
    assert sys.argv[1] in ("dev", "start", "public")
    asyncio.run(main(sys.argv[1]))
