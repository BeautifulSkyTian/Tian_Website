from typing import Annotated

import httpx
import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import settings


class Problem(Exception):
    def __init__(self, status: int, message: str, fields=None):
        self.status = status
        self.message = message
        self.fields = fields or {}


class Gateway:
    """One request, one immutable authorization context. No admin key."""

    def __init__(self, request: Request, token=None):
        self.state = request.app.state
        config = settings()
        if not config:
            raise Problem(503, "The portfolio database is not configured.")
        self.url, key, self.bucket = config
        self.headers = {"apikey": key}
        if token:
            self.headers["Authorization"] = "Bearer " + token

    async def identity(self, token):
        try:
            return await self.state.signing_keys.verify(
                token,
                self.url + "/auth/v1",
                lambda: self.request("GET", "/auth/v1/user"),
            )
        except (jwt.PyJWTError, TypeError, ValueError, KeyError, OverflowError):
            raise Problem(401, "Invalid or expired session.") from None

    async def count(self, table, **filters):
        return await self.request(
            "HEAD",
            "/rest/v1/" + table,
            params={"select": "id", "archived_at": "is.null", **filters},
        )

    async def request(self, method, path, *, raw=False, **options):
        try:
            headers = (
                self.headers
                if method != "HEAD"
                else {**self.headers, "Prefer": "count=exact"}
            )
            response = await self.state.client.request(
                method, self.url + path, headers=headers, **options
            )
        except httpx.TimeoutException:
            raise Problem(
                504, "Upstream timed out. Refresh to check the saved state."
            ) from None
        except httpx.HTTPError:
            raise Problem(503, "The portfolio service is unavailable.") from None
        if method == "HEAD":
            total = response.headers.get("content-range", "").split("/")[-1]
            if response.is_success and total.isdecimal():
                return int(total)
            if response.status_code in (401, 403):
                raise Problem(response.status_code, "Sign in again.")
            raise Problem(502, "Could not get dashboard counts.")
        if response.is_success and raw:
            return response.content
        try:
            value = response.json()
        except ValueError:
            raise Problem(
                502, "Unexpected response from the portfolio service."
            ) from None
        if response.is_success:
            return value
        code = value.get("code") if isinstance(value, dict) else None
        if response.status_code == 401 or (
            path == "/auth/v1/user" and response.status_code in (400, 403)
        ):
            raise Problem(401, "Sign in again.")
        if response.status_code == 403 or code == "42501":
            raise Problem(403, "Administrator access required.")
        if code == "PT404" or (
            path.startswith("/storage/") and response.status_code == 404
        ):
            raise Problem(404, "Not found.")
        if code in ("23505", "PT409"):
            raise Problem(
                409,
                "Already exists, changed, still referenced or in the wrong state. Refresh and check.",
            )
        if code in ("PT422", "23514", "23502", "23503", "22001", "22P02"):
            raise Problem(422, "Check required fields, dates and media references.")
        raise Problem(502, "The portfolio service could not complete this operation.")

    async def assets(self, *, available=False, archived=False):
        params = {
            "select": "id,state,byte_size,created_at,archived_at,mime_type",
            "order": "created_at.desc",
        }
        if available:
            params.update(state="eq.ready", archived_at="is.null")
        if archived:
            params.update(archived_at="not.is.null")
        return await self.request("GET", "/rest/v1/media_assets", params=params)

    async def rpc(self, name, **data):
        return await self.request("POST", "/rest/v1/rpc/" + name, json=data)

    async def entries(self, resource, **params):
        return await self.rpc("read_entries", resource=resource, **params)


async def admin(
    request: Request,
    credentials: Annotated[
        HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))
    ],
):
    if not credentials:
        raise Problem(401, "Sign in to continue.")
    api = Gateway(request, credentials.credentials)
    api.uid = await api.identity(credentials.credentials)
    if await api.rpc("portfolio_admin") is not True:
        raise Problem(403, "Administrator access required.")
    return api
