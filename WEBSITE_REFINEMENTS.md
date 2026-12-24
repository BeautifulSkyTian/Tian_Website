# Portfolio Refinement Instructions — Pass 2

**Purpose:** A targeted revision to the working portfolio implementation. Read this alongside `WEBSITE_DESIGN.md`. Where this revision conflicts with older draft content or the robot/progress-bar assumptions, this document takes priority.

**Scope:** Frontend design, artwork, navigation, and portfolio content only. Do not introduce FastAPI, Supabase integration, authentication, persistent storage, or other backend functionality.

## 1. Preserve the existing design

Tianqi is happy with the first implementation. This is a refinement, not a redesign.

- Keep the warm, light-yellow/cream aesthetic, current page hierarchy, spacious layout, typography direction, and responsive project grid.
- Keep the intro, education, experience, projects, About section, and contact actions.
- Keep the regular header visible near the top and the compact scroll indicator after the intro.
- Make only the changes described below. Avoid unrelated redesigns, unnecessary dependencies, or changes to existing functionality.

## 2. Replace the robot with an original anime-inspired chibi mascot

### Art direction

Use the supplied reference image, `image.webp`, as inspiration for the illustration style and proportions, not as an asset to copy directly.

The new character should be a cute, original anime/chibi-inspired mascot. The reference has an oversized head, very small body, fluffy pale hair, animal-like ears and tail, soft expressive eyes, simple clothing, and a gentle muted color palette. Capture that overall feeling while giving the portfolio its own distinctly recognizable character, outfit, silhouette, and details.

Suggested direction (not a fixed character design):

- Large expressive eyes, fluffy hair, animal-like ears, compact body, and small paws/hands.
- Soft hand-drawn outlines, light cel shading, and warm cream/gold/brown accents to complement the existing site.
- An original, approachable, slightly playful expression.
- One design consistently used throughout the portfolio. Do not generate unrelated character variants.

Avoid harsh black backgrounds, heavy detail, overly saturated colors, 3D rendering, text, logos, and watermarks. Preserve transparent negative space so artwork integrates seamlessly into the cream page.

### Generate a consistent artwork set

Use the available image generator, ideally using a single approved character reference as the basis for each subsequent pose. Produce actual transparent PNG or WebP assets, with no visible background rectangle.

1. **Hero illustration — proposed `public/mascot-hero.webp`**
   - Replace the existing hero robot artwork with the chibi character doing something related to software engineering, e.g., coding on a laptop at a little desk.
   - Retain the subtle Toronto skyline motif if it works with the original visual balance.
   - Keep the hero illustration approximately horizontal and use the current hero's existing area; do not enlarge the section just for the artwork.
   - Match the mascot, clothing, hair, and palette of the sprites.

2. **Idle mascot — proposed `public/mascot-idle.webp`**
   - A small standing or relaxed pose with a clear silhouette.
   - Use for the progress marker when scrolling stops and optionally for the header brand.
   - Make the face and basic silhouette readable at approximately 38–48 px.

3. **Pushing-right mascot — proposed `public/mascot-push-right.webp`**
   - Use the exact same character.
   - A convincing low, forward-leaning, almost prone pushing stance facing right: torso low and angled, arms extended toward the right, hands braced at the imaginary edge of the bar, feet planted behind the body.
   - The character should look as though it is exerting light effort to move the bar, not merely walking, floating, or facing the direction.
   - Use a clear side or three-quarter view. Keep the full body and tail inside the transparent canvas.

4. **Pushing-left mascot — proposed `public/mascot-push-left.webp`**
   - Same pushing pose oriented left.
   - Mirroring the right-pushing artwork is acceptable if the character has no meaningful asymmetry or visible text; otherwise generate a consistent left-facing version.
   - Keep the same visual scale, anchor point, and canvas dimensions as the right-facing sprite.

5. **Brand / favicon (optional)**
   - Replace the old robot brand mark with a simplified face or head of the same mascot if readability is good.
   - If changing the favicon, preserve the behavior of Next.js metadata/icon conventions; do not leave an unrelated robot favicon by accident.

### Suggested image-generation prompt for inspiration

