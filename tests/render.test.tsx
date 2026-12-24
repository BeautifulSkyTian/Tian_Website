import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, vi } from "vitest";
import { Document } from "../app/markdown";
import { ProjectCard } from "../app/cards";
import { change } from "../app/admin/actions";
import { saveDraft, type Uploads } from "../app/admin/save-draft";
import { Editor } from "../app/admin/editor";
import type { Card, Entry } from "../lib/types";

vi.mock("../app/admin/session", () => ({ logout: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../app/admin/actions", () => ({ change: vi.fn(), upload: vi.fn() }));

const id = "31ab3ef5-cc81-41f3-b1b9-f31d918eeb87";
const card: Card = {
  title: "Example",
  slug: "future",
  description: "Body",
  id,
  display_order: 0,
  technologies: ["TS"],
  has_detail_page: false,
  github_url: "https://github.com/example",
  project_url: null,
  project_date: null,
  thumbnail_asset_id: null,
  award: null,
  project_link_label: null,
};

describe("Markdown", () => {
  it("supports formulas, tables, inline images and fenced code", () => {
    const source = [
      "$x^2$",
      "$$\nx^2\n$$",
      "| A |\n|---|\n| B |",
      "```ts\nconst answer = 42;\n```",
      "![diagram](/media/" + id + ")",
    ].join("\n\n");
    const html = renderToStaticMarkup(<Document source={source} />);
    expect(html).toContain("katex-display");
    expect(html).toContain("<table>");
    expect(html).toContain("language-ts");
    expect(html).toContain('src="/media/' + id + '"');
    expect(html).not.toContain("/admin/");
    expect(
      renderToStaticMarkup(<Document source={source} preview />),
    ).toContain("/admin/media/" + id);
  });
  it("excludes raw HTML, unsafe URLs and unmanaged images", () => {
    const html = renderToStaticMarkup(
      <Document
        source={
          "<script>alert(1)</script>\n\n[bad](javascript:alert) ![remote](https://example.com/file.svg)"
        }
      />,
    );
    expect(html).not.toMatch(/<script|javascript:|<img/);
  });
});

it("keeps external links separate from optional project pages", () => {
  const render = (enabled: boolean) =>
    renderToStaticMarkup(
      <ProjectCard
        project={{ ...card, has_detail_page: enabled }}
        slug={card.slug}
      />,
    );
  expect(render(false)).not.toContain("/projects/future");
  expect(render(true)).toContain("/projects/future");
  expect(render(true)).toContain("https://github.com/example");
});

it("renders private metadata and documentation editors separately", () => {
  const entry: Entry = {
    id,
    slug: card.slug,
    status: "Draft",
    revision: 1,
    draft: { ...card, content_markdown: "## Private" },
  };
  const render = (documentation: boolean) =>
    renderToStaticMarkup(
      <Editor
        assets={[]}
        entry={entry}
        kind="projects"
        documentation={documentation}
      />,
    );
  expect(render(false)).toContain("Enable detail page");
  expect(render(false)).not.toContain("## Private");
  expect(render(true)).toContain("<h2>Private</h2>");
  expect(render(true)).toContain("Save draft");
  expect(
    renderToStaticMarkup(
      <Editor
        assets={[]}
        entry={null}
        kind="experiences"
        documentation={false}
      />,
    ),
  ).toContain("Organization URL");
});

it("suppresses invalid card links in a live preview", () => {
  const html = renderToStaticMarkup(
    <ProjectCard
      project={{
        ...card,
        github_url: "data:text/html,unsafe",
        project_url: "https://private:pass@example.org",
      }}
      slug="example"
      prefix="/admin/media/"
    />,
  );
  expect(html).not.toContain("href=");
});

it("archives only new uploads after a failed save and restores them on retry", async () => {
  const uploads: Uploads = new Map([[id, "ready"]]);
  const body = {
    content_markdown: "![Diagram](/media/" + id + ")",
    revision: 1,
  };
  const call = vi
    .mocked(change)
    .mockReset()
    .mockResolvedValue({ id })
    .mockResolvedValueOnce({ message: "Invalid draft." });
  expect(await saveDraft("projects", id, body, uploads)).toMatchObject({
    message: expect.stringContaining("Archive"),
  });
  expect(uploads.get(id)).toBe("archived");
  expect(await saveDraft("projects", id, body, uploads)).toMatchObject({ id });
  expect(call.mock.calls.map((c) => c[1])).toEqual([
    "draft",
    "archive",
    "restore",
    "draft",
  ]);
});

it("reports cleanup failure without deleting a possibly attached file", async () => {
  const call = vi
    .mocked(change)
    .mockReset()
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce({ message: "Referenced" });
  const result = await saveDraft(
    "experiences",
    undefined,
    { logo_asset_id: id },
    new Map([[id, "ready"]]),
  );
  expect(result).toMatchObject({
    message: expect.stringContaining("Check Media"),
  });
  expect(call.mock.calls.map((c) => c[1])).toEqual(["create", "archive"]);
});
