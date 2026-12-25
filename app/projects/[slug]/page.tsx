import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { api, ApiError, analyticsEnabled } from "../../../lib/api";
import { Analytics } from "../../analytics";
import type { Detail } from "../../../lib/types";
import { Document } from "../../markdown";
import { ProjectCard } from "../../cards";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) notFound();
  let project;
  try {
    project = await api<Detail>("projects/" + slug);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    return (
      <main className="wrap detail">
        Project temporarily unavailable.{" "}
        <Link prefetch={false} href="/#projects">
          Return to projects
        </Link>
      </main>
    );
  }
  return (
    <main className="wrap detail">
      <Link prefetch={false} href="/#projects">
        ← All projects
      </Link>
      <ProjectCard project={project} slug={slug} detail />
      <Document source={project.content_markdown} />
      {analyticsEnabled() && <Analytics page={"/projects/"+project.slug} />}
    </main>
  );
}