> Create an original charming anime chibi mascot for a warm minimalist software engineer's personal portfolio. Use the supplied image only as a style reference for a disproportionately large head, tiny body, fluffy hair, expressive eyes, animal-like ears and tail, and soft muted colors. Design a distinct original character with a cohesive cream, warm brown, and subtle golden accent palette, gentle hand-drawn outlines, and restrained cel shading. Cute, clever, and approachable. Produce a clean isolated full-body illustration with transparent background, balanced proportions, readable silhouette at small sizes, no lettering, no watermark, no frame. Maintain the same face, hairstyle, ears, tail, clothing, and colors across all future pose variations.

After generating the main design, give the generator that approved design as a reference for the hero, idle, and pushing poses; request each pose separately. The push poses must make actual hand-to-bar contact plausible. Do not substitute emojis or Lucide icons for the character.

## 3. Redesign the compact floating progress bar

### Current behavior to retain

The current `app/navigation.tsx` already calculates scroll progress using scroll position / total scrollable distance, switches to compact mode when the intro passes the viewport, and tracks left/right scroll direction. Preserve this foundation.

### Visual changes

- The existing compact bar is only about 310 px wide. Make it noticeably longer on desktop: a starting target is 500–600 px, or roughly 60% of the main content width, whichever fits the current layout. Keep it responsive.
- Keep the bar centered near the top, after hiding the full header. Do not turn it into a sidebar or make it so large that it obscures content.
- Use a soft cream/ivory floating surface, subtle outline, and a golden/ochre progress fill consistent with the rest of the site.
- Increase the track slightly from its current thin line, but keep the overall design compact.
- Place clear section labels around the track. Use the same terminology as the page/navigation.

Example concept (not exact final sizing):

```text
   Intro          Experience           Projects          About me
     |                 |                  |                  |
     [============================]------o------------------]
                                   > mascot pushing forward
```

The section positions should correspond to real page scroll positions, not necessarily four evenly spaced percentages. Labels can be laid out with enough spacing to remain readable. The active section should be visually emphasized with font weight, accent color, or a subtle active marker. Do not rely on color alone.

### Actual section tracking and navigation

- Track the section currently being viewed: **Intro**, **Experience**, **Projects**, **About me**.
- Use the existing section IDs: `intro`, `experience`, `projects`, `about`.
- Compute the active section based on real DOM position (e.g. the last section whose top has crossed a sensible reading line near the top of the viewport). Initialize correctly on direct anchor navigation and handle both scroll directions.
- Ensure the last section becomes active at the bottom of the document even if it is shorter than the viewport.
- Compute progress continuously from actual document height, and recompute after viewport or content-size changes.
- Make section labels/markers clickable and keyboard accessible, allowing visitors to jump to sections after the full header has disappeared. Apply section scroll offsets so content is not hidden behind the floating indicator.
- Keep the back-to-top behavior via Intro or a clear compact control.
- Replace the old single clickable `<a className="meter">` wrapper with an appropriate non-anchor container and real links or buttons. Do not nest anchors within anchors. Preserve keyboard access and use `aria-current` for the active navigation item.

Do not add a résumé marker to the scroll track: the résumé is not a homepage section. Keep the existing résumé link in the main header and intro; optionally preserve access via the compact menu only if it can remain uncluttered.

### Mascot behavior

Connect the actual sprite state to scrolling:

- Scrolling down: show the right-facing pushing pose.
- Scrolling up: show the left-facing pushing pose.
- After scrolling stops (e.g. 120–200 ms idle debounce): show the idle pose.
- Keep the mascot directly at the leading edge of the filled progress bar, with the sprite's hands aligned to that edge in the pushing poses. The character must not float separately from the bar.
- The character should move continuously with scroll progress; do not animate it independently until it drifts away from the real progress.
- Place the sprite so it remains visible at progress 0% and 100%, using appropriate padding/anchor positioning rather than letting it fall outside the indicator.
- Keep the sprite animation short and subtle. The page scroll and the progress computation must remain responsive.
- Clear any idle timers and event listeners when unmounting.

