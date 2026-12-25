# Portfolio performance results

The [optimization brief](PERFORMANCE_OPTIMIZATION.md) targets admin latency and public reads without persistent content caching. The largest measured change was the dashboard, which now requests three counts in parallel after a single authorization check.

## Measurements

### Monitoring pass

Local optimized builds used the same loopback servers and 50 ms upstream delay in both runs. The enabled run exercised the actual queue and SQL batch function through a disposable PGlite process. Both runs used PGlite for the report and public reads. These local numbers are separate from the hosted public reads below.

| Request | Collection off, warm median (ms) | Collection on, warm median (ms) | Difference (ms) |
| --- | ---: | ---: | ---: |
| Public projects API | 63 | 63 | 0 |
| Homepage SSR | 78 | 79 | +1 |
| Admin dashboard | 148 | 140 | −8 |
| Monitoring | 147 | 142 | −5 |
| Editor | 139 | 131 | −8 |
| Documentation | 138 | 141 | +3 |
| Sign-in | 151 | 155 | +4 |

Each median uses five warm requests following one cold request. The monitoring page used two upstream calls for membership and the combined report. Public SSR has no synchronous telemetry writes. The differences include machine and scheduling noise. These samples exclude hydration, visitor event delivery, real TLS and pooler overhead, production database load and Storage. They do not establish a speedup or a production latency bound.

Run `backend/.venv/Scripts/python.exe backend/tests/benchmark.py start` followed by the same command with `--monitoring`. Use `start --browser` for the disposable Edge workflow, including event delivery. The fixture overrides monitoring settings and uses temporary credentials. The separate `public` mode below contacts the configured Supabase project and was skipped for this pass.

### Original optimization pass

All times are milliseconds. Each warm result is the median of five consecutive requests after the first request for that operation.

| Operation | Dev before | Dev after | Production build before | Production build after | Warm upstream requests before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sign-in POST to redirect | 470 | 173 | 439 | 156 | 3 → 2 |
| Dashboard | 1,687 | 171 | 1,672 | 141 | 12 → 4 |
| Project editor | 1,340 | 173 | 1,321 | 127 | 9 → 3 |
| Documentation editor | 1,383 | 167 | 1,328 | 140 | 9 → 3 |
| Public projects through FastAPI | 313 | 81 | Same API | Same API | 1 → 1 |

**Admin measurements** used the real Next.js and FastAPI processes on Windows with an isolated Supabase fixture. The fixture uses disposable ES256 credentials, a sample project, an empty media library and a fixed 50 ms delay per upstream request. Calls were counted at the fixture. Timings include complete HTTP responses, excluding browser rendering, client-side navigation, image downloads and any exit animation. The login form was loaded before timing its POST. The dashboard request was timed separately. A fresh access token was used for each sign-in. The first login after the change included key discovery. The first dashboard load also needed one extra key lookup.

**Public projects** used an in-process HTTPX ASGI client calling FastAPI with anonymous reads against the actual hosted Supabase development project. This path is independent of the Next.js build. The five warm reads were 318, 309, 231, 353 and 313 ms before, then 147, 161, 67, 64 and 81 ms after. Connection reuse and network conditions both affect these results. No hosted content was edited.

The production column uses a local optimized build. These small samples describe this machine and workload. They do not predict deployment latency or a live password login. Development compilation, browser caches, machine load, database location, service suspension and media volume can affect interactive timings.

### First requests

| Operation | Dev before → after | Production build before → after |
| --- | ---: | ---: |
| Sign-in POST | 491 → 221 | 436 → 208 |
| Dashboard | 4,357 → 1,022 | 1,764 → 237 |
| Project editor | 1,389 → 268 | 1,372 → 169 |
| Documentation editor | 1,350 → 163 | 1,299 → 147 |
| Public projects | 966 → 617 | Same API |

Next.js reported about 2.4 s of development routing and compilation on the first dashboard GET before, and 761 ms after. Build artifacts were reused across runs, so first-load compilation is reported separately. Neither warm medians nor first requests include process startup or the production build step.

## Implementation

