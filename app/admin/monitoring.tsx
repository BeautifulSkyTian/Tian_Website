import { Activity, RefreshCw } from "lucide-react";
import { api, analyticsEnabled } from "../../lib/api";
import type { Report } from "../../lib/types";
import { AdminLink } from "./transitions";

export type Filters = { range?: string; activity?: string; errors?: string };
const ranges = { "1d": "Today", "7d": "7 days", "30d": "30 days" };
const root = "/admin/monitoring";
const count = (n: number) => n.toLocaleString("en-CA");
const stamp = (iso: string) =>
  new Date(iso).toISOString().slice(0, 19).replace("T", " ");
const measure = (n: number | null, unit: string) =>
  n === null ? "N/A" : n.toFixed(1) + unit;
const mediaActions: Record<string, string> = {
  reserve: "Upload reserved",
  complete: "Upload ready",
  remove: "Deletion started",
  finish: "Record removed",
};

function Table({
  title,
  columns,
  rows,
  empty = "No records in this period.",
}: {
  title: string;
  columns: string[];
  rows: (string | number)[][];
  empty?: string;
}) {
  if (!rows.length) return <p>{empty}</p>;
  return (
    <div
      className="report-scroll"
      role="region"
      tabIndex={0}
      aria-label={title}
    >
      <table
        aria-label={title}
        className={columns.length > 3 ? "report-list" : undefined}
      >
        <thead>
          <tr>
            {columns.map((label) => (
              <th scope="col" key={label}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td
                  key={j}
                  className={
                    ["Endpoint", "Item ID", "Category"].includes(columns[j])
                      ? "long-value"
                      : undefined
                  }
                >
                  <span className="cell-label" aria-hidden="true">
                    {columns[j]}
                  </span>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Traffic({ daily }: Pick<Report, "daily">) {
  const peak = Math.max(1, ...daily.map((d) => d.views ?? 0));
  if (daily.every((d) => d.views === null))
    return <p>No visitor measurements available for this period.</p>;
  return (
    <>
      <div
        className="report-scroll chart-window"
        tabIndex={0}
        role="region"
        aria-label="Daily observed views in UTC"
      >
        <ol className="view-chart">
          {daily.map(({ day, views }) => (
            <li key={day} title={day}>
              <span>{views === null ? "—" : count(views)}</span>
              <i
                aria-hidden="true"
                style={{ height: views ? (112 * views) / peak : 2 }}
                data-missing={views === null}
              />
              <time dateTime={day}>{day.slice(5)}</time>
            </li>
          ))}
        </ol>
      </div>
      <small>Month and day in UTC. A dash means no coverage.</small>
      <details>
        <summary>Daily breakdown</summary>
        <Table
          title="Daily breakdown"
          columns={["Date", "Views", "Project views", "Résumé clicks"]}
          rows={daily.map((d) => [
            d.day,
            d.views ?? "—",
            d.projects ?? "—",
            d.clicks ?? "—",
          ])}
        />
      </details>
    </>
  );
}

export async function monitoring(token: string, filters: Filters) {
  const range =
    filters.range === "30d" || filters.range === "1d" ? filters.range : "7d";
  const params = new URLSearchParams({ range });
  for (const key of ["activity", "errors"] as const) {
    const value = filters[key];
    if (
      typeof value === "string" &&
      /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value)
    )
      params.set(key, value);
  }
  const report = await api<Report>(
    "admin/monitoring/overview?" + params,
    token,
  );
  const { daily, health, media, routes } = report;
  const tracking = health.analytics && analyticsEnabled();
  const sum = (key: "views" | "projects" | "clicks") =>
    daily.some((d) => d[key] !== null)
      ? count(daily.reduce((n, d) => n + (d[key] ?? 0), 0))
      : "N/A";
  const stats = [
    ["Observed views", sum("views")],
    ["Project views", sum("projects")],
    ["Résumé clicks", sum("clicks")],
    ["API requests", report.requests === null ? "N/A" : count(report.requests)],
    ["5xx error rate", measure(report.error_percent, "%")],
    ["Mean response", measure(report.mean_ms, " ms")],
  ];
  function paging(feed: "activity" | "errors") {
    const next = report[`next_${feed}`];
    const url = (cursor: string | null) => {
      const query = new URLSearchParams(params);
      if (cursor) query.set(feed, cursor);
      else query.delete(feed);
      return root + "?" + query + "#" + feed;
    };
    return (
      <div className="row">
        {params.has(feed) && (
          <AdminLink href={url(null)}>Newest {feed}</AdminLink>
        )}
        {next && <AdminLink href={url(next)}>Older {feed} →</AdminLink>}
      </div>
    );
  }
  return (
    <div className="monitoring">
      <div className="row report-top">
        <h1>Monitoring</h1>
        <div className="row" role="group" aria-label="UTC date range">
          {Object.entries(ranges).map(([key, label]) => (
            <AdminLink
              key={key}
              aria-current={range === key ? "true" : undefined}
              href={root + "?range=" + key}
            >
              {label}
            </AdminLink>
          ))}
          <form action={root} method="get">
            <input type="hidden" name="range" value={range} />
            <button>
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </button>
          </form>
        </div>
      </div>
      <small>Last updated {stamp(report.updated)} · All times UTC</small>
      <dl className="report-stats panel">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="report-grid">
        <section className="panel">
          <h2>Daily views</h2>
          <Traffic daily={daily} />
          <p>
            Views include project pages and may include bots. Blocked scripts
            and outages can leave gaps. Résumé clicks don’t confirm downloads.
          </p>
        </section>
        <section className="panel">
          <h2>
            <Activity size={21} aria-hidden="true" /> Service health
          </h2>
          <dl className="report-status">
            {[
              ["FastAPI", "reachable"],
              ["Database", health.database],
              ["Monitoring writer", health.writer],
              ["Visitor collection", tracking ? "enabled" : "disabled"],
            ].map(([label, status]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd data-state={status}>{status}</dd>
              </div>
            ))}
          </dl>
          <small>
            Checked {stamp(health.checked)}
            <br />
            Last write{" "}
            {health.last_flush ? stamp(health.last_flush) : "unavailable"}
          </small>
          {(!tracking || health.writer !== "healthy") && (
            <p>
              Figures include any previously recorded data. Current coverage may
              be incomplete.
            </p>
          )}
        </section>
        <section className="panel">
          <h2>API performance</h2>
          <Table
            title="Performance by endpoint"
            columns={[
              "Endpoint",
              "Requests",
              "2xx",
              "3xx",
              "4xx",
              "5xx",
              "Mean",
            ]}
            rows={routes.map((r) => [
              r.method + " " + r.route_key,
              r.requests,
              r.success,
              r.redirects,
              r.client_errors,
              r.server_errors,
              measure(r.duration_ms / r.requests, " ms"),
            ])}
            empty={
              report.requests === null
                ? "No API measurements available."
                : "No requests observed."
            }
          />
        </section>
        <section className="panel">
          <h2>Top public pages</h2>
          <Table
            title="Top pages"
            columns={["Page", "Views"]}
            rows={report.pages.map((p) => [p.page_key, count(p.views)])}
            empty="No page views recorded."
          />
        </section>
        <section className="panel">
          <h2>Current content</h2>
          <Table
            title="Current inventory"
            columns={["Content", "Draft", "Published", "Pending", "Archived"]}
            rows={["projects", "experiences"].map((kind) => {
              const e = report.entries.find((row) => row.kind === kind);
              return [
                kind,
                e?.draft ?? 0,
                e?.published ?? 0,
                e?.pending ?? 0,
                e?.archived ?? 0,
              ];
            })}
          />
          <small>Pending entries are published with newer saved changes.</small>
        </section>
        <section className="panel">
          <h2>Media records</h2>
          <Table
            title="Media inventory"
            columns={["State", "Files", "Bytes"]}
            rows={media.map((m) => [
              m.state + (m.archived ? " · archived" : ""),
              m.count,
              count(m.bytes),
            ])}
            empty="No media records."
          />
          <small>
            {count(media.reduce((n, m) => n + m.bytes, 0))} recorded bytes
            across all states
          </small>
        </section>
        <section className="panel report-wide" id="errors">
          <h2>Recent API errors</h2>
          <Table
            title="Recent 5xx responses"
            columns={["Time", "Endpoint", "Status", "Category", "Duration"]}
            rows={report.errors.map((e) => [
              stamp(e.occurred_at),
              e.method + " " + e.route_key,
              e.status,
              e.category.replaceAll("_", " "),
              e.duration_ms + " ms",
            ])}
            empty="No recorded 5xx responses."
          />
          {paging("errors")}
        </section>
        <section className="panel report-wide" id="activity">
          <h2>Admin activity</h2>
          <Table
            title="Committed changes"
            columns={["Time", "Action", "Resource", "Item ID", "Revision"]}
            rows={report.activity.map((e) => [
              stamp(e.occurred_at),
              mediaActions[e.action] ?? e.action,
              e.resource,
              e.item_id,
              e.revision ?? "—",
            ])}
          />
          {paging("activity")}
        </section>
      </div>
      <p>
        For hosting outages, authentication, CDN requests and Storage
        operations, check the provider logs.
      </p>
    </div>
  );
}