The current CSS flips all images under a direction-marked element; scope sprite orientation rules to the mascot specifically and avoid unintentionally mirroring other icons.

### Mobile and accessibility

- On wide screens display the longer track with all section labels.
- On narrow screens shorten the bar fluidly, reduce sprite size if necessary, and keep labels legible without horizontal overflow; use compact labels or an explicit active-section label if needed, while retaining access to all section anchors.
- Do not overlap section text, project thumbnails, or the viewport edge.
- Keep clickable elements accessible by keyboard, with visible focus indication and appropriate names.
- Respect `prefers-reduced-motion`: show the progress state and current section without decorative movement/pose switching or unnecessary animations.
- Restore the regular header when returning near the top, as the current implementation does.

## 4. Refine icon style

Make section headings, progress markers, and selected decorative actions visually consistent with the new anime/chibi mascot.

- Replace the generic visual tone of the section icons (education, experience, projects, about) with small anime-inspired hand-drawn/sticker-like icons.
- Suggested subjects: a tiny graduation cap or book for education, briefcase for experience, folder or laptop for projects, and a friendly character-related icon for About.
- Use the same soft cream, warm brown, and golden accent colors; keep outlines and rendering style consistent.
- Prefer original generated icons or approved transparent assets. Keep their dimensions consistent and avoid busy decoration.
- Preserve official GitHub/LinkedIn marks and recognizable email, external-link, and navigation action icons. These are functional destinations, not character artwork.
- Keep existing semantic headings and accessible names. Decorative images should use empty alt text if the corresponding adjacent label already explains them.

## 5. Update actual portfolio content using the current résumé

The latest user-provided résumé, `Tian's Resume.pdf`, is the primary factual source. The draft project names and descriptions in the original design brief and current `app/content.ts` should no longer be treated as the definitive featured inventory.

### Education and introduction

Use:

- **Tianqi Pan**
- University of Toronto — St. George, Toronto, ON
- Honours BSc, Double Major in Computer Science and Statistics
- Expected graduation: April 2029
- CGPA: 4.0/4.0
- Arts & Science Internship Program (ASIP)
- Dean's List Scholar (2026)

Fit the information into the existing introduction/education block rather than adding a large new section. The GPA and graduation date may be shown compactly if desired; do not overwhelm the introduction.

Suggested refined first-person intro:

> Hi, I'm Tianqi Pan. I'm a second-year Computer Science and Statistics student at the University of Toronto, interested in AI agents, machine learning, and building reliable software. I enjoy understanding how systems work and turning that knowledge into practical projects.

### Contact and résumé links

- Use the résumé's email as the candidate public email: `pantianqi666@gmail.com` (confirm that Tianqi wants this address displayed publicly).
- The résumé contains a phone number. Do not add it to the homepage or publish a downloadable PDF containing it without Tianqi's explicit approval; prefer a public-safe résumé version if necessary.
- The résumé displays LinkedIn and GitHub links, but the actual destination URLs were not present in the extracted text. Use confirmed URLs from the PDF hyperlinks or Tianqi; do not invent them.
- Keep `resumeUrl` connected to the current draft route until the public résumé PDF is approved and available in `public/`. After approval, update both résumé entry points to the same working URL. If retaining the draft route, update it to match the latest factual content.

### Experience

**Software Engineer — GenAI Genesis**  
Toronto, ON · October 2026–Present

- Develop backend functionality using TypeScript, Next.js, and Supabase, integrating application logic with the existing frontend design.
- Collaborate with designers and developers to turn UI prototypes into functional features for the hackathon platform.

Technology tags: TypeScript, Next.js, Supabase.

Use concise first-person wording or two short bullets. Retain the compact experience layout. Replace the generic organization symbol with the approved GenAI Genesis logo when available.

### Featured personal projects

Replace the four current draft featured cards with the four projects below. Keep the existing two-column layout. Prefer the order shown on the résumé, with the strongest agent-related work first.

#### 1. ORION

**Date:** September 2026  
**Technology tags:** Python, OpenAI API, Playwright, Steel, FastAPI  
**Project link:** Devpost — exact URL needs confirmation.

**Short card copy:**

