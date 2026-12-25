"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { JobCard, ProjectCard } from "../cards";
import { Document } from "../markdown";
import type {
  Asset,
  Entry,
  Experience,
  Failure,
  Kind,
  Project,
} from "../../lib/types";
import { saveDraft, type Uploads } from "./save-draft";
import { AdminLink, useLeaveGuard } from "./transitions";
import { Library } from "./library";

type Form = Record<string, string>;
const baseFields = ["description", "technologies", "display_order"];
const projectFields = [
  "title",
  "project_date",
  "award",
  "github_url",
  "project_url",
  "project_link_label",
  "thumbnail_asset_id",
  "has_detail_page",
];
const jobFields = [
  "organization",
  "role",
  "location",
  "start_date",
  "end_date",
  "organization_url",
  "logo_asset_id",
];

function initial(entry: Entry | null): Form {
  const values: Form = { display_order: "0" };
  if (entry)
    for (const [key, value] of Object.entries(entry.draft)) {
      values[key] = Array.isArray(value)
        ? value.join(", ")
        : String(value ?? "");
    }
  return values;
}

function metadata(form: Form, project: boolean) {
  const fields = [...baseFields, ...(project ? projectFields : jobFields)];
  const out: Record<string, unknown> = {};
  for (const k of fields)
    out[k] =
      form[k]?.trim() ||
      (["title", "description", "organization", "role"].includes(k)
        ? ""
        : null);
  out.display_order = Number(form.display_order);
  out.technologies = (form.technologies || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (project) out.has_detail_page = form.has_detail_page === "true";
  return out;
}

export function Editor({
  kind,
  entry,
  assets,
  documentation,
}: {
  kind: Kind;
  entry: Entry | null;
  assets: Asset[];
  documentation: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const saved = params.get("saved");
  const project = kind === "projects";
  const [form, set] = useState(() => initial(entry));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const busy = saving || uploading;
  const savedNavigation = useLeaveGuard(dirty, busy);
  const [failure, fail] = useState<Failure>();
  const uploads = useRef<Uploads>(new Map());
  const createId = useRef("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const media = project ? "thumbnail_asset_id" : "logo_asset_id";
  const root = "/admin/" + kind;
  const base = root + "/" + entry?.id;
  const values = metadata(form, project);
  const slug = entry?.slug || form.slug || "";
  const markdown = form.content_markdown || "";

  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function update(key: string, value: string) {
    set((old) => ({ ...old, [key]: value }));
    setDirty(true);
    fail(undefined);
  }
  function choose(id: string) {
    if (!documentation) {
      update(media, id);
      return;
    }
    const field = editor.current!;
    const at = field.selectionStart;
    const addition = "![Description](/media/" + id + ")";
    update(
      "content_markdown",
      markdown.slice(0, at) + addition + markdown.slice(field.selectionEnd),
    );
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(at + 2, at + 13);
    });
  }
  function input(key: string, label: string, type = "text", maxLength = 140) {
    return (
      <label>
        {label}
        <input
          type={type}
          value={form[key] || ""}
          maxLength={maxLength}
          required={key === "slug" || key === "display_order"}
          min={type === "number" ? 0 : undefined}
          max={type === "number" ? 1000000 : undefined}
          pattern={
            key === "slug"
              ? "[a-z0-9]+(-[a-z0-9]+)*"
              : type === "url"
                ? "https?://.+"
                : undefined
          }
          onChange={(e) => update(key, e.target.value)}
        />
        {failure?.fields?.[key] && (
          <span role="alert">{failure.fields[key]}</span>
        )}
      </label>
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setSaving(true);
    const data = documentation ? { content_markdown: markdown } : values;
    if (!createId.current) createId.current = crypto.randomUUID();
    const payload = entry
      ? { ...data, revision: entry.revision }
      : { ...data, id: createId.current, ...(project ? { slug } : {}) };
    try {
      const result = await saveDraft(kind, entry?.id, payload, uploads.current);
      if ("message" in result) {
        fail(result);
        setSaving(false);
        return;
      }
      setDirty(false);
      savedNavigation();
      router.replace(
        root +
          "/" +
          result.id +
          (documentation ? "/content" : "/edit") +
          "?saved=" +
          Date.now() +
          (result.incomplete ? "&cleanup=1" : ""),
      );
    } catch {
      fail({
        message: "Save interrupted. Check the saved draft before retrying.",
      });
      setSaving(false);
    }
  }
  return (
    <>
      <div className="row">
        <h1>
          {documentation
            ? "Documentation"
            : (entry ? "Edit " : "New ") + (project ? "project" : "experience")}
        </h1>
        {entry && project && (
          <AdminLink href={base + (documentation ? "/edit" : "/content")}>
            {documentation ? "Edit card" : "Edit Markdown"} →
          </AdminLink>
        )}
      </div>
      <p>
        {entry?.status || "New draft"} ·{" "}
        {dirty ? "Unsaved changes" : "Private preview"} ·{" "}
        <AdminLink href={root}>Review and publish from {kind}</AdminLink>
      </p>
      {saved && !dirty && !busy && (
        <p role="status">
          Draft saved. The public version is unchanged.{" "}
          {params.has("cleanup") && "Check Media for unattached uploads."}
        </p>
      )}
      <form onSubmit={save}>
        <div className="split">
          <fieldset disabled={busy}>
            {documentation ? (
              <label>
                Markdown ·{" "}
                {entry && "title" in entry.draft && entry.draft.title}
                <textarea
                  ref={editor}
                  className="source"
                  value={markdown}
                  maxLength={100000}
                  onChange={(e) => update("content_markdown", e.target.value)}
                />
                <small>
                  Tables, fenced code, $inline math$ and $$display math$$.
                  Enable the detail page on the card to publish.
                </small>
              </label>
            ) : (
              <>
                {project ? (
                  <>
                    {!entry &&
                      input(
                        "slug",
                        "Permanent URL slug · lowercase words with hyphens",
                        "text",
                        90,
                      )}
                    {input("title", "Title")}
                    {input("project_date", "Project date", "date")}
                    {input("award", "Award", "text", 200)}
                    {input("github_url", "GitHub URL", "url", 2048)}
                    {input("project_url", "Project URL", "url", 2048)}
                    {input("project_link_label", "Link label", "text", 48)}
                    <label className="row">
                      <input
                        type="checkbox"
                        checked={form.has_detail_page === "true"}
                        onChange={(e) =>
                          update("has_detail_page", String(e.target.checked))
                        }
                      />
                      Enable detail page
                    </label>
                  </>
                ) : (
                  <>
                    {input("organization", "Organization")}
                    {input("role", "Role")}
                    {input("location", "Location")}
                    {input("start_date", "Start date", "date")}
                    {input(
                      "end_date",
                      "End date · leave blank for Present",
                      "date",
                    )}
                    {input("organization_url", "Organization URL", "url", 2048)}
                  </>
                )}
                <label>
                  Description
                  <textarea
                    rows={5}
                    maxLength={1200}
                    value={form.description || ""}
                    onChange={(e) => update("description", e.target.value)}
                  />
                </label>
                {input(
                  "technologies",
                  "Technologies · comma-separated",
                  "text",
                  1000,
                )}
                {input(
                  "display_order",
                  "Display order · lowest first",
                  "number",
                )}
                {form[media] && (
                  <button type="button" onClick={() => update(media, "")}>
                    Remove image
                  </button>
                )}
              </>
            )}
            <Library
              onUploaded={(id) => uploads.current.set(id, "ready")}
              assets={assets}
              inline={documentation}
              choose={choose}
              busy={uploading}
              setBusy={setUploading}
            />
          </fieldset>
          <div className="review">
            <h2>Private preview</h2>
            {documentation ? (
              <Document source={markdown} preview />
            ) : project ? (
              <ProjectCard
                project={values as Project}
                slug={slug}
                prefix="/admin/media/"
              />
            ) : (
              <JobCard job={values as Experience} prefix="/admin/media/" />
            )}
          </div>
        </div>
        <div className="save row">
          <button className="primary" disabled={busy}>
            {saving ? "Saving…" : "Save draft"}
          </button>
          {failure && (
            <p role="alert">
              {failure.message}{" "}
              {Object.entries(failure.fields || {})
                .map(([k, v]) => k + ": " + v)
                .join(" ")}{" "}
              Your changes are still here.
            </p>
          )}
        </div>
      </form>
    </>
  );
}
