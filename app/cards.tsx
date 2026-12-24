import Image from "next/image";
import { ArrowUpRight, Trophy } from "lucide-react";
import type { Project, Experience } from "../lib/types";
import { Preview } from "./previews";

function external(url: string | null): url is string {
  if (!url || !/^https?:\/\/[^\s\\]+$/i.test(url)) return false;
  try {
    const target = new URL(url);
    return !target.username && !target.password;
  } catch {
    return false;
  }
}

function month(value: string | null, short = false) {
  return value
    ? new Date(value).toLocaleDateString("en-CA", {
        month: short ? "short" : "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : "";
}

function Tags({ skills }: { skills: string[] }) {
  return (
    <ul className="tags">
      {skills.map((skill, i) => (
        <li key={i}>{skill}</li>
      ))}
    </ul>
  );
}

export function JobCard({
  job,
  prefix = "/media/",
}: {
  job: Experience;
  prefix?: string;
}) {
  return (
    <article className="job panel">
      {job.logo_asset_id ? (
        <Image
          className="symbol logo"
          src={prefix + job.logo_asset_id}
          alt=""
          width={56}
          height={56}
          unoptimized
        />
      ) : (
        <div className="symbol" aria-hidden="true">
          <svg
            viewBox="0 0 40 40"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          >
            {Array.from({ length: 12 }, (_, i) => (
              <path
                key={i}
                transform={`rotate(${30 * i} 20 20)`}
                d="M19 13 25 3"
              />
            ))}
          </svg>
        </div>
      )}
      <div className="position">
        <h3>
          {external(job.organization_url) ? (
            <a href={job.organization_url}>{job.organization} ↗</a>
          ) : (
            job.organization
          )}
        </h3>
        {job.role}
      </div>
      <div className="when">
        {job.start_date &&
          month(job.start_date, true) +
            " – " +
            (month(job.end_date, true) || "Present")}
        {job.location && <span>{job.location}</span>}
      </div>
      <div className="responsibilities">
        <p>{job.description}</p>
        <Tags skills={job.technologies} />
      </div>
    </article>
  );
}

export function ProjectCard({
  project: p,
  slug,
  prefix = "/media/",
  detail = false,
}: {
  project: Project;
  slug: string;
  prefix?: string;
  detail?: boolean;
}) {
  return (
    <article className="project panel">
      {p.thumbnail_asset_id ? (
        <Image
          className="cover"
          alt=""
          src={prefix + p.thumbnail_asset_id}
          width={950}
          height={500}
          unoptimized
        />
      ) : (
        !detail && <Preview id={slug} />
      )}
      <div className="project-copy">
        <div className="project-title">
          {detail ? <h1>{p.title}</h1> : <h3>{p.title}</h3>}
          <span>{month(p.project_date)}</span>
        </div>
        <p>{p.description}</p>
        {p.award && (
          <strong className="award">
            <Trophy size={16} />
            {p.award}
          </strong>
        )}
        <Tags skills={p.technologies} />
        <div className="project-actions">
          {!detail && p.has_detail_page && prefix === "/media/" && (
            <a href={"/projects/" + slug}>Read project →</a>
          )}
          {external(p.github_url) && (
            <a href={p.github_url} aria-label={p.title + " on GitHub"}>
              GitHub <ArrowUpRight size={16} />
            </a>
          )}
          {external(p.project_url) && (
            <a
              href={p.project_url}
              aria-label={
                p.title + " on " + (p.project_link_label || "Project site")
              }
            >
              {p.project_link_label || "Project site"}{" "}
              <ArrowUpRight size={16} />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
