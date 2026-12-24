export type Kind = "projects" | "experiences";
export type Common = {
  description: string;
  technologies: string[];
  display_order: number;
};
export type Project = Common & {
  title: string;
  project_date: string | null;
  thumbnail_asset_id: string | null;
  award: string | null;
  github_url: string | null;
  project_url: string | null;
  project_link_label: string | null;
  has_detail_page: boolean;
};
export type Experience = Common & {
  organization: string;
  location: string | null;
  role: string;
  organization_url: string | null;
  logo_asset_id: string | null;
  start_date: string | null;
  end_date: string | null;
};
export type Card = Project & { id: string; slug: string };
export type Job = Experience & { id: string };
export type Detail = Card & { content_markdown: string };
export type Draft = (Project & { content_markdown: string }) | Experience;
export type Entry = {
  id: string;
  slug?: string;
  revision: number;
  status:
    "Draft" | "Published" | "Published with unpublished changes" | "Archived";
  draft: Draft;
};
export type Asset = {
  id: string;
  byte_size: number;
  state: "uploading" | "ready" | "deleting";
  archived_at: string | null;
  created_at: string;
};
export type Failure = { message: string; fields?: Record<string, string> };
