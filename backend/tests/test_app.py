import asyncio
from io import BytesIO
from uuid import uuid4

import httpx
import pytest
from app.gateway import Gateway, Problem
from app.main import app
from app.models import images
from PIL import Image

USER, ITEM = str(uuid4()), str(uuid4())


def call(method, path, token="admin", **kwargs):
    async def run():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as c:
            return await c.request(
                method,
                path,
                headers={"Authorization": "Bearer " + token} if token else {},
                **kwargs,
            )

    return asyncio.run(run())


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    events = []

    async def fake(self, method, path, **options):
        token = self.headers.get("Authorization")
        events.append((method, path, options, token))
        if path == "/auth/v1/user":
            if token not in ("Bearer admin", "Bearer other"):
                raise Problem(401, "Invalid session.")
            return {"id": USER}
        if path.endswith("/portfolio_admin"):
            return token == "Bearer admin"
        if path.endswith("/read_entries"):
            data = options["json"]
            if data.get("private_data"):
                return [
                    {
                        "id": ITEM,
                        "revision": 2,
                        "status": "Published",
                        "slug": "test",
                        "draft": {
                            "title": "Title",
                            "description": "Body",
                            "content_markdown": "private",
                        },
                    }
                ]
            assert token is None
            if data.get("detail_slug"):
                return []
            return [
                {
                    "id": ITEM,
                    "slug": "test",
                    "title": "Title",
                    "description": "Body",
                    "revision": 4,
                    "content_markdown": "private",
                }
            ]
        if path.endswith("/edit_entry"):
            return options["json"]["item"]
        if path.endswith("/edit_asset"):
            return options["json"]["item"]
        if path.endswith("/media_assets") and method == "GET":
            return []
        if method == "HEAD":
            return 2
        if path.startswith("/storage/"):
            raise Problem(502, "storage unavailable")
        raise AssertionError(path)

    async def identity(self, token):
        return (await self.request("GET", "/auth/v1/user"))["id"]

    monkeypatch.setattr(Gateway, "identity", identity)
    monkeypatch.setattr(Gateway, "request", fake)
    return events


def test_health_and_public_fields():
    assert call("GET", "/health").json() == {"status": "ok"}
    r = call("GET", "/api/projects")
    assert r.status_code == 200 and "private" not in r.text and "revision" not in r.text
    assert "no-store" in r.headers["cache-control"]
    assert call("GET", "/api/projects/test").status_code == 404


@pytest.mark.parametrize(
    "token,status", [(None, 401), ("expired", 401), ("other", 403), ("admin", 200)]
)
def test_authorization(token, status):
    r = call("GET", "/api/admin/me", token)
    assert r.status_code == status
    if status == 200:
        assert r.json() == {"id": USER}
    assert call("GET", "/api/admin/monitoring/health", token).status_code == status
    if status != 200:
        assert call("GET", "/api/admin/monitoring/overview", token).status_code == status


def test_all_admin_operations_have_independent_auth():
    paths = app.openapi()["paths"]
    assert len(paths) >= 25
    for path, methods in paths.items():
        if not path.startswith("/api/admin"):
            continue
        for method in methods:
            assert call(method, path.replace("{item}", ITEM), None).status_code == 401


def test_stale_review_and_draft_patch(isolated):
    path = "/api/admin/projects/" + ITEM
    assert call("POST", path + "/publish", json={"revision": 1}).status_code == 409
    assert (
        call(
            "PATCH", path + "/draft", json={"revision": 2, "title": "New title"}
        ).status_code
        == 200
    )
    _, _, options, auth = isolated[-1]
    assert auth == "Bearer admin"
    assert options["json"]["payload"]["content_markdown"] == "private"
    assert options["json"]["action"] == "save"
    assert call("POST", path + "/publish", json={"revision": 2}).status_code == 200
    assert call("DELETE", path, json={"revision": 2}).status_code == 422


