# Website Performance Optimization — Implementation Instructions

## 1. Objective

Improve the performance and responsiveness of the existing portfolio website, particularly:

- Administrator login.
- Navigation within the admin dashboard.
- Opening project and experience editors.
- Retrieving database and media content.
- Providing visual feedback during loading.

Maintain the existing technology stack:

- Next.js and TypeScript
- FastAPI and Python
- Supabase Authentication, PostgreSQL and Storage

All existing functionality, security measures, and visual designs should be preserved unless explicitly mentioned below.

Before implementation, inspect the current code, `AGENTS.md`, `README.md`, `BACKEND_DESIGN.md`, and the relevant installed Next.js documentation. Explain the intended changes and affected files before editing. Prefer focused changes over unnecessary restructuring.

## 2. Optimize authentication and authorization

### Current problem

The application makes redundant remote authentication and authorization requests across Next.js, FastAPI, and Supabase. Opening a project editor can currently result in nine Supabase requests, excluding additional session refreshes and image requests.

### Required changes

- Verify the signing-key configuration of the existing Supabase project.
- If asymmetric JWT signing is supported, implement local cryptographic JWT verification using a maintained library and trusted Supabase public signing keys (JWKS). Cache the signing keys appropriately and support key rotation.
- Validate the JWT signature, expected signing algorithm, expiration, issuer, audience, and user identity.
- Continue using Supabase's existing session cookies and token-refresh mechanisms.
- Consolidate redundant identity and administrator membership checks across Next.js and FastAPI.
- Avoid calling `/api/admin/me` before every protected API request when the subsequent endpoint independently performs the necessary authentication and authorization.
- Keep the initial login authorization check and meaningful error handling. Use request-scoped reuse of verification results where appropriate; do not trust an unverified cookie or persist a blanket authenticated flag.

### Intended architecture

```mermaid
flowchart TD
    A[Administrator logs in] --> B[Supabase Auth]
    B --> C[Issue access and refresh tokens]
    C --> D[Store session securely]
    D --> E[Next.js receives protected request]
    E --> F[Verify JWT locally]
    F --> G[Forward JWT to FastAPI]
    G --> H[FastAPI verifies JWT independently]
    H --> I[Enforce administrator authorization]
    I --> J[(Supabase PostgreSQL)]
```

### Security requirements

- FastAPI must independently verify authentication rather than blindly trusting Next.js.
- Preserve the existing `admin_users` authorization mechanism, Row Level Security and Storage policies.
- Keep the user's access token attached to authorized Supabase operations so existing RLS rules remain effective.
- Do not expose private signing keys, service role keys, refresh tokens, or user credentials.
- Do not cache administrator permissions indefinitely or share authentication state between users.
- Handle invalid, expired, and tampered tokens correctly.
- Preserve logout functionality and explicitly account for the fact that locally verified access tokens may remain valid until expiration after session revocation. Retain any stricter session-validation guarantees already required by the application.
- If local JWT verification is unavailable, retain secure remote verification instead of bypassing validation. Do not change production signing-key configuration without approval.

The goal is to eliminate unnecessary **network-based authentication checks**, not authentication checks themselves.

