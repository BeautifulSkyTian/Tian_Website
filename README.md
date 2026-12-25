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

Ember is the fox mascot for the portfolio and admin area. His black hair, ivory forelock, amber eyes, silver ear hoop and oversized black sweater follow the approved Design B illustration.

- [Hero](public/mascot-hero.webp) shows Ember coding in Toronto.
- [Face](app/icon.png) appears in the header, About section and browser tab.
- [Idle](public/mascot-idle.webp) appears when scrolling stops and when reduced motion is enabled.
- [Right](public/mascot-push-right.webp) and [left](public/mascot-push-left.webp) meet the progress marker at the palms. The admin loader uses the right pose.
- The [education](public/education.webp), [experience](public/experience.webp) and [projects](public/projects.webp) illustrations are independent of the mascot.

The built-in image generator used the approved standing portrait as the first reference. The hero and pushing pose also used the previous illustrations as layout references. Sharp sized the transparent assets for the web and mirrored the right pose for the left sprite. Keep the hands flush with the outer edge of the 3:2 sprite when exporting replacements.

<details>
<summary>Ember artwork prompts</summary>

#### Hero

Edit the SECOND image, the existing website hero. Replace its character entirely with Ember from the first reference. Use the FIRST image as the exact approved character and rendering reference. Ember is a masculine anime chibi fox boy. Preserve his identity, tousled near-black hair with exactly one bold ivory forelock, single loop tuft at the crown, cream fox ears with apricot tips and a tiny silver hoop earring on the ear at viewer right, half-lidded sharp honey-amber eyes, straight brows, cold composed unsmiling expression, creamy skin without blush, warm dark-brown line art, smooth opaque cel shading. Same oversized black ribbed high-collar half-zip sweater with silver four-point star zipper, graphite cargo pants and black low-top sneakers with cream soles, one fluffy ivory fox tail tipped caramel gold. Wide horizontal 3:2 canvas. Reproduce the SECOND reference's exact balanced layout, scale, and accessories. Large seated upper body centered slightly right with one tail curling up on right, his head turned slightly LEFT, narrow amber eyes focused down-left at the laptop screen, both hands typing at keyboard, sleeves bunched at the wrists. Laptop to left with gold sparkle emblem. Keep the short wood desk line, potted plant at left, a honey mug and stacked books at right. Preserve sparse thin golden brown single-line Toronto skyline with CN tower, tiny clouds, twinkles and yellow sun in the open space behind the character, just like image 2. Leave air transparent between linework. Ensure dark hair, white streak, black sweater and icy calm expression from image 1, no hood, no smile. Show whole scene including the crown curl and desk edges.  Deliver isolated illustration on a genuine transparent alpha background, no matte, no glow, no vignette, no cast shadow or ground, no sticker outline, no labels, no words or logos. Preserve all outer edges with small clear margins.

#### Idle

Remove the cream background and oval ground shadow from this exact approved standing design, keeping the full body completely unchanged. Use the FIRST image as the exact approved character and rendering reference. Ember is a masculine anime chibi fox boy. Preserve his identity, tousled near-black hair with exactly one bold ivory forelock, single loop tuft at the crown, cream fox ears with apricot tips and a tiny silver hoop earring on the ear at viewer right, half-lidded sharp honey-amber eyes, straight brows, cold composed unsmiling expression, creamy skin without blush, warm dark-brown line art, smooth opaque cel shading. Same oversized black ribbed high-collar half-zip sweater with silver four-point star zipper, graphite cargo pants and black low-top sneakers with cream soles, one fluffy ivory fox tail tipped caramel gold. One full-length character, relaxed stance hands in sweater pocket exactly as shown. Portrait 4:5, keep entire figure including tip of curl, ears, entire tail and shoes.  Deliver isolated illustration on a genuine transparent alpha background, no matte, no glow, no vignette, no cast shadow or ground, no sticker outline, no labels, no words or logos. Preserve all outer edges with small clear margins.

#### Pushing right

Redraw the SECOND reference's EXACT pushing pose, replacing its old character entirely with the FIRST reference character. Use the FIRST image as the exact approved character and rendering reference. Ember is a masculine anime chibi fox boy. Preserve his identity, tousled near-black hair with exactly one bold ivory forelock, single loop tuft at the crown, cream fox ears with apricot tips and a tiny silver hoop earring on the ear at viewer right, half-lidded sharp honey-amber eyes, straight brows, cold composed unsmiling expression, creamy skin without blush, warm dark-brown line art, smooth opaque cel shading. Same oversized black ribbed high-collar half-zip sweater with silver four-point star zipper, graphite cargo pants and black low-top sneakers with cream soles, one fluffy ivory fox tail tipped caramel gold. Landscape 3:2 isolated horizontal full-body pushing sprite for a progress indicator. ONLY the motion and silhouette are from image 2. A low side view facing RIGHT. He leans his body almost horizontally into the effort, folded forward at the waist, both arms outstretched right in front of him horizontally, sweater sleeves pushed to wrists. Visible tiny open hands pressed flat against an invisible wall at the far RIGHT. The palms are the RIGHTMOST point extending beyond the head, hair and ears. His feet are braced far back toward the LEFT and the fluffy cream fox tail with caramel tip trails out to the far LEFT. Eyes narrowed in determined focus to the right, serious cool expression. Both legs and both sneakers must be fully visible, as must ears and tail. No visible wall, no equipment, no action lines or props.  Deliver isolated illustration on a genuine transparent alpha background, no matte, no glow, no vignette, no cast shadow or ground, no sticker outline, no labels, no words or logos. Preserve all outer edges with small clear margins.

#### Face

Make an isolated square head-only favicon of the same approved chibi character, matching the first reference exactly. Use the FIRST image as the exact approved character and rendering reference. Ember is a masculine anime chibi fox boy. Preserve his identity, tousled near-black hair with exactly one bold ivory forelock, single loop tuft at the crown, cream fox ears with apricot tips and a tiny silver hoop earring on the ear at viewer right, half-lidded sharp honey-amber eyes, straight brows, cold composed unsmiling expression, creamy skin without blush, warm dark-brown line art, smooth opaque cel shading.  Show ONLY Ember's head from tips of ears and signature top curl to chin, straight-on eye level. No torso, neck, hands, shoulders, sweater or tail. Big clean silhouette fills the square, centered, very small margins all sides, bold cocoa outlines, simplified details for recognition at 32px, keep the signature silver hoop and white stripe through messy black hair.  Deliver isolated illustration on a genuine transparent alpha background, no matte, no glow, no vignette, no cast shadow or ground, no sticker outline, no labels, no words or logos. Preserve all outer edges with small clear margins.

</details>