@pytest.mark.parametrize(
    "resource,data",
    [
        ("projects", {"slug": "bad slug"}),
        ("projects", {"slug": "fine", "project_url": "javascript:alert(1)"}),
        ("projects", {"slug": "fine", "display_order": -1}),
        (
            "projects",
            {"slug": "fine", "content_markdown": "![bad](https://example.org/x.png)"},
        ),
        ("experiences", {"start_date": "2026-03-01", "end_date": "2026-02-01"}),
        ("experiences", {"role": "engineer", "is_admin": True}),
    ],
)
def test_validation(resource, data):
    assert call("POST", "/api/admin/" + resource, json=data).status_code == 422


def test_inline_images():
    assert images(f"![x][ref]\n\n[ref]: /media/{ITEM}\n\n`![x](private)`") == [ITEM]
    assert images(f"~~~\n![x](/media/{ITEM})\n~~~") == []
    with pytest.raises(Problem):
        images("![bad](javascript:alert(1))")


def test_upload_and_storage_failure(isolated):
    path = "/api/admin/media"
    for mime in ["image/png", "image/svg+xml"]:
        assert (
            call("POST", path, files={"file": ("x", "<svg/>", mime)}).status_code == 422
        )
    data = BytesIO()
    Image.new("RGB", (20, 20)).save(data, format="PNG")
    r = call("POST", path, files={"file": ("x", data.getvalue(), "image/png")})
    assert r.status_code == 502
    assert isolated[-3][2]["json"]["action"] == "reserve"
    assert isolated[-2][2]["files"]["file"][1].startswith(b"RIFF")
    assert isolated[-1][2]["json"]["action"] == "archive"
    r = call("DELETE", path + "/" + ITEM, json={"confirmed": True})
    assert r.status_code == 502
    assert isolated[-2][2]["json"]["action"] == "remove"
    assert isolated[-1][0] == "DELETE"


def test_consolidated_admin_reads(isolated):
    for path in (
        "projects/" + ITEM + "/editor",
        "experiences/" + ITEM + "/editor",
        "summary",
        "archive",
        "media?available=true",
    ):
        isolated.clear()
        response = call("GET", "/api/admin/" + path)
        assert response.status_code == 200
        assert sum(p.endswith("/portfolio_admin") for _, p, _, _ in isolated) == 1
        assert all(auth == "Bearer admin" for _, _, _, auth in isolated)
        if path.endswith("/editor"):
            assert response.json()["entry"]["id"] == ITEM
            assert response.json()["media"] == []
            assert isolated[-1][2]["params"]["state"] == "eq.ready"
        if path == "summary":
            assert response.json() == {"projects": 2, "experiences": 2, "media": 2}
        assert call("GET", "/api/admin/" + path, "other").status_code == 403

def test_uploaded_image_private_until_published(monkeypatch, isolated):
    upstream = Gateway.request
    files = {}
    public = False

    async def storage(self, method, path, **options):
        admin = self.headers.get("Authorization") == "Bearer admin"
        if path.endswith("/media_assets"):
            return [{"id": ITEM}] if admin or public else []
        if path.startswith("/storage/"):
            key = path.split("/")[-1]
            if method == "POST":
                assert admin
                files[key] = options["files"]["file"][1]
                return b""
            assert admin or public
            return files[key]
        return await upstream(self, method, path, **options)

    monkeypatch.setattr(Gateway, "request", storage)
    data = BytesIO()
    Image.new("RGB", (20, 20)).save(data, format="PNG")
    response = call(
        "POST",
        "/api/admin/media",
        files={"file": ("example.png", data.getvalue(), "image/png")},
    )
    assert response.status_code == 201
    assert isolated[-1][2]["json"]["action"] == "complete"
    path = "/media/" + response.json()["id"]
    assert call("GET", "/api" + path, None).status_code == 404
    assert call("GET", "/api/admin" + path, "other").status_code == 403
    preview = call("GET", "/api/admin" + path)
    assert preview.headers["content-type"] == "image/webp"
    assert preview.content.startswith(b"RIFF")
    assert "no-store" in preview.headers["cache-control"]
    public = True
    assert call("GET", "/api" + path, None).content == preview.content
    public = False
    assert call("GET", "/api" + path, None).status_code == 404
