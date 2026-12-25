import { AdminLink as Link, Outcome, SignOut } from "../transitions";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { protect } from "../../../lib/auth";
import { api, ApiError } from "../../../lib/api";
import type { Asset, Entry, Kind } from "../../../lib/types";

import { ControlFeedback, Controls } from "../controls";
import { Editor } from "../editor";
import { monitoring, type Filters } from "../monitoring";

const names = { projects: "Projects", experiences: "Experiences" };
const links = {
  ...names,
  media: "Media",
  archive: "Archive",
  monitoring: "Monitoring",
};

function List({
  entries,
  kind,
  archive = false,
}: {
  entries: Entry[];
  kind: Kind;
  archive?: boolean;
}) {
  return (
    <>
      <div className="row">
        <h2>{names[kind]}</h2>
        {!archive && (
          <Link className="primary" href={`/admin/${kind}/new`}>
            New draft
          </Link>
        )}
      </div>
      {!entries.length && <p>No items here yet.</p>}
      {entries.map(({ id, draft, status, revision }) => {
        const base = `/admin/${kind}/${id}`;
        const name =
          ("title" in draft ? draft.title : draft.organization) || "Untitled";
        return (
          <article key={id} className="panel entry">
            <small>
              {status} · Order {draft.display_order}
            </small>
            <h3>{name}</h3>
            <p>{draft.description}</p>
            <div className="row">
              {!archive && (
                <>
                  <Link href={base + "/edit"}>Edit &amp; preview</Link>
                  {kind === "projects" && (
                    <Link href={base + "/content"}>Documentation</Link>
                  )}
                </>
              )}
              <Controls
                resource={kind}
                name={
                  "role" in draft && draft.role
                    ? `${name} · ${draft.role}`
                    : name
                }
                detailPage={
                  "has_detail_page" in draft ? draft.has_detail_page : undefined
                }
                id={id}
                status={status}
                revision={revision}
              />
            </div>
          </article>
        );
      })}
    </>
  );
}

function Media({
  items,
  archived = false,
}: {
  items: Asset[];
  archived?: boolean;
}) {
  const assets = items.filter((a) => Boolean(a.archived_at) === archived);
  return (
    <>
      <h2>Media</h2>
      {!archived && (
        <p>
          Upload in an editor. Only unused files can be archived. Archive
          interrupted uploads here to clean them up.
        </p>
      )}
      {!assets.length && <p>No images here yet.</p>}
      <div className="assets">
        {assets.map((a) => (
          <article className="panel entry" key={a.id}>
            {a.state === "ready" && (
              <Image
                unoptimized
                width={160}
                height={110}
                alt="Library preview"
                src={"/admin/media/" + a.id}
              />
            )}
            <small>
              {a.state} · {Math.ceil(a.byte_size / 1024)} KiB ·{" "}
              {a.created_at.slice(0, 10)}
            </small>
            <Controls
              resource="media"
              name={`Image ${a.id.slice(0, 8)} · ${Math.ceil(a.byte_size / 1024)} KiB · ${a.created_at.slice(0, 10)}`}
              id={a.id}
              status={archived ? "Archived" : a.state}
              restore={a.state === "ready"}
            />
          </article>
        ))}
      </div>
    </>
  );
}

async function screen(path: string[], token: string) {
  const [kind, id, mode] = path;
  const get = <T,>(url: string) => api<T>("admin/" + url, token);
  const media = () => get<Asset[]>("media");
  if (!path.length) {
    const counts = await get<Record<Kind | "media", number>>("summary");
    return (
      <>
        <h1>Portfolio dashboard</h1>
        <p>
          Review saved drafts before publishing. Changes stay private until you
          publish.
        </p>
        <div className="assets">
          {(["projects", "experiences", "media"] as const).map((key) => (
            <Link className="panel entry" key={key} href={"/admin/" + key}>
              <h3>{links[key]}</h3>
              <strong>{counts[key]} active →</strong>
            </Link>
          ))}
        </div>
      </>
    );
  }
  if (kind === "archive" && !id) {
    const archive = await get<Record<Kind, Entry[]> & { media: Asset[] }>(
      "archive",
    );
    return (
      <>
        <h1>Archive</h1>
        <p>
          Restored entries return as drafts. Deleting entries archives their
          unused media separately.
        </p>
        <List entries={archive.projects} kind="projects" archive />
        <List entries={archive.experiences} kind="experiences" archive />
        <Media items={archive.media} archived />
      </>
    );
  }
  if (kind === "media" && !id) return <Media items={await media()} />;
  if (kind !== "projects" && kind !== "experiences") notFound();
  if (!id) return <List entries={await get<Entry[]>(kind)} kind={kind} />;
  const creating = id === "new" && !mode;
  if (
    !creating &&
    (path.length !== 3 ||
      !/^[a-f0-9-]{36}$/.test(id) ||
      !(mode === "edit" || (kind === "projects" && mode === "content")))
  )
    notFound();
  const { entry, media: assets } = creating
    ? { entry: null, media: await get<Asset[]>("media?available=true") }
    : await get<{ entry: Entry; media: Asset[] }>(kind + "/" + id + "/editor");
  return (
    <Editor
      key={id + mode + entry?.revision}
      kind={kind}
      entry={entry}
      assets={assets}
      documentation={mode === "content"}
    />
  );
}

export default async function Dashboard({
  params,
  searchParams,
}: {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Filters & { saved?: string }>;
}) {
  const token = await protect();
  const { path = [] } = await params;
  const query = await searchParams;
  const report = path.length === 1 && path[0] === "monitoring";
  let body;
  let ok = true;
  try {
    body = report ? await monitoring(token, query) : await screen(path, token);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (e.status === 401) redirect("/admin/login");
    if (e.status === 403) redirect("/admin/login?error=forbidden");
    ok = false;
    if (e.status === 404) notFound();
    body = (
      <p role="alert">
        {report
          ? e.reason
            ? "API unreachable. Database and writer status unknown."
            : "The API responded, but the database report is unavailable. Check the API and database logs."
          : e.message}{" "}
        <Link href={report ? "/admin/monitoring" : "/admin"}>Try again</Link>
      </p>
    );
  }
  return (
    <main className="wrap cms">
      <nav className="row" aria-label="Administration">
        <Link href="/admin">
          <strong>Dashboard</strong>
        </Link>
        {Object.entries(links).map(([k, label]) => (
          <Link
            key={k}
            aria-current={path[0] === k ? "page" : undefined}
            href={"/admin/" + k}
          >
            {label}
          </Link>
        ))}
        <Link href="/">View website ↗</Link>
        <SignOut />
      </nav>
      <ControlFeedback>{body}</ControlFeedback>
      <Outcome key={report ? JSON.stringify(query) : query.saved} ok={ok} />
    </main>
  );
}
