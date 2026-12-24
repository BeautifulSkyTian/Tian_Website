# Backend and CMS Implementation Plan — Tian's Website

**Scope:** Add the backend, database, authentication, administrator dashboard, media management and Markdown CMS to the existing portfolio. Preserve the approved frontend design from `WEBSITE_DESIGN.md` and `WEBSITE_REFINEMENTS.md`. This is implementation guidance, not an instruction to redesign the public website.

## 1. Agreed architecture

```mermaid
flowchart TD
    V[Public visitor] --> N[Next.js website and server]
    A[Tianqi / administrator] --> N
    N <-->|Authentication and session| AU[Supabase Auth]
    N <-->|HTTP JSON; admin access token for protected operations| F[FastAPI]
    F -->|Validate token| AU
    F <-->|Data API and atomic database operations| DB[Supabase PostgreSQL]
    F <-->|Media upload and retrieval| ST[Supabase Storage]
```

- **Next.js + TypeScript:** render the existing public website using request-time SSR, present the private admin dashboard, integrate authentication and forward API requests.
- **FastAPI:** dedicated backend; independently authorizes and validates requests, implements business logic, and manages database/storage access.
- **Supabase:** PostgreSQL stores portfolio content, Auth handles credentials and sessions, Storage holds uploaded images.
- **Visitors:** unauthenticated, read-only access to published content.
- **Tianqi:** one authorized administrator, no public signup or multi-user CMS system.
- **Communication (Option B):** browser -> Next.js server -> FastAPI -> Supabase. The browser can interact with same-origin Next.js server operations; no direct browser-to-FastAPI communication for the ordinary workflow. Do not duplicate business logic in Next.js.
- **SSR:** obtain fresh published data at request time; no mandatory content caching initially. Changes must appear on a fresh visit without a deployment.
- Keep the existing warm palette, layout, mascot/assets, navigation, project cards, contact links and public-safe résumé. Do not restructure the frontend just to add the backend. Keep education, intro, About and résumé static for now.

### Suggested repository structure

```text
app/                         Existing Next.js frontend and new routes
  admin/                     Private dashboard
  projects/[slug]/           Optional public detail page
lib/
  api/                       Typed server-only FastAPI client
  auth/                      Supabase SSR session utilities
backend/
  app/
    main.py                  FastAPI setup
    config.py                Environment configuration
    dependencies.py          Authentication/authorization dependencies
    schemas/                 Pydantic models
    routers/                 API endpoints
    services/                Lifecycle and media business logic
    repositories/            Supabase access
  tests/
  requirements.txt           Or pyproject.toml with locked dependencies
  .env.example
supabase/
  migrations/                Version-controlled SQL migrations and policies
  seed.sql                   Non-secret initial portfolio data
.env.example                 Next.js environment variable names
```

Exact module names are a suggested starting point, not grounds for unnecessary abstraction. Preserve the current frontend in the repository root. Before modifying code, inspect the current branch/files, reread AGENTS.md and README.md, and read relevant installed Next.js documentation at `node_modules/next/dist/docs/`. Explain intended changes and why before each development phase.

## 2. Authentication and authorization

### Sign-in workflow

1. Visit `/admin/login`; sign in with email/password through Supabase Auth.
2. Use the supported Supabase SSR integration for Next.js, including session persistence and refresh. Next.js validates the session before rendering protected pages.
3. Authorize the administrator independently of authentication. A valid Supabase account alone is not sufficient.
4. Admin performs an operation in Next.js. The Next.js server verifies session/permission, obtains the current access token, and forwards it to FastAPI as `Authorization: Bearer <access_token>`.
5. FastAPI validates the token independently, obtains the verified user UUID, checks administrator membership, validates the payload and executes the operation.
6. FastAPI uses the user's JWT for the corresponding Supabase Data API/Storage requests so that database and Storage RLS also apply.
7. Logout invalidates the local session through Supabase Auth and returns to login.

No custom password storage, token generation, or separate login API in FastAPI is required. Create the administrator account deliberately in Supabase Auth and disable public signup. Development can include a non-admin test account to verify rejection.

