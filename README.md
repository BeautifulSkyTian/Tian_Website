# Tianqi Pan’s portfolio

The site follows the [design brief](WEBSITE_DESIGN.md), [refinements](WEBSITE_REFINEMENTS.md) and [backend plan](BACKEND_DESIGN.md). Next.js renders projects and experience on each request. FastAPI reads published snapshots from Supabase PostgreSQL. The profile, contact links, artwork and public résumé stay in the frontend.

## Run locally

Use Node.js 22, npm and Python 3.12. Run these commands in PowerShell from the repository root to install the dependencies on a fresh machine.

```powershell
npm ci
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
```

The current workspace points to **BeautifulSkyTian's Project** in **Personal Website**. This is the **live database**. Changes made in the local CMS affect the deployed site. Use the disposable fixtures for tests and keep collection disabled locally.

On a fresh checkout, copy [the frontend example](.env.example) to `.env.local` and [the API example](backend/.env.example) to `backend/.env`. Fill in the same Supabase project URL and publishable key in both files. Keep `FASTAPI_BASE_URL=http://127.0.0.1:8000` and the private bucket name `portfolio-media`. Both local configuration files are ignored by Git. Keep database passwords, service keys, user tokens and passwords out of source control and frontend variables.

Start FastAPI in one terminal.

```powershell
backend/.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload --reload-dir backend/app --no-access-log
```

Start Next.js in another terminal.

```powershell
npm run dev -- --hostname 127.0.0.1
```

