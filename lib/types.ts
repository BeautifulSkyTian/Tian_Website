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

type TimedEvent = { id: string; occurred_at: string };
type Endpoint = { method: string; route_key: string; duration_ms: number };
export type Report = {
  updated: string;
  health: {
    checked: string;
    database: "healthy";
    writer: "healthy" | "unknown" | "disabled" | "degraded";
    last_flush: string | null;
    analytics: boolean;
  };
  entries: {
    kind: Kind;
    draft: number;
    published: number;
    pending: number;
    archived: number;
  }[];
  media: {
    state: Asset["state"];
    archived: boolean;
    count: number;
    bytes: number;
  }[];
  daily: {
    day: string;
    views: number | null;
    projects: number | null;
    clicks: number | null;
  }[];
  pages: { page_key: string; views: number }[];
  routes: (Endpoint & {
    requests: number;
    success: number;
    redirects: number;
    client_errors: number;
    server_errors: number;
  })[];
  requests: number | null;
  error_percent: number | null;
  mean_ms: number | null;
  activity: (TimedEvent & {
    action: string;
    resource: string;
    item_id: string;
    revision: number | null;
  })[];
  errors: (TimedEvent & Endpoint & { status: number; category: string })[];
  next_activity: string | null;
  next_errors: string | null;
};