### Single administrator

Recommended concrete design: an `admin_users` allowlist table with `user_id` UUID primary key referencing `auth.users.id`, optionally `created_at`. Add Tianqi's actual UUID through authorized owner/database setup. The application must not have a membership-granting endpoint. Restrict access so authenticated users can check their own membership, but cannot change it. Use this same allowlist in FastAPI and database/Storage policies. Next.js can check membership via `/api/admin/me`.

For initial implementation, FastAPI can use Supabase Auth's server-side user lookup (e.g. the Python SDK's `auth.get_user(jwt)` or its supported Auth endpoint). A verified JWT claims/JWKS implementation can be optimized later; never simply decode an unverified JWT.

### Security requirements

- HTTP 401 for missing, invalid or expired token; 403 for valid but non-admin identity.
- Check protected Next.js pages and mutations server-side; check every protected FastAPI operation independently. Hiding the admin URL is not authentication.
- Use Supabase SSR session helpers, not manually stored tokens in localStorage. Do not expose raw access/refresh tokens in rendered props or logs.
- Keep normal CRUD scoped to a Supabase publishable key plus the user's verified JWT; use anonymous context for public reads. Never expose elevated secret/service-role keys or database credentials to a browser, or use them as routine CRUD shortcuts.
- Keep authorization context request-scoped; do not mutate a shared client's token between concurrent users.
- Follow installed Next.js server-action/route-handler origin/CSRF guidance for state-changing browser submissions. No mutation via GET. CORS or a hidden FastAPI host is not an authorization mechanism.
- HTTPS in production. Handle expiry/logout cleanly. Never log passwords, bearer tokens, session cookies or private credentials.

## 3. Content lifecycle

Saving and publishing are intentionally separate, even for an already published project.

```mermaid
flowchart TD
    C[Create] --> D[Draft only]
    D -->|Save draft| D
    D -->|Publish| P[Published plus editable draft]
    P -->|Save private draft changes| P
    P -->|Publish updated snapshot| P
    P -->|Unpublish| D
    P -->|Archive| A[Archived]
    D -->|Archive| A
    A -->|Restore as draft| D
    A -->|Confirm permanent deletion| X[Deleted]
```

| Action | Behavior |
| --- | --- |
| Create | Create stable identity and initial editable draft. Nothing appears publicly. |
| Save | Update only the draft, including descriptions, thumbnail, links and Markdown. |
| Publish | Validate the complete saved draft; atomically copy it to the published snapshot. |
| Edit a live project | Public version remains unchanged until an explicit publish. |
| Unpublish | Hide public version while retaining draft/snapshot and assets. |
| Archive | Soft-delete: hide from visitors and active management list, preserve content and media. |
| Restore | Return to active draft status. Never automatically republish. |
| Permanently delete | Only from the archive with explicit confirmation and safe media cleanup. |

One draft and one most-recent published snapshot are sufficient; no full revision history. An unpublished/archived snapshot may be retained privately for restoration. Show Draft, Published, Published with unpublished changes, and Archived states.

The identity and draft creation, publish, unpublish, archive/restore, and relational deletion operations need transactions. For Supabase Data API, small PostgreSQL RPC functions created in migrations are appropriate; prefer security-invoker functions with deliberate grants and RLS. Do not expose privileged mutations to anonymous callers. A direct SQL connection would need equivalent authorization and does not automatically carry the Supabase user's JWT context. Consider a revision number or timestamp check for stale edits from multiple tabs (return 409 rather than silently overwrite).

## 4. PostgreSQL schema — recommended concrete model

Separate identity rows from authored versions. A single mutable row with an `is_published` flag would not allow editing an already published project privately.

```mermaid
erDiagram
    PROJECTS ||--o{ PROJECT_VERSIONS : has
    EXPERIENCES ||--o{ EXPERIENCE_VERSIONS : has
    MEDIA_ASSETS o|--o{ PROJECT_VERSIONS : thumbnail
    MEDIA_ASSETS o|--o{ EXPERIENCE_VERSIONS : logo
    PROJECT_VERSIONS ||--o{ PROJECT_VERSION_MEDIA : references
    MEDIA_ASSETS ||--o{ PROJECT_VERSION_MEDIA : included_in
```

