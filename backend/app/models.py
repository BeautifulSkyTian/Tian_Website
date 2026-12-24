import re
from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from markdown_it import MarkdownIt
from markdown_it.tree import SyntaxTreeNode
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    StringConstraints,
    TypeAdapter,
    field_validator,
    model_validator,
)

from .gateway import Problem

Name = Annotated[str, StringConstraints(strip_whitespace=True, max_length=140)]
Tag = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=48)
]
Slug = Annotated[
    str, StringConstraints(max_length=90, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
]
url = TypeAdapter(HttpUrl)


class Error(BaseModel):
    code: str
    message: str
    fields: dict[str, str] = {}


class Common(BaseModel):
    description: str = Field("", max_length=1200)
    technologies: list[Tag] = Field(default_factory=list, max_length=20)
    display_order: int = Field(0, ge=0, le=1000000, strict=True)

    @field_validator(
        "github_url", "project_url", "organization_url", check_fields=False
    )
    @classmethod
    def safe_url(cls, value):
        if value is not None:
            if (
                not re.fullmatch(r"https?://[^\s\\]+", value, re.IGNORECASE)
                or len(value) > 2048
            ):
                raise ValueError("Use a complete HTTP or HTTPS URL.")
            parsed = url.validate_python(value)
            if parsed.username or parsed.password:
                raise ValueError("Remove credentials from URLs.")
        return value


class Card(Common):
    title: Name = ""
    project_date: date | None = None
    award: str | None = Field(None, max_length=200)
    thumbnail_asset_id: UUID | None = None
    github_url: str | None = None
    project_url: str | None = None
    project_link_label: Tag | None = None
    has_detail_page: bool = Field(False, strict=True)


class ProjectDraft(Card):
    content_markdown: str = Field("", max_length=100000)


class ExperienceDraft(Common):
    organization: Name = ""
    role: Name = ""
    location: Name | None = None
    start_date: date | None = None
    end_date: date | None = None
    logo_asset_id: UUID | None = None
    organization_url: str | None = None

    @model_validator(mode="after")
    def ordered(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("End date must follow the start date.")
        return self


class PublicProject(Card):
    id: UUID
    slug: Slug


class Detail(PublicProject):
    content_markdown: str


class PublicExperience(ExperienceDraft):
    id: UUID


class CreateProject(ProjectDraft):
    model_config = ConfigDict(extra="forbid")
    slug: Slug
    id: UUID | None = None


class CreateExperience(ExperienceDraft):
    model_config = ConfigDict(extra="forbid")
    id: UUID | None = None


class Change(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=1, strict=True)


class ProjectPatch(ProjectDraft, Change):
    pass


class ExperiencePatch(ExperienceDraft, Change):
    pass


class Delete(Change):
    confirmed: Literal[True]


class Confirmation(BaseModel):
    confirmed: Literal[True]


class Identity(BaseModel):
    id: UUID


class Entry(Identity):
    revision: int
    status: Literal[
        "Published", "Draft", "Published with unpublished changes", "Archived"
    ]


class AdminProject(Entry):
    slug: Slug
    draft: ProjectDraft


class AdminExperience(Entry):
    draft: ExperienceDraft


class Asset(Identity):
    byte_size: int
    mime_type: str
    state: Literal["uploading", "ready", "deleting"]
    created_at: datetime
    archived_at: datetime | None


class EditorData(BaseModel):
    entry: AdminProject | AdminExperience
    media: list[Asset]


class Summary(BaseModel):
    projects: int
    experiences: int
    media: int


class Archive(BaseModel):
    media: list[Asset]
    projects: list[AdminProject]
    experiences: list[AdminExperience]


def images(markdown: str):
    # Parse references, escapes, nested links and code fences as Markdown.
    parser = MarkdownIt("commonmark", {"html": False}).enable("table")
    parser.validateLink = lambda _: (
        True
    )  # report unsafe images instead of treating them as plain text
    ids = set()
    for node in SyntaxTreeNode(parser.parse(markdown)).walk():
        if node.type != "image":
            continue
        src = node.attrs.get("src", "")
        try:
            asset = UUID(src.removeprefix("/media/"))
            if src != "/media/" + str(asset):
                raise ValueError
        except ValueError:
            raise Problem(
                422,
                "Use a managed image.",
                {"content_markdown": "Insert an image from the media library."},
            ) from None
        ids.add(str(asset))
    if len(ids) > 100:
        raise Problem(422, "Use at most 100 images.")
    return sorted(ids)


def validate_publish(draft):
    required = ["description"]
    if isinstance(draft, ProjectDraft):
        required.append("title")
        if draft.has_detail_page:
            required.append("content_markdown")
    else:
        required.extend(["organization", "role", "start_date"])
    errors = {
        key: "Required for publication."
        for key in required
        if not str(getattr(draft, key) or "").strip()
    }
    if errors:
        raise Problem(422, "Complete the saved draft before publishing.", errors)
