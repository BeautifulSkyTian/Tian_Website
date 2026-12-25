"""Private, bounded UTC reports. Reads always use the caller's JWT."""

from datetime import UTC, date, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel

from .content import Admin

router = APIRouter(prefix="/api/admin/monitoring", tags=["monitoring"])


class Health(BaseModel):
    checked: datetime
    database: Literal["healthy"]
    writer: Literal["unknown", "healthy", "degraded", "disabled"]
    last_flush: datetime | None
    analytics: bool


class Inventory(BaseModel):
    kind: Literal["projects", "experiences"]
    draft: int
    published: int
    pending: int
    archived: int


class Media(BaseModel):
    state: Literal["ready", "uploading", "deleting"]
    archived: bool
    count: int
    bytes: int


class Traffic(BaseModel):
    day: date
    views: int | None
    projects: int | None
    clicks: int | None


class Page(BaseModel):
    page_key: str
    views: int


class Endpoint(BaseModel):
    method: str
    route_key: str
    requests: int
    success: int
    redirects: int
    client_errors: int
    server_errors: int
    duration_ms: int


class Event(BaseModel):
    id: UUID
    occurred_at: datetime


class Activity(Event):
    action: str
    resource: str
    item_id: UUID
    revision: int | None


class Failure(Event):
    method: str
    route_key: str
    status: int
    category: Literal["upstream_timeout", "upstream_unavailable", "unexpected_error"]
    duration_ms: int


class Report(BaseModel):
    updated: datetime
    health: Health
    entries: list[Inventory]
    media: list[Media]
    daily: list[Traffic]
    pages: list[Page]
    routes: list[Endpoint]
    requests: int | None
    error_percent: float | None
    mean_ms: float | None
    activity: list[Activity]
    errors: list[Failure]
    next_activity: UUID | None
    next_errors: UUID | None


@router.get("/health")
async def health(api: Admin) -> Health:
    # The required portfolio_admin() round trip has already tested PostgreSQL.
    worker = getattr(api.state, "telemetry", None)
    return Health(
        checked=datetime.now(UTC),
        database="healthy",
        writer=worker.status if worker else "disabled",
        last_flush=worker.last_flush if worker else None,
        analytics=bool(worker and worker.analytics),
    )


@router.get("/overview")
async def overview(
    api: Admin,
    period: Annotated[Literal["1d", "7d", "30d"], Query(alias="range")] = "7d",
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    activity: UUID | None = None,
    errors: UUID | None = None,
) -> Report:
    data = await api.rpc(
        "monitoring_report",
        days=int(period[:-1]),
        page_size=limit,
        activity_before=str(activity) if activity else None,
        errors_before=str(errors) if errors else None,
    )
    for field in ("activity", "errors", "entries", "media", "pages", "routes"):
        data[field] = data[field] or []
    for field in ("activity", "errors"):
        rows = data[field]
        data["next_" + field] = rows[limit - 1]["id"] if len(rows) > limit else None
        data[field] = rows[:limit]
    for day in data["daily"]:
        if not day["observed"]:
            day.update(views=None, projects=None, clicks=None)
    routes = data["routes"]
    requests = sum(r["requests"] for r in routes)
    failures = sum(r["server_errors"] for r in routes)
    duration = sum(r["duration_ms"] for r in routes)
    checked = any(day["checked"] for day in data["daily"])
    return Report(
        **data,
        health=await health(api),
        requests=requests if checked or requests else None,
        error_percent=100 * failures / requests if requests else None,
        mean_ms=duration / requests if requests else None,
    )