### Identity tables

| projects column | Type / purpose |
| --- | --- |
| id | UUID primary key, database generated |
| slug | Text, unique URL-friendly identifier; keep stable once created |
| published_at | Nullable timestamptz; null = not currently published |
| archived_at | Nullable timestamptz; non-null = archived and hidden |
| created_at, updated_at | timestamptz |

`experiences` uses equivalent identity fields without a slug. A public identity is eligible only if published_at is non-null and archived_at is null. Transitions keep publication state consistent with version existence.

### project_versions

Use UUID primary key, project FK, `version_kind` (draft or published), and unique constraint on (project_id, version_kind). Maintain exactly one draft after creation and at most one published snapshot.

| Column | Type / purpose |
| --- | --- |
| id, project_id | UUID PK and FK |
| version_kind | Enum or constrained text |
| title | Text |
| description | Short card description, text |
| project_date | Nullable date; represent month-only dates consistently, e.g. first of month |
| technologies | Text array, default empty |
| award | Nullable text |
| thumbnail_asset_id | Nullable UUID FK to media_assets, only one thumbnail |
| github_url | Nullable text |
| project_url | Nullable text (Devpost/demo/etc.) |
| project_link_label | Nullable text, e.g. Devpost |
| display_order | Integer, nonnegative |
| has_detail_page | Boolean, default false |
| content_markdown | Text, default empty |
| updated_at | timestamptz |
| revision | Optional integer for optimistic concurrency |

Allow incomplete draft content where practical. Require complete validated information on publish. Require nonempty Markdown if the dedicated page is enabled. If disabled, retain authored Markdown privately in the draft; omit disabled documentation and its inline-image references from the public snapshot so direct Data API reads cannot expose it.

### experience_versions

Unique (experience_id, version_kind); equivalent draft/published behavior.

| Column | Type / purpose |
| --- | --- |
| id, experience_id, version_kind | UUID PK/FK, constrained kind |
| organization, role | Text, required to publish |
| location | Nullable text |
| description | Text |
| technologies | Text array |
| logo_asset_id | Nullable media UUID FK |
| organization_url | Nullable text |
| start_date | Date; required for publish |
| end_date | Nullable date; null = Present |
| display_order | Nonnegative integer |
| updated_at | timestamptz |
| revision | Optional integer |

Experience order should normally be reverse chronological with explicit ordering if needed. Validate date ordering.

### Media and admin tables

- `media_assets`: UUID id, bucket, unique immutable object_key, MIME type, byte_size, created_at, nullable archived_at; optionally pending-deletion state for reliable retry. Store metadata/path, not image bytes.
- `project_version_media`: version ID and asset ID join table (unique pair) for Markdown inline image references. Track thumbnail/logo via their foreign keys separately.
- `admin_users`: allowlist as described above.

Use actual SQL migrations, constraints, uniqueness, sensible field limits, foreign keys and indexes on slugs, visibility/list ordering, parent IDs and media references. The transactional lifecycle functions enforce state invariants. No complex version-history system.

### Seed existing portfolio content

Read current `app/content.ts` as authoritative seed data, not older placeholder design text. Retain exact titles, dates, descriptions, technologies, awards, confirmed links and order:

1. ORION
2. Personal AI Chat System
3. FoodGie
4. Playlistify
5. GenAI Genesis experience

Create matching initial draft and published snapshots using a repeatable, non-secret seed process. The real thumbnail may be absent initially. Keep current labeled preview mockups as temporary fallbacks associated by slug, and provide a generic fallback for arbitrary future projects; don't depend on the existing four-project TypeScript union. Preserve existing education, contact info, static About and current public-safe resume PDF in the frontend.

### RLS and grants

Enable RLS on all exposed identity/version/media/link tables; apply least-privilege grants as well as policies.