- [Next.js session handling](lib/auth.ts) uses the Supabase SDK's [getClaims](https://supabase.com/docs/reference/javascript/auth-getclaims) with the current access token. [Proxy](proxy.ts) refreshes cookies and redirects missing sessions before streaming. Server pages, actions and private image handlers verify the token before forwarding it. The login action retains its explicit membership check.
- [FastAPI token verification](backend/app/tokens.py) uses [PyJWT](https://pyjwt.readthedocs.io/en/stable/api.html) with ES256 pinned to the project's published P-256 configuration. Both servers check expiration, issuer, audience, authenticated role and user UUID. FastAPI caches only public signing keys for five minutes per worker and refetches on an unknown key ID. It falls back to a verified Supabase user lookup when discovery is unavailable, requiring a matching subject and valid scope. Signature failures with a known key are rejected. Key URLs come from server configuration. See [Supabase signing keys](https://supabase.com/docs/guides/auth/signing-keys).
- [FastAPI lifespan](backend/app/main.py) creates and closes one [HTTPX connection pool](https://www.python-httpx.org/async/) per worker. [Gateway](backend/app/gateway.py) supplies the bearer header per request. The shared client discards cookies, uses a 12-second timeout and keeps at most 15 idle connections for 30 seconds. It allows up to 50 connections at a time.
- [Content routes](backend/app/content.py) provide `GET /api/admin/summary` using parallel HEAD counts. The project and experience `/{id}/editor` routes fetch one draft and available media concurrently. The documentation editor uses the project endpoint. New drafts fetch only available media. Archive reads return archived entries and archived media together. The existing single-resource endpoints remain available.
- [Admin navigation](app/admin/transitions.tsx) uses Next.js links with protected prefetch disabled. Editors warn about unsaved changes on internal links, history traversal, sign-out and page unload. The persistent layout coordinates sign-in and the route loading fallback. The fox follows the golden edge to at most 90% until a successful destination renders. Failures and cancellations dismiss the overlay. Reduced motion uses the idle fox. Saving, publishing, uploads and archive operations keep feedback local to the relevant controls.

No content or membership decisions are persisted in the pool or key cache. Every protected endpoint checks current membership and forwards the original user token for row-level security. Sign-out clears the local session. An already issued access token can remain valid until expiration after revocation. Removing the admin membership denies subsequent privileged requests independently of token expiry. See [Supabase session behavior](https://supabase.com/docs/guides/auth/sessions). No database migrations, project signing changes or deployment changes were made for this pass.

## Reproduce

Install dependencies as described in the [README](README.md). Run these commands one at a time from the repository root. Stop any other Next.js dev server for this checkout before running the development fixture. The admin fixture binds only to loopback on ports 34191, 18080 and 18081. The production fixture builds in a temporary directory. The browser tests use headless Edge by default. Set `PORTFOLIO_BROWSER=chrome` to use installed Chrome.

```powershell
backend/.venv/Scripts/python.exe backend/tests/benchmark.py public
backend/.venv/Scripts/python.exe backend/tests/benchmark.py dev
backend/.venv/Scripts/python.exe backend/tests/benchmark.py start
backend/.venv/Scripts/python.exe backend/tests/benchmark.py dev --browser
backend/.venv/Scripts/python.exe backend/tests/benchmark.py start --browser
```

[Browser checks](backend/tests/navigation.mjs) deliberately slow the fixture, refresh a near-expiry session, submit invalid and valid sign-ins, navigate between protected pages, cancel unsaved edits, save Markdown, interrupt a navigation, simulate an upstream error and sign out. They also check reduced motion, mobile layout behavior and mascot alignment. These checks run separately from the timed samples. See the [verification commands](README.md#verification) for unit, database and integration tests.

## Final checks

The normal production build, TypeScript, ESLint, Ruff, 17 frontend tests, 20 Python tests and the isolated PostgreSQL policy suite passed. Browser checks passed against both development and production builds. Deliberately leaving a streamed response early produced a server-side stream-write error in the Next.js development log. The browser returned to the editor, dismissed the overlay without completing it and reported no page errors. Normal navigation completed without that log.

The final anonymous read returned the same IDs and order through Supabase and FastAPI, with four public projects and zero public experience entries. The hosted admin password and private portfolio data were not used for these tests.