Reference: [Supabase JWT verification](https://supabase.com/docs/reference/javascript/auth-getclaims) and [Supabase sessions](https://supabase.com/docs/guides/auth/sessions).

## 3. Implement HTTP connection pooling

### Current problem

FastAPI creates and closes a new `httpx.AsyncClient` for every outgoing Supabase request. This introduces unnecessary TCP and TLS connection overhead.

### Required changes

Refactor `backend/app/gateway.py` and the FastAPI application lifecycle to use a reusable asynchronous HTTP client.

The client should:

- Be initialized when FastAPI starts.
- Be reused by Gateway instances throughout the application.
- Maintain a pool of reusable HTTP connections.
- Support concurrent asynchronous requests.
- Preserve existing timeout and error-handling behavior.
- Be closed gracefully when FastAPI shuts down.

```mermaid
flowchart LR
    A[FastAPI endpoints] --> B[Gateway]
    B --> C[Shared HTTPX AsyncClient]
    C --> D[HTTP connection pool]
    D --> E[Supabase]
```

This is HTTP connection pooling, not PostgreSQL connection pooling. Our FastAPI application communicates with Supabase through HTTP APIs.

### Security requirements

Each Gateway request must retain its own authentication context.

Although the HTTP client is shared, authorization headers must be passed individually for each request. Never store a user's JWT in mutable global client headers. Ensure that authenticated and public requests cannot accidentally reuse another user's credentials or other authentication state.

Reference: [HTTPX async support and connection pooling](https://www.python-httpx.org/async/).

## 4. Consolidate related backend requests

Analyze the current data-fetching workflows and reduce unnecessary HTTP round trips.

### Project editor

Currently, opening a project editor requires separate requests for project data, available media assets, and repeated authentication and authorization checks.

Consider providing a dedicated endpoint such as:

```http
GET /api/admin/projects/{id}/editor
```

With an illustrative response containing:

```json
{
  "project": {},
  "media": []
}
```

This allows FastAPI to perform authorization once per editor request and retrieve the necessary content together, using parallel database requests where appropriate.

Apply the same principle to other related workflows, such as:

- Experience editing.
- Dashboard summary.
- Creating new drafts.
- Opening the documentation editor.

Do not combine unrelated functionality merely to reduce endpoint count. Keep API responsibilities clear and maintainable. The exact endpoint and response structures should be determined after inspecting the current implementation.

## 5. Optimize Next.js navigation

Replace regular internal navigation anchors with Next.js `Link` components where appropriate.

Before:

```tsx
<a href={base + "/edit"}>Edit & Preview</a>
```

After:

```tsx
<Link href={base + "/edit"}>Edit & Preview</Link>
```

Apply this to internal navigation within the admin dashboard.

### Requirements

- Avoid unnecessary full document reloads.
- Utilize Next.js client-side navigation.
- Use prefetching selectively where beneficial.
- Avoid prefetching every protected editor page if doing so generates unnecessary backend requests.
- Preserve warnings about unsaved changes when navigating away from an editor, including client-side navigation.
- Preserve external links and download links where normal anchors remain appropriate.

Reference: the installed Next.js guides for linking, navigation, and loading states in `node_modules/next/dist/docs/`.

## 6. Implement a reusable mascot loading screen

Create a reusable full-screen loading component using the existing website mascot.

### Visual design

- A minimal background matching the website's existing color palette.
- A horizontally filling progress bar.
- The mascot pushing the progress bar from left to right, with the character aligned to the advancing edge of the fill.
- Reuse the existing `public/mascot-push-right.webp` asset; use the idle pose where appropriate. No new mascot artwork is required.
- Smooth transitions and animation consistent with the website's existing scroll progress animation and visual aesthetic.

The conceptual layout is a centered loading message above a horizontal track, with the fox pushing the golden fill toward its right edge.

### Loading behavior

```mermaid
flowchart TD
    A[User selects a page or signs in] --> B[Display mascot loading screen]
    B --> C[Wait for Next.js and FastAPI responses]
    C --> D{Operation complete?}
    D -->|Pending| C
    D -->|Success| E[Finish progress animation]
    E --> F[Display requested page]
    D -->|Error or cancellation| G[Dismiss loading state and handle outcome]
```

- Begin the animation when a qualifying navigation or operation starts.
- Gradually advance estimated progress while awaiting the response.
- Slow down and stop near 90% if the operation is still pending.
- Complete the progress bar only when the actual operation succeeds and the destination is ready.
- Transition smoothly to the requested page.
- Do not impose unnecessary waiting time after the response is ready.
- Do not display a misleading numerical percentage; the intermediate progress is an animation, not a measurable completion estimate.
- Handle errors and interrupted navigation without leaving the loading screen permanently displayed.
- Support reduced-motion accessibility preferences and accessible loading feedback.

The loading component should be a temporary UI state, not a separate navigable `/loading` page.

### Where loading states should appear

| Operation | Loading UI |
| --- | --- |
| Signing in | Full-screen mascot animation |
| Opening the dashboard | Full-screen mascot animation |
| Opening a project or experience editor | Full-screen mascot animation |
| Opening documentation editor | Full-screen mascot animation |
| Saving a draft | Button-level loading indicator |
| Publishing a project | Button-level loading indicator |
| Uploading an image | Upload-specific loading indicator |
| Archiving or restoring | Button-level loading indicator |

Use Next.js route-level `loading.tsx` components where appropriate, combined with React pending states for form submissions and server actions. Coordinate the loader with route completion and operation results so it never represents an unsuccessful request as successful.

Avoid displaying the full-screen animation for small interactions that do not require a page transition.

## 7. Preserve freshness and security

Do not introduce persistent content caching during this optimization pass.

We should first measure improvements achieved through local JWT verification, reduced redundant requests, connection pooling, and improved navigation.

Continue using uncached, dynamically rendered data where currently required. Published changes should remain visible on subsequent public page requests, and private drafts must remain inaccessible to visitors.

All admin responses must remain private and non-cacheable by shared caches.

Consider public content caching and ISR as a separate future optimization.

## 8. Performance measurement and testing

Record baseline performance before implementing changes. Compare equivalent measurements after implementation.

| Operation | Before | After |
| --- | --- | --- |
| Administrator login | Measure | Measure |
| Dashboard loading | Measure | Measure |
| Opening project editor | Measure | Measure |
| Opening documentation editor | Measure | Measure |
| Number of Supabase requests per editor load | Estimated 9+ from code inspection | Measure |
| Public project retrieval | Approximately 374–461 ms in two previous local API checks | Measure |

Test both development and production builds. Separate first-load compilation delays from normal application and network latency. Report observed results rather than estimating speed improvements as if they were measured.

### Functional regression tests

- [ ] Valid administrator login and logout
- [ ] Rejection of unauthenticated and non-administrator users
- [ ] Expired, tampered, and incorrectly scoped JWT handling
- [ ] Session refreshing and signing-key rotation handling
- [ ] No authorization-header leakage between concurrent or sequential requests
- [ ] Project and experience editing
- [ ] Saving drafts
- [ ] Publishing and unpublishing
- [ ] Markdown documentation editing
- [ ] Image uploads and media protection
- [ ] Archiving, restoring, and deleting
- [ ] Public content visibility and private draft isolation
- [ ] Unsaved-edit warnings during client-side navigation
- [ ] Loading animation success, failure, cancellation, and reduced-motion states

Run the existing linting, type checking, frontend tests, backend tests, database policy tests, and production build. Use isolated test data or mocks where appropriate. Do not modify or delete existing hosted content while benchmarking.

## 9. Implementation order

1. Establish baseline performance measurements.
2. Optimize authentication and authorization checks.
3. Implement HTTP connection pooling.
4. Consolidate related backend data requests.
5. Optimize Next.js navigation.
6. Implement the reusable mascot loading component.
7. Run regression tests and measure performance improvements.
8. Update the relevant technical documentation.

After implementation, provide a summary of modified files, architectural decisions, security considerations, and measured performance improvements.

**Main principle: improve actual performance first, and perceived performance second.** Reduce how long users wait before making unavoidable waiting more pleasant.

Persistent content caching, deployment changes, and database schema redesign are outside this optimization pass. Any additional changes should be discussed separately.