- Anonymous and non-admin authenticated clients may read only currently published, non-archived identities, their published versions and assets referenced by those publicly visible versions.
- No public drafts, archived rows, disabled detail text, obsolete/unreferenced media or administrator membership details.
- Administrator operations require membership in the allowlist via the verified auth.uid(). No app-managed membership edits.
- Anonymous database role gets only required SELECT privileges, no mutations. Authenticated role receives only needed operations, with RLS blocking non-admin writes.
- Use parent visibility state to gate children and avoid circular parent/version policies. Select explicit public response fields; exposed database views must obey appropriate RLS and grants.
- Restrict RPC execute grants; ensure all protected mutations check administrator authorization even if called directly. Test policies using anonymous, non-admin and admin identities.

## 5. FastAPI endpoint contract

Use consistent `/api` prefix, JSON responses, Pydantic models, UUIDs for admin resources and slug for public project details. Specify exact OpenAPI request/response schemas when implementing.

### Public (no login)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /api/projects | Ordered public card summaries |
| GET | /api/projects/{slug} | Published project details only if enabled |
| GET | /api/experiences | Ordered public experience entries |
| GET | /api/media/{id} | Get/serve media referenced by visible published content only |
| GET | /health | Lightweight health check, no secrets |

Public detail route responds 404 if unknown, draft-only, unpublished, archived or detail-disabled. Public list responses contain no draft/admin data.

### Admin projects

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /api/admin/me | Confirm authenticated administrator membership |
| GET | /api/admin/projects | Active resources and draft/published status |
| GET | /api/admin/projects/{id} | Draft and publication/preview metadata |
| POST | /api/admin/projects | Create stable identity and draft |
| PATCH | /api/admin/projects/{id}/draft | Update private draft, including content and order |
| POST | /api/admin/projects/{id}/publish | Validate and atomically publish |
| POST | /api/admin/projects/{id}/unpublish | Hide public snapshot, retain data |
| POST | /api/admin/projects/{id}/archive | Soft-delete |
| POST | /api/admin/projects/{id}/restore | Restore as draft |
| DELETE | /api/admin/projects/{id} | Permanently delete only if archived |

Provide equivalent list, detail, create, draft patch, publish, unpublish, archive, restore and permanent-delete routes under `/api/admin/experiences`. Reuse sensible lifecycle helpers; avoid unnecessarily generic domain abstractions.

### Archive and media

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /api/admin/archive | Archived projects and experiences |
| GET | /api/admin/media | List usable and archived assets |
| POST | /api/admin/media | Validated multipart image upload; return asset ID |
| GET | /api/admin/media/{id} | Authorized preview/download incl. drafts/archives |
| POST | /api/admin/media/{id}/archive | Archive eligible unreferenced image |
| POST | /api/admin/media/{id}/restore | Restore for reuse |
| DELETE | /api/admin/media/{id} | Permanent delete of archived unreferenced image |

Require auth/administrator on every protected endpoint. A normal delete button on an active content list calls archive, not DELETE. Archived content must be restored before editing/publishing.

### Validation and errors

Use separate Pydantic create/draft patch, public output, admin output, and media/error models. Enforce:

- Nonempty required publication fields, sensible title/description/Markdown length, array limits, valid types, valid dates and ordering.
- Unique valid slug and external HTTP(S) URL validation (prefer HTTPS); reject executable URL schemes.
- Asset existence and valid references, state transition preconditions, required detail content if enabled.
- Frontend catches straightforward errors for usability; FastAPI validates independently; database constraints enforce critical invariants.
- Structured errors with safe code/message/field errors. Use 400/422 invalid input, 401/403 access errors, 404 missing/inaccessible public resource, 409 stale edits/transition conflicts, 502/503/504-style responses for upstream failures as appropriate.
- No raw stack traces, DB error details, tokens or secrets in responses/logs. Timeouts and bounded retries where appropriate; never report success before intended writes commit.

## 6. Image and media management

### Storage and access

