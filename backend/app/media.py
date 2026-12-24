from io import BytesIO
from uuid import UUID, uuid4

from fastapi import APIRouter, Request, Response, UploadFile
from PIL import Image, ImageOps
from starlette.concurrency import run_in_threadpool

from .content import Admin
from .gateway import Gateway, Problem
from .models import Asset, Confirmation, Identity

router = APIRouter(prefix="/api", tags=["media"])
LIMIT = 3 * 1024 * 1024
FORMATS = {"image/png": "PNG", "image/jpeg": "JPEG", "image/webp": "WEBP"}
BINARY = {
    200: {"content": {"image/webp": {"schema": {"type": "string", "format": "binary"}}}}
}


def convert(raw, mime):
    if len(raw) > LIMIT:
        raise Problem(413, "Choose an image up to 3 MiB.")
    if mime not in FORMATS:
        raise Problem(422, "Choose JPEG, PNG or WebP.")
    try:
        with Image.open(BytesIO(raw), formats=[FORMATS[mime]]) as source:
            if source.width * source.height > 16000000 or getattr(
                source, "is_animated", False
            ):
                raise Problem(422, "Use a still image up to 16 megapixels.")
            source.load()
            pixels = ImageOps.exif_transpose(source).convert("RGBA")
            pixels.thumbnail((2400, 2400))
            pixels.info.clear()
            output = BytesIO()
            pixels.save(output, "WEBP", quality=88)
    except (
        OSError,
        ValueError,
        Image.DecompressionBombError,
        SyntaxError,
        OverflowError,
    ):
        raise Problem(422, "Invalid or damaged image.") from None
    if output.tell() > LIMIT:
        raise Problem(413, "Optimized image exceeds 3 MiB. Try a smaller image.")
    return output.getvalue()


async def download(api, item):
    rows = await api.request(
        "GET",
        "/rest/v1/media_assets",
        params={"id": "eq." + str(item), "state": "eq.ready", "select": "id"},
    )
    if not rows:
        raise Problem(404, "Image unavailable.")
    data = await api.request(
        "GET",
        f"/storage/v1/object/authenticated/{api.bucket}/images/{item}.webp",
        raw=True,
    )
    return Response(data, media_type="image/webp")


@router.get("/media/{item}", response_class=Response, responses=BINARY)
async def public_image(item: UUID, request: Request):
    return await download(Gateway(request), item)


@router.get("/admin/media/{item}", response_class=Response, responses=BINARY)
async def private_image(item: UUID, api: Admin):
    return await download(api, item)


@router.get("/admin/media")
async def library(api: Admin, available: bool = False) -> list[Asset]:
    return await api.assets(available=available)


@router.post("/admin/media", status_code=201)
async def upload(file: UploadFile, api: Admin) -> Identity:
    raw = await file.read(LIMIT + 1)
    image = await run_in_threadpool(convert, raw, file.content_type)
    item = str(uuid4())
    await api.rpc("edit_asset", action="reserve", item=item, bytes=len(image))
    try:
        await api.request(
            "POST",
            f"/storage/v1/object/{api.bucket}/images/{item}.webp",
            files={"file": ("image.webp", image, "image/webp")},
            raw=True,
        )
        await api.rpc("edit_asset", action="complete", item=item)
    except Problem:
        try:
            await api.rpc("edit_asset", action="archive", item=item)
        except Problem:
            raise Problem(
                502, "Upload incomplete. Check pending files in Media."
            ) from None
        raise Problem(
            502, "Upload failed. Review the archived file for cleanup."
        ) from None
    return Identity(id=item)


@router.post("/admin/media/{item}/archive")
async def archive_image(item: UUID, api: Admin) -> Identity:
    return Identity(id=await api.rpc("edit_asset", action="archive", item=str(item)))


@router.post("/admin/media/{item}/restore")
async def restore_image(item: UUID, api: Admin) -> Identity:
    return Identity(id=await api.rpc("edit_asset", action="restore", item=str(item)))


@router.delete("/admin/media/{item}")
async def delete_image(item: UUID, body: Confirmation, api: Admin) -> Identity:
    await api.rpc(
        "edit_asset", action="remove", item=str(item), confirmed=body.confirmed
    )
    try:
        await api.request(
            "DELETE",
            "/storage/v1/object/" + api.bucket,
            json={"prefixes": [f"images/{item}.webp"]},
            raw=True,
        )
        await api.rpc("edit_asset", action="finish", item=str(item))
    except Problem:
        raise Problem(
            502, "Storage cleanup incomplete. Retry deletion in Archive."
        ) from None
    return Identity(id=item)
