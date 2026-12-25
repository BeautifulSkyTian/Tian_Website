from contextlib import asynccontextmanager
from http.cookiejar import CookieJar

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from . import analytics, content, media, monitoring
from .gateway import Gateway, Problem
from .models import Detail, Error, PublicExperience, PublicProject
from .telemetry import Metrics, monitoring_worker
from .tokens import SigningKeys

errors = {
    code: {"model": Error}
    for code in (400, 401, 403, 404, 409, 413, 422, 502, 503, 504)
}


class NoCookies(CookieJar):
    """Supabase requests use explicit bearer headers, never session cookies."""

    def extract_cookies(self, response, request):
        pass


@asynccontextmanager
async def lifespan(app):
    limits = httpx.Limits(
        max_connections=50, max_keepalive_connections=15, keepalive_expiry=30
    )
    async with httpx.AsyncClient(
        timeout=12, limits=limits, cookies=NoCookies()
    ) as client:
        app.state.client = client
        app.state.signing_keys = SigningKeys(client)
        async with monitoring_worker(app):
            yield


app = FastAPI(title="Portfolio", responses=errors, lifespan=lifespan)
app.include_router(content.router)
app.include_router(media.router)
app.include_router(monitoring.router)
app.include_router(analytics.router)
app.add_middleware(Metrics)


@app.middleware("http")
async def no_cache(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.exception_handler(Problem)
async def problem(request, error):
    return JSONResponse(
        {
            "code": f"http_{error.status}",
            "message": error.message,
            "fields": error.fields,
        },
        status_code=error.status,
    )


@app.exception_handler(RequestValidationError)
@app.exception_handler(ValidationError)
async def invalid(request, error):
    fields = {
        ".".join(str(x) for x in e["loc"] if x != "body") or "form": e["msg"]
        for e in error.errors()
    }
    return await problem(request, Problem(422, "Check the highlighted fields.", fields))


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/projects")
async def projects(request: Request) -> list[PublicProject]:
    return await Gateway(request).entries("projects")


@app.get("/api/projects/{slug}")
async def detail(slug: str, request: Request) -> Detail:
    rows = await Gateway(request).entries("projects", detail_slug=slug)
    if not rows:
        raise Problem(404, "Project unavailable.")
    return rows[0]


@app.get("/api/experiences")
async def experiences(request: Request) -> list[PublicExperience]:
    return await Gateway(request).entries("experiences")