- Use a private Supabase Storage bucket, e.g. `portfolio-media`, for project thumbnails, job logos and CMS images. Public buckets would expose draft objects to anyone with their URL irrespective of project visibility.
- Generate immutable object keys, e.g. `projects/<asset-uuid>.webp`; do not overwrite or move files unnecessarily. Database stores metadata/path. Keep the object key stable for restoration.
- Storage RLS: only administrator uploads/manages; public read/signing only for objects referenced by currently eligible public snapshots. No blanket public bucket access/listing or anonymous mutations.
- Use short-lived authorized signed URLs or authorized streaming for image delivery/preview. Do not persist signed URLs in PostgreSQL/Markdown; they expire. Previously issued signed URLs may remain valid until expiry even after unpublishing, so do not claim they are instantly revoked.
- Existing static mascot artwork, site icons and the approved public résumé PDF stay in their current frontend asset locations.

### Upload, replace, retain, archive

1. Select image in admin editor. Show immediate client-side preview; validate obvious file size/type, release local preview object URLs when no longer needed.
2. On explicit upload or save, forward multipart file through Next.js to FastAPI. Backend validates actual image content, size and supported MIME/format (e.g. JPEG, PNG, WebP; reject arbitrary SVG/executable formats). Set a conservative documented limit compatible with hosting and Supabase; consider stripping unnecessary image metadata.
3. Upload new immutable file and record its asset metadata. Associate the new asset with the draft only after success.
4. If upload succeeds but saving fails, retain the old association and clean up or archive the orphaned upload safely.
5. If a published version still uses the original thumbnail, retain it until no longer referenced. An archived resource's images are also retained for restoration.
6. Archive old unused images instead of automatically permanently deleting them. Logical archival is a metadata flag; no physical move is necessary in the private bucket.
7. Restore archived assets for reuse; restoring a media asset does not itself publish it.

Support one main thumbnail per project, with replacement and preview. No multi-thumbnail gallery initially. Inline CMS images/architecture diagrams use the same media library but are separate from the thumbnail.

### Permanent deletion and consistency

- Require explicit confirmation in the Archive UI for permanent deletion of a resource or media.
- Never delete a file referenced by any draft, published/retained snapshot, archived resource, thumbnail, logo or inline CMS document.
- Permanent deletion of a resource removes its relational versions and references. For exclusive now-unused associated media, offer confirmed permanent cleanup; otherwise retain in the media archive. Shared media remains available.
- Explicit media DELETE requires archived and unreferenced status. Prevent a new reference racing with deletion, e.g. mark pending removal transactionally with reference checks before physical cleanup.
- PostgreSQL transactions cannot include an external Storage operation atomically. Handle upload/delete partial failures and orphan cleanup; keep enough metadata for retry and disclose failed physical cleanup. Never directly delete internal Storage catalog rows with SQL instead of the supported Storage API.

## 7. Admin dashboard and CMS

Use a functional private interface consistent with the warm visual identity. No public admin navigation link unless requested; provide logout and view-website action in the dashboard.

### Next.js pages

| Route | Purpose |
| --- | --- |
| /admin/login | Login |
| /admin | Dashboard overview |
| /admin/projects | Manage active projects, status, ordering and actions |
| /admin/projects/new | Create a new draft |
| /admin/projects/[id]/edit | Edit card metadata and thumbnail |
| /admin/projects/[id]/content | **Separate Markdown CMS editing page** for project documentation |
| /admin/experiences | Manage active experiences |
| /admin/experiences/new | Create experience draft |
| /admin/experiences/[id]/edit | Edit experience draft |
| /admin/archive | Archived projects, experiences and media; restore/delete |
| /projects/[slug] | Optional public project detail page |

### Editor requirements

- Project form: title, date, card description, technologies, award, links, display order, thumbnail preview/replacement, and toggle for `has_detail_page`. Link to the dedicated CMS editor for that same draft.
- Experience form: organization, role, dates, location, description, technologies, logo and optional organization link.
- Distinguish Save draft from Publish. Show draft vs published vs pending changes; provide private preview. Publish only the intended reviewed saved draft (if unsaved edits exist, resolve/save them before publishing).
- Allow unpublish, archive, restore-as-draft, and explicitly confirmed permanent delete from Archive.
- Clear loading, success, field validation, and failure feedback; preserve saved content on errors; warn of unsaved edits when practical.
- Numeric order or up/down controls are sufficient for v1; drag-and-drop is optional later.