> An agentic web-research system that decomposes natural-language requests, delegates browser tasks to subagents, and consolidates validated findings. I built the browser subagent and workflow-replay logic.

**Supporting details (use selectively; avoid overloading the card):**

- Co-built by a four-person team in 24 hours.
- Browser subagent uses structured tool calls and an observe–act–verify loop with Playwright and Steel.
- 74 passing tests verified the subagent.
- Ghost API procedural memory enables workflow reuse; verified replay reduced browser-worker model calls from 5 to 0.
- The orchestration/subagent model is described as GPT-5.6 in the résumé.

**Visual:** Use a genuine ORION screenshot or Devpost-approved project image if available. Until then, create a clearly labeled illustrative mockup of a research request, agent/browser steps, and consolidated results. Do not imply mockup text represents a live run.

#### 2. Personal AI Chat System

**Date:** June 2026  
**Technology tags:** FastAPI, Gemini API, SQLite, React  
**Project link:** GitHub — exact URL needs confirmation.

**Short card copy:**

> A deployed full-stack AI chatbot with persistent conversations and a long-term memory pipeline that extracts user preferences and relevant traits for future interactions.

**Supporting details:**

- React frontend, asynchronous FastAPI backend, Gemini API integration, and SQLite-backed conversation persistence.
- Memory extraction and injection of relevant stored context into future conversations.
- Structured REST API validation, async model calls, persistent conversation retrieval, CORS, and differentiated frontend/backend error handling.

**Visual:** Real chat interface screenshot, preferably showing the conversation and memory concept without exposing private user data. Otherwise use a clearly labeled mockup.

#### 3. FoodGie

**Date:** October 2025  
**Technology tags:** Gemini API, Flask, Prompt Engineering, JSONBin  
**Project link:** Devpost — exact URL needs confirmation.

**Short card copy:**

> An AI-powered food inventory platform that extracts food details from photos, stores structured inventory data, and recommends meals. Won Best Use of Gemini API at NewHacks.

**Supporting details:**

- Co-built with a four-person team in 24 hours at NewHacks (250+ participants).
- Multimodal Gemini pipeline extracts food names, quantities, calories, and expiration estimates into structured JSON.
- Prompt and response-processing logic persists inventory and generates meal recommendations.
- End-to-end pipeline validated across 50+ test images.

**Visual:** Real food-upload/inventory interface screenshot or project demonstration. Preserve the existing food-related mockup as a temporary fallback if clearly labeled. Keep the award visible in a tasteful way.

#### 4. Playlistify

**Date:** March 2026  
**Technology tags:** Python, NumPy, Tkinter, NetworkX, Plotly  
**Project link:** GitHub — exact URL needs confirmation.

**Short card copy:**

> A graph-based music recommendation system that creates personalized playlists using genre, energy, popularity, seed songs, and weighted song-similarity relationships.

**Supporting details:**

- Uses an 8,000-track subset of a 1M-song Spotify dataset.
- Vectorized NumPy feature processing and pairwise cosine similarity reduced similarity-graph construction time from approximately 160 seconds to 15 seconds.
- Interactive Tkinter interface and graph-neighbor playlist generation.

**Visual:** Actual graph visualization or playlist interface screenshot; otherwise a clearly labeled illustrative visualization of linked song nodes and recommendations.

### Project content decisions

- ORION and the earlier Argus concept are not assumed to be the same project. Do not rename Argus to ORION while keeping Argus's old scam-detection description.
- The existing MNIST and workout-template projects can remain as optional additional projects later. Do not erase their data from design documentation, but they do not need to occupy featured-card positions now.
- Do not describe the Personal AI Chat System as only a planned project: the résumé explicitly lists it as built and deployed.
- RAG and the more ambitious personal AI agent are future learning directions; don't claim them as existing features of the deployed chat system.
- Prefer actual visuals to generic icons for project cards. No broken or fabricated demo/GitHub/Devpost URLs.
- Keep card descriptions concise; dated, detailed accomplishment descriptions can be used in an expanded project view only if requested later.

### About me

Update the existing About paragraphs so they reflect the résumé and current interests. Suggested text:

