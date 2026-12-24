import asyncio
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends

from .gateway import Gateway, Problem, admin
from .models import (
    AdminExperience,
    AdminProject,
    Archive,
    Change,
    CreateExperience,
    CreateProject,
    Delete,
    EditorData,
    ExperienceDraft,
    ExperiencePatch,
    Identity,
    ProjectDraft,
    ProjectPatch,
    Summary,
    images,
    validate_publish,
)

router = APIRouter(prefix="/api/admin")
Admin = Annotated[Gateway, Depends(admin)]


@router.get("/me")
async def me(api: Admin) -> Identity:
    return Identity(id=api.uid)


@router.get("/summary")
async def summary(api: Admin) -> Summary:
    projects, experiences, media = await asyncio.gather(
        api.count("entries", kind="eq.projects"),
        api.count("entries", kind="eq.experiences"),
        api.count("media_assets"),
    )
    return Summary(projects=projects, experiences=experiences, media=media)


@router.get("/archive")
async def archive(api: Admin) -> Archive:
    projects, experiences, media = await asyncio.gather(
        api.entries("projects", private_data=True, archived=True),
        api.entries("experiences", private_data=True, archived=True),
        api.assets(archived=True),
    )
    return Archive(projects=projects, experiences=experiences, media=media)


def mount(resource, create_model, patch_model, draft_model, output):
    routes = APIRouter(prefix="/" + resource, tags=[resource])

    async def current(api, item):
        rows = await api.entries(resource, private_data=True, item=str(item))
        if not rows:
            raise Problem(404, "No active draft found.")
        return output.model_validate(rows[0])

    async def mutate(api, action, item, revision, payload=None, confirmed=False):
        data = payload or {}
        refs = (
            images(data.get("content_markdown", "")) if resource == "projects" else []
        )
        result = await api.rpc(
            "edit_entry",
            resource=resource,
            action=action,
            item=str(item),
            expected=revision,
            payload=data,
            images=refs,
            confirmed=confirmed,
        )
        return Identity(id=result)

    @routes.get("", response_model=list[output])
    async def listing(api: Admin):
        return await api.entries(resource, private_data=True)

    @routes.get("/{item}/editor")
    async def editor(item: UUID, api: Admin) -> EditorData:
        entry, media = await asyncio.gather(
            current(api, item), api.assets(available=True)
        )
        return EditorData(entry=entry, media=media)

    @routes.get("/{item}", response_model=output)
    async def get_entry(item: UUID, api: Admin):
        return await current(api, item)

    @routes.post("", status_code=201)
    async def create(body: create_model, api: Admin) -> Identity:
        # A stable client UUID makes a lost create response safe to retry.
        return await mutate(
            api,
            "create",
            body.id or uuid4(),
            0,
            body.model_dump(mode="json", exclude={"id"}),
        )

    @routes.patch("/{item}/draft")
    async def save(item: UUID, body: patch_model, api: Admin) -> Identity:
        existing = await current(api, item)
        patch = body.model_dump(exclude_unset=True, exclude={"revision"})
        draft = draft_model.model_validate(existing.draft.model_dump() | patch)
        return await mutate(
            api, "save", item, body.revision, draft.model_dump(mode="json")
        )

    @routes.post("/{item}/publish")
    async def publish(item: UUID, body: Change, api: Admin) -> Identity:
        existing = await current(api, item)
        if existing.revision != body.revision:
            raise Problem(409, "The saved draft has changed. Reload before publishing.")
        validate_publish(existing.draft)
        if resource == "projects" and existing.draft.has_detail_page:
            images(existing.draft.content_markdown)
        return await mutate(api, "publish", item, body.revision)

    def transition(action):
        async def change(item: UUID, body: Change, api: Admin) -> Identity:
            return await mutate(api, action, item, body.revision)

        routes.add_api_route(
            "/{item}/" + action, change, methods=["POST"], name=action + "_" + resource
        )

    for action in ("archive", "unpublish", "restore"):
        transition(action)

    @routes.delete("/{item}")
    async def remove(item: UUID, body: Delete, api: Admin) -> Identity:
        return await mutate(
            api, "delete", item, body.revision, confirmed=body.confirmed
        )

    router.include_router(routes)


mount("projects", CreateProject, ProjectPatch, ProjectDraft, AdminProject)
mount(
    "experiences", CreateExperience, ExperiencePatch, ExperienceDraft, AdminExperience
)