### Markdown CMS editing page

The dedicated admin page contains an interactive React editor (client component) with a textarea and live preview. Editing is entirely local React state until Save draft. No HTTP request on every keystroke.

- Desktop: split editor and preview; mobile: stacked or editor/preview tabs.
- Store the raw Markdown string in the project draft's PostgreSQL `content_markdown` TEXT column; FastAPI validates and stores it. Do not persist rendered HTML or break each paragraph into a separate DB record.
- Save via the same draft endpoint as card data. Publish copies the reviewed Markdown into the public version together with the other fields.
- Share the same reusable renderer and typography between admin previews and public SSR project pages.
- Use `react-markdown` or equivalent supported library; add plugins for tables and code blocks as appropriate, and `remark-math` + `rehype-katex` for LaTeX math. Confirm installed-compatible versions and official docs. Disable raw HTML and unsafe URL schemes; do not inject arbitrary HTML.
- Initial feature support: headings, paragraphs, bold/italic, lists, tables, fenced code, links, images, inline/display mathematical equations. Architecture diagrams initially can be uploaded images. Native Mermaid rendering and complex WYSIWYG editing are deferred.
- An optional simple toolbar can insert Markdown syntax, but no complex rich-text editor required.
- Reference managed inline images by stable media IDs/routes (e.g. `![Architecture](/media/<asset-uuid>)`), not expiring signed links. Resolve through visibility-checked public/admin preview routes. Record version-to-media references on save; validate references on publish using robust parsing. Public renderer uses published-authorized routes; admin preview uses authenticated routes. No execution of Markdown text.
- If the detail toggle is off, preserve private documentation for future use, but do not expose via the public data API.

### Public project detail page

Use the published slug at `/projects/[slug]`. Render title, date, thumbnail where appropriate, description, technologies, award/links, and published Markdown. Card links to details only if the published toggle is enabled; keep separate external GitHub/Devpost/demo actions.

Example future MNIST detail documentation:

- Motivation and goals
- Neural network architecture
- Mathematical foundations
- Implementation and technical decisions
- Challenges, results, limitations
- What I learned
- Related code and demo links

Unknown, unpublished, archived or detail-disabled projects must return 404. Visitors see no unpublished changes.

## 8. Next.js / FastAPI integration

### Public SSR

- Replace static project/experience imports in the homepage's public data path with a typed server-only API client. Preserve visual components; static profile/contact/resume fields remain in `app/content.ts` or their existing location.
- Next.js server fetches public projects/experience from FastAPI, renders the page request and passes necessary props to genuinely interactive client components. Fetch independent resources concurrently if useful.
- Configure installed Next.js version for request-time/fresh data rather than static generation and stale caching initially. Verify content changes appear on a fresh request without redeploying. Do not require live data retrieval at build time.
- If backend unavailable, provide a useful loading/error boundary or section failure state. Do not silently fall back to stale hardcoded content that may have been unpublished. Never put drafts/admin responses into shared public caches.

### Authenticated admin operations

- Use thin Next.js server operations to forward HTTP requests. Recommended starting pattern: Server Actions for authenticated metadata/forms and a same-origin Route Handler where needed for multipart upload or media serving (respect actual installed upload/body-size and security guidance).
- Verify the server session and administrator membership in Next.js, retrieve the access token and forward to FastAPI. FastAPI always independently verifies identity/permission and data; do not reproduce backend lifecycle rules in Next.js.
- Typed API client centralizes base URL, timeouts, request headers, response parsing and normalized errors. Mark it server-only.
- FastAPI repositories use supported Supabase Python client or explicit asynchronous HTTP calls to Data/Auth/Storage APIs. Select a documented client setup for the installed versions. Use publishable application key plus verified JWT for authorized data calls, not a global mutable auth context. Public calls use anonymous context.
- For private-bucket images, configure allowed remote origins/controlled media route as appropriate for Next.js Image. Avoid arbitrary remote hosts and account for signed URL expiry and caching. Admin preview must not share public caches.