> I enjoy understanding how technology works beneath the abstractions, from neural networks and vectorized numerical computation to backend systems and AI agents.
>
> Recently, I've been exploring how language-model agents can use tools, remember useful context, and reuse successful workflows. I'm especially interested in building practical, reliable intelligent systems and continuing to deepen my understanding of machine learning.

Do not add a long skills section purely to repeat tags. If a compact skills list is desired, use the résumé's actual skills:

- Languages: Python, Java, C++, JavaScript, SQL, HTML/CSS
- Frameworks/tools: FastAPI, React, Flask, SQLAlchemy, SQLite, Git, Playwright, Steel
- AI/ML: OpenAI API, Gemini API, NumPy, LLM Agents, Tool Calling, Multimodal AI

TypeScript, Next.js, and Supabase also belong in the GenAI Genesis entry as real role technologies. Do not add technologies as established skills simply because they are future learning goals.

## 6. Files to update when implementing

Review the installed Next.js version's relevant guides in `node_modules/next/dist/docs/` before making code changes, as required by the repository's AGENTS.md.

| Existing file | Expected change |
| --- | --- |
| `app/navigation.tsx` | Longer indicator, active section tracking, accessible section links, direction/idle sprite state, and correct marker anchor |
| `app/globals.css` | Progress-bar dimensions, labels, active state, sprite layout, mobile sizing, reduced-motion handling, and scoped icon styles |
| `app/page.tsx` | Hero artwork, education/profile content, section-heading icons, revised About copy, and optional card date/link presentation |
| `app/content.ts` | Replace featured project data with the résumé-aligned inventory; update experience and confirmed contact details |
| `app/previews.tsx` / `app/previews.css` | Match project visuals to ORION, Personal AI Chat System, FoodGie, Playlistify; preserve accurate mockup labeling |
| `app/resume/page.tsx` | Update fallback résumé content or retire it only after an approved public PDF is available |
| `app/icon.svg` | Optional matching mascot head favicon/brand mark |
| `public/` | New transparent mascot, approved decorative icon assets, and real project images when available |
| `README.md` | Document final asset generation and any still-missing content/links |

Adjust the `Project` ID union and the preview mapping together. Current IDs are `argus`, `mnist`, `food`, and `workout`; every new featured ID needs a matching preview or a supported real-image fallback. Avoid an undefined preview component at runtime. Consider sensible new IDs such as `orion`, `ai-chat`, `foodgie`, and `playlistify`.

Preserve the existing layout and route structure. Do not introduce wider architectural changes merely to support this revision.

## 7. Acceptance checklist

- [ ] Existing warm minimalist homepage is recognizable and not unnecessarily redesigned.
- [ ] Hero illustration and progress sprite visibly share the same original anime/chibi character.
- [ ] The standing, push-right, and push-left poses look consistent and work against the warm background.
- [ ] Full header disappears on downward scroll at the intended threshold and returns near the top.
- [ ] Compact progress indicator is noticeably longer than before, with readable section labels.
- [ ] Actual progress reaches the end at the bottom, and section highlighting follows both directions and anchor jumps.
- [ ] Mascot pushes toward the movement direction, is aligned to the fill boundary, and returns to an idle state.
- [ ] Section navigation works from the compact indicator without nested interactive elements.
- [ ] No horizontal overflow, clipping, or unreadable labels on mobile.
- [ ] Reduced-motion and keyboard navigation behavior are preserved.
- [ ] The four featured cards accurately reflect the current résumé, including the correct project names and stack.
- [ ] No private phone number, fabricated metric, invented link, or misleading screenshot is exposed.
- [ ] The existing résumé action remains functional.
- [ ] Run `npm run lint`, `npm run typecheck`, and `npm run build`; address regressions.
- [ ] Visually test desktop and narrow mobile layouts, plus scrolling in both directions.

## 8. Remaining inputs

- Approve the original mascot concept and generated pose assets.
- Confirm public email, exact GitHub/LinkedIn/Devpost URLs, and the public-safe résumé document.
- Provide real screenshots or approved demo images for the four featured projects.
- Confirm the GenAI Genesis logo to use.

No backend or authentication work is requested in this revision.