Open the [portfolio](http://127.0.0.1:3000/), [admin sign-in](http://127.0.0.1:3000/admin/login) or [FastAPI docs](http://127.0.0.1:8000/docs). The [health endpoint](http://127.0.0.1:8000/health) checks the API process. The [projects endpoint](http://127.0.0.1:8000/api/projects) also checks database connectivity. The homepage shows a section error if a content request fails.

## Supabase setup

The four [migrations](supabase/migrations), including [private monitoring](supabase/migrations/20261225023429_private_monitoring.sql), are applied to the live project. The original seed has already run. See the [monitoring runbook](MONITORING.md) before enabling optional collection. For a **new, empty** Supabase project, apply reviewed migrations in filename order, then run the seed once. The seed supplies four projects and one experience. It skips existing IDs but can recreate a permanently deleted seed entry.

### Set up the single administrator

1. In [Auth providers](https://supabase.com/dashboard/project/mjaatqkowpadgvzjfpli/auth/providers), keep email/password enabled, turn off **Allow new users to sign up**, and save.
2. In [Authentication → Users](https://supabase.com/dashboard/project/mjaatqkowpadgvzjfpli/auth/users), use **Add user → Create new user** for your own email, set a private password and confirm the account. Verify the email and copy the user UUID.
3. As the database owner, run the following once in the [SQL editor](https://supabase.com/dashboard/project/mjaatqkowpadgvzjfpli/sql/new) after substituting the verified UUID and email. Expect one returned UUID on first setup. If no row is returned, check the account, confirmation and existing membership before proceeding.

```sql
insert into public.admin_users (user_id)
select id from auth.users
where id = '<verified-user-uuid>'::uuid
  and lower(email) = lower('<verified-email>')
  and email_confirmed_at is not null
  and deleted_at is null
on conflict do nothing
returning user_id;
```

Membership is tied to the UUID. Only one membership can exist. There is no application route to create users or grant access. [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client) manages the server session. Login checks membership via `/api/admin/me`. After login, Next.js verifies the current access token, and each protected FastAPI endpoint independently verifies it and checks membership before reading or writing. FastAPI passes the same token to database and Storage requests. Public reads use the publishable key alone. The migrations implement [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [Storage access policies](https://supabase.com/docs/guides/storage/security/access-control).

## Performance and authentication

See [the measurements and test commands](PERFORMANCE_RESULTS.md) for the development and production comparisons. Update the packages with `npm ci` and `backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt` when upgrading an existing checkout.

The development project publishes an ES256 key. Both servers expect this algorithm and an authenticated user from the configured issuer. The proxy refreshes cookies. The application verifies the access token separately. After logout or revocation, a previously issued token may remain usable until expiry. The API checks current admin membership on every protected request. Removing membership blocks subsequent admin requests. See [Supabase session lifetimes](https://supabase.com/docs/guides/auth/sessions).

## Editing and publishing

- Open [the dashboard](http://127.0.0.1:3000/admin) to manage projects, experiences, media and the archive. Edit contact and résumé links in `app/content.ts`.
- Projects and experiences share `entries` and `entry_versions`, distinguished by `kind`. Each entry has a draft and at most one published snapshot. Choose a permanent slug for a new project. Lower display orders appear first.
- **Save draft** preserves the public version. Review the saved card and documentation before choosing **Publish saved draft** from the list. Publishing copies the saved revision in one transaction. If another tab has changed it, copy your unsaved edits before reloading and reconciling them.
- **Documentation** opens a separate Markdown editor with local preview. Use tables, fenced code, `$inline math$`, `$$display math$$` and managed images such as `![Diagram](/media/<asset-uuid>)`. The shared [react-markdown](https://github.com/remarkjs/react-markdown) renderer skips raw HTML and uses [remark-math](https://github.com/remarkjs/remark-math) and KaTeX. Enable the detail page on the project card and publish to make `/projects/<slug>` available. Publishing with the toggle off keeps the documentation private.
- **Unpublish** hides an entry. **Archive** removes it from active lists and public view. Restoring returns it to draft status. Permanent deletion requires confirmation in Archive and removes both versions.
- Upload still PNG, JPEG or WebP images up to 3 MiB and 16 megapixels. FastAPI validates and re-encodes each as WebP. Next.js accepts 4 MB action bodies for multipart overhead. Images stream through visibility-checked public or admin routes. The site stores stable IDs and issues no signed URLs.
- The database retains images referenced by drafts, retained snapshots and archived entries. Replacing the last reference archives the old image. Failed saves attempt to archive new, unused uploads and restore them on retry. If you abandon an edit or lose connectivity, review **Media** for unattached or interrupted uploads. Archive unused files there. Retry incomplete physical deletion in **Archive**. Only unreferenced, archived images can be permanently removed.

## Unsaved edits and monitoring

The CMS prompts before leaving an edited card or Markdown draft, including sign-out. **Keep editing** and Escape retain local changes. **Discard changes** proceeds once without saving, publishing or deleting uploads. A save or upload blocks conflicting navigation. In browsers with cancellable same-document [Navigation API traversal](https://developer.mozilla.org/en-US/docs/Web/API/Navigation/traverseTo), Back and Forward resume by history entry key. Other traversals can require synchronous confirmation. A browser can still show or suppress its own [unload prompt](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event) on refresh, tab close or document departure.

Open [Monitoring](http://127.0.0.1:3000/admin/monitoring) after signing in. The report uses UTC and defaults to the last seven calendar days. Inventory and committed activity require the new migration. Background metrics and anonymous observations start disabled. Follow [setup, privacy and verification](MONITORING.md) before enabling either.

## Verification

Run from the repository root with both sets of dependencies installed. The database tests apply the migrations and seed to an isolated PostgreSQL instance in memory. The Python integration test uses that same setup with a simulated Auth identity. These checks do not edit hosted data.

```powershell
npm run lint
npm run typecheck
npm run test:ui
npm run test:db
npm run build
Push-Location backend
.venv/Scripts/python.exe -m pytest -q
Pop-Location
```

For a manual check on a separate test project, sign in as the verified admin. Create a temporary draft, upload a thumbnail and save Markdown. Confirm the draft is hidden in a signed-out browser. Publish with details enabled and refresh the public page. Edit the draft again and check that the published version is unchanged. Unpublish and confirm the detail page and exclusive image are inaccessible. Test archive, restore and sign-out. Limit cleanup to temporary test records.

## Before publishing

- Use separate production data, HTTPS service URLs and the correct Supabase Auth site and redirect URLs. Set `APP_ENV=production`. Check hosting costs, cold starts, timeouts and request size limits. Enforce an upload body limit at the API ingress. Keep admin responses uncached and non-indexable.
- The GenAI Genesis symbol is a placeholder. Replace it with the approved logo when available.
- The four labeled mockups in `app/previews.tsx` are illustrative. Replace them with approved project screenshots when available.
- Both résumé buttons open `public/Tianqi-Pan-Resume.pdf` through `resumeUrl` in `app/content.ts`. The former `/resume` address redirects to it. Keep the private original outside the project and check replacement PDFs for private details and working hyperlinks.
- Review the noindex setting in `app/layout.tsx` before launch.

## Navigation

The section links use the same scroll padding as the progress calculation. Section positions are measured on load and resize. The mascot follows the exact fill boundary, resting 170 ms after movement ends. Reduced motion keeps the idle pose and disables smooth scrolling.

## Artwork

The built-in image generator created the original fox based on a user-supplied style reference. The approved idle pose served as the character reference for the hero, pushing sprite and icon sheet. Transparent images were optimized with Sharp, including a mirrored left pose for consistent hand placement.

- [Hero](public/mascot-hero.webp) and [idle](public/mascot-idle.webp)
- [Pushing right](public/mascot-push-right.webp) and [pushing left](public/mascot-push-left.webp)
- [Education](public/education.webp), [experience](public/experience.webp), [projects](public/projects.webp), and [face for the brand, favicon and About section](app/icon.png)

### Idle prompt

Use case: illustration-story. Single transparent full-body IDLE mascot sprite for a personal website, original cozy anime chibi illustration. Image 1 is ONLY a style and proportion reference. Design a distinct new fluffy cream fox student with an enormous head (about 60% height), fluffy vanilla ivory hair with a curled tuft above the bangs, two large triangular fox ears with honey caramel tips and peach insides, expressive deep chestnut eyes with warm amber highlights, rosy cheeks, small cheerful smile, and a single big fluffy curled ivory fox tail with a golden caramel tip. Tiny body, oversized sunny honey-yellow hoodie with brown drawstrings and a small white four-point star on the chest, cocoa shorts, little brown ankle boots. Seated? NO. Standing upright relaxed facing viewer, little paws visible at sides, feet together. Hand drawn confident smooth expressive cocoa outlines, restrained cel shading, muted light palette, simple and legible at 48 pixels. Center the entire isolated body with small clear margins, no clipping, transparent background, NO shadow, no ground, no other items, no writing or watermarks or stickers. Single character only.

### Hero prompt

Use case: illustration-story. Image 1 is the exact approved original fox mascot to draw. Make a horizontal 3:2 transparent-background spot illustration for a minimalist student developer's portfolio. Keep exactly this face, hair curl, caramel tipped ears, amber eyes, creamy fluffy hair, yellow hoodie and tail. The same chibi fox happily coding at a small laptop with a simple four-point golden star on the lid. Both tiny paws near keyboard, character looking down towards the left. A warm brown short desk line, honey mug with steam, tiny leafy plant, two books. In the open negative space behind them, a sparse light caramel fine-line sketch of Toronto skyline, iconic CN tower on left, tiny clouds, yellow sun, a few golden sparkles. Main character large, center slightly right, dominant, laptop on left. Keep the adorable soft anime cel shading and warm brown outlines. Wide compact composition, no desk legs, nothing cropped or touching edges. Transparent negative space, no background rectangle or sky fill, no text, no watermark or logos.

### Push prompt

Use case: illustration-story. Draw a single isolated full-body game sprite of exactly the original cream fox character from image 1, doing a new pose. Horizontal canvas. A dynamic PUSHING pose in side view facing RIGHT. Crouch very low, body almost horizontal with tiny boots braced against ground to the LEFT, golden tipped fluffy tail trailing to left. Lean forward straining hard, BOTH arms reaching out forward to the RIGHT past face, with open little hands pressed flat against an invisible vertical wall on far right. BOTH HANDS MUST BE THE RIGHTMOST POINT of the entire silhouette, at equal x position near bottom right. NO actual wall or objects. Endearingly determined effort expression, scrunched eyes. Same big head chibi proportions, ears, hair tuft, yellow hoodie, cocoa shorts, boots, palette and line quality as reference. Keep entire figure visible, no background, ground or shadows, no extra objects, no text, no frames, no border. True alpha transparent background with small margins.

### Icon sheet prompt

Use case: logo-brand. Create a square transparent 2x2 sheet of exactly four separate miniature hand drawn cute portfolio stickers. Each item centered in its own equal square quadrant, plenty of clear margin around every object. Upper left: a chocolate brown graduation cap with golden tassel sitting atop a small ivory book. Upper right: a caramel leather briefcase with gold clasp and top handle. Lower left: open yellow file folder with white pages and a single white star. Lower right: close-up head only of the exact same smiling fox mascot as image 1, no body. Match image 1 warm brown expressive bold outlines, cream and gold colors, soft minimal anime cel shading, charming simple chunky silhouettes readable at 32px. All icons equally large in their quadrant with room between, no panels, no grid lines, shadows, lettering, labels, logos, watermark or background. Transparent alpha only.