## 9. Environment, setup and deployment

Potential Next.js environment variable names (no real credentials in examples):

```dotenv
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
FASTAPI_BASE_URL=
```

Potential FastAPI environment variables:

```dotenv
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SUPABASE_MEDIA_BUCKET=portfolio-media
APP_ENV=development
```

Only intentionally public values use NEXT_PUBLIC_. The publishable key identifies an application, not a user; RLS and actual verified user tokens enforce permissions. Never commit actual .env files, secrets or database passwords. Document configuration and run/test steps for both services; keep all real credentials private.

Initial hosting candidates: Next.js on Vercel, FastAPI on Render, managed Supabase. Keep costs low/free where possible. The user accepts idle suspension and potentially slower first SSR requests. Verify current hosting limits, payload/timeouts, pricing and free-tier behavior before production configuration rather than assuming perpetual free service. Use HTTPS, correct production base URLs and Supabase allowed Auth redirect/site URLs. Provision the sole admin account deliberately, and review public site indexing before launch; admin routes remain non-indexable. Keep development and production data separate where practical.

## 10. Implementation stages

Implement in small, independently testable stages. At each stage, explain important architectural choices, files affected and how data travels through the system. Avoid unrelated website changes.

### Phase 1 — Database and FastAPI foundation

- Inspect current branch/files; follow AGENTS.md and relevant installed Next.js guides.
- Add backend directory, dependencies, settings, health endpoint and basic tests. Set up Supabase configuration; obtain any necessary project/account setup or credentials safely from the user.
- Create repeatable SQL migrations for identity/version/media tables, policies, constraints, private bucket and atomic lifecycle functions.
- Seed existing approved cards and experience with matching draft/published versions. Verify schema and read access.

### Phase 2 — Public endpoints and SSR integration

- Implement public projects, experiences and published detail/media access with Pydantic output schemas.
- Create server-only typed Next.js API client and replace static homepage project/experience data reads with request-time SSR.
- Preserve existing layout, order, links, imagery fallback, mascot, scroll behavior and résumé.
- Test fresh data after changes, unavailable backend behavior, and no draft/archive leakage.

### Phase 3 — Authentication and authorization

- Provision authorized admin account and allowlist; disable public signup.
- Implement Supabase SSR login/logout/session refresh and protected admin routes.
- Implement independently verified FastAPI authorization; test token expiry/non-admin rejection.
- Test database and Storage policies directly with anonymous/non-admin/admin requests, not just through Next.js.

### Phase 4 — Draft/publishing/archive CRUD and admin UI

- Implement projects/experiences create, draft patch, publish, unpublish, archive, restore, permanent delete with transactions and state checks.
- Construct admin dashboard, lists/forms, status, preview, separate archive page and feedback/confirmation.
- Verify saving a draft never changes the existing live snapshot, and restoring an archived entity never automatically republishes.

### Phase 5 — Media management

- Implement validated uploads, immutable keys, media metadata, private previews/public visibility, local preview before saving, replacement, reference tracking, archive/restore and safe deletion.
- Verify live old thumbnail remains until new draft published; archived resources restore images and unreferenced replaced images are archived.
- Test partial upload/delete errors, shared-reference protections and cleanup/retry.

### Phase 6 — Dedicated detail pages and Markdown CMS

- Implement per-project detail toggle, optional public project route and admin project documentation editor.
- Build textarea/live preview, shared renderer, math/code/table rendering, managed inline images, persistence and private draft preview.
- Verify public SSR uses only published Markdown, no disabled-detail content leaks, and rendering is safe/mobile-friendly.

### Phase 7 — End-to-end tests and deployment

- Run existing frontend `npm run lint`, `npm run typecheck`, and `npm run build`; run Python tests (e.g. pytest) and schema/policy integration tests.
- Verify desktop/mobile public layout and full admin lifecycle.
- Deploy only after authorization/RLS tests pass; configure production environment, Supabase Auth URLs, hosting, and privacy/indexing settings. Document commands and flow in README.

## 11. Acceptance checklist

