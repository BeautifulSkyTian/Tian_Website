"""Anonymous observations authenticated only between the two servers."""

import asyncio
import hmac
from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import UUID4, BaseModel, ConfigDict, Field, ValidationError

from .config import analytics_key
from .gateway import Gateway, Problem

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


class Observation(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    type: Literal["view", "resume"]
    page: str = Field(
        pattern=r"^/(projects/[a-z0-9]+(-[a-z0-9]+)*)?$", max_length=100
    )
    id: UUID4


@router.post("/events", status_code=202)
async def collect(request: Request) -> Response:
    key = analytics_key()
    supplied = request.headers.get("x-analytics-key", "").encode("latin-1")
    if not key or not hmac.compare_digest(supplied, key):
        raise Problem(401, "Unauthorized.")
    worker = getattr(request.app.state, "telemetry", None)
    if not worker or not worker.analytics:
        raise Problem(503, "Collection disabled.")
    if not worker.budget.allow():
        raise Problem(429, "Event limit reached.")
    if request.headers.get("content-type", "").lower() != "application/json":
        raise Problem(415, "Expected JSON.")
    raw = bytearray()
    try:
        async with asyncio.timeout(2):
            async for chunk in request.stream():
                if len(raw) + len(chunk) > 512:
                    raise Problem(413, "Event too large.")
                raw.extend(chunk)
        event = Observation.model_validate_json(raw)
    except (ValidationError, TimeoutError):
        raise Problem(422, "Invalid event.") from None
    if event.type == "resume" and event.page != "/":
        raise Problem(422, "Invalid event.")
    if event.page != "/":
        slug = event.page.removeprefix("/projects/")
        rows = await Gateway(request).entries("projects", detail_slug=slug)
        if not rows or rows[0]["slug"] != slug or not rows[0]["has_detail_page"]:
            raise Problem(422, "Invalid event.")
    if not worker.offer(event.model_dump(mode="json")):
        raise Problem(503, "Collection unavailable.")
    return Response(status_code=202)