### Public site and SSR
- [ ] Existing approved website design, animation/navigation, résumé, contact links and current project data preserved.
- [ ] Public homepage uses Next.js request-time SSR -> FastAPI -> Supabase rather than browser-only fetching or build-time-only data.
- [ ] A new publish appears on fresh visitor requests without redeployment.
- [ ] Public API/pages never expose drafts, archived/unpublished resources or disabled documentation.
- [ ] Dedicated details appear only when enabled on the published version; inaccessible detail routes return 404.
- [ ] Backend unavailability/cold start is handled without misleading stale content.

### Authorization and content state
- [ ] Login works for sole authorized admin; no public signup.
- [ ] Missing/invalid/expired tokens rejected (401); valid non-admin tokens rejected (403).
- [ ] Anonymous/non-admin direct Supabase Data API/Storage operations cannot read private drafts/archives or mutate content.
- [ ] Save draft on an already published item leaves its public snapshot unchanged.
- [ ] Publish validates and atomically copies reviewed draft; invalid publish fails without altering public data.
- [ ] Unpublish/archiving hide content; archived entries restore as draft; permanent deletion only after archive plus confirmation.
- [ ] Logout/session expiry handled safely; errors communicate what failed; retry does not accidentally duplicate content.

### CMS and media
- [ ] Live Markdown preview updates locally; saved Markdown persists across refresh/sign-out.
- [ ] Public and admin Markdown render consistently; code, tables, math and managed images work safely.
- [ ] Unsafe Markdown HTML/URLs do not execute.
- [ ] Thumbnail preview before saving; replace affects draft only until publish.
- [ ] Images referenced by live, draft or archived versions survive replacement/restoration.
- [ ] Unused replaced images go to media archive; only eligible archived/unreferenced files may be permanently removed.
- [ ] Private media access protected; signed URL lifetime limitation documented.
- [ ] Shared/reference checks and partial failure handling protect data.
- [ ] Admin pages work on desktop/mobile and show useful status/validation/feedback.

## 12. Finalized decisions vs technical proposals

**Agreed:** Next.js + TypeScript intermediary, SSR, FastAPI, Supabase Auth/PostgreSQL/Storage, sole administrator, projects and experiences, independent saved drafts and published snapshots, separate archive and deliberate permanent deletion, archived images and single replaceable thumbnail with preview, optional dedicated project pages, separate Markdown CMS editor/live preview, math/code support, frontend + backend validation, low-cost hosting candidates.

**Engineering proposals in this brief:** separate identity/version tables, admin allowlist, atomic publication transactions/RPC, private bucket and visibility-checked temporary media access, immutable media IDs/references, Next.js Server Actions and multipart route handler as appropriate, versioned migration/seed workflow. These implement the agreed behavior safely and can be refined if dependencies or hosting constraints require it.

**Out of scope for v1:** public accounts, arbitrary multi-admin roles, full revision history, multi-thumbnail gallery, rich-text/WYSIWYG editing, native Mermaid rendering, dynamically editable general profile/About/résumé, complex cache invalidation, analytics/payment features.

## 13. Official references

Use current official documentation and the installed Next.js guides before writing code.

- Next.js data fetching: https://nextjs.org/docs/app/getting-started/fetching-data
- Next.js server/client components: https://nextjs.org/docs/app/getting-started/server-and-client-components
- Supabase SSR: https://supabase.com/docs/guides/auth/server-side/creating-a-client
- Supabase Python user validation: https://supabase.com/docs/reference/python/auth-getuser
- Supabase JWT: https://supabase.com/docs/guides/auth/jwts
- Supabase API keys: https://supabase.com/docs/guides/getting-started/api-keys
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase Storage access: https://supabase.com/docs/guides/storage/security/access-control
- Supabase Storage asset delivery: https://supabase.com/docs/guides/storage/serving/downloads
- Markdown renderer: https://github.com/remarkjs/react-markdown
- Markdown math: https://github.com/remarkjs/remark-math

This is the backend implementation blueprint. It does not itself create a Supabase project, provision accounts/credentials, change website code, or start a deployment.

