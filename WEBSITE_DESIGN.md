# Tianqi Pan — Personal Website Design Brief

**Status:** Initial design agreement (December 2026)  
**Scope:** Visual design, content organization, and frontend interaction. Backend, database, authentication, API, and deployment decisions will be documented separately later.

## 1. Design goals

Build a modern, minimalist personal portfolio with an emphasis on showcasing engineering projects. The site should help recruiters, interviewers, and other visitors quickly understand who Tianqi is, what he has built, and his interests in software engineering, AI agents, and machine learning.

- Prioritize readability, professional presentation, and effortless navigation.
- Make project demonstrations the main visual attraction.
- Keep the interface simple, warm, and comfortable to look at.
- Provide enough technical depth to distinguish the site from a conventional résumé.
- Add personality through a small, playful scrolling mascot rather than excessive animations.

## 2. Visual direction

### Overall aesthetic

- Modern minimalist + visually focused project showcase.
- Warm, light yellow/cream background instead of stark white.
- Dark, readable text with understated secondary text.
- Clean typography, generous but purposeful spacing, subtle borders, and modest corner rounding.
- Avoid heavy gradients, glass effects, excessive shadows, decorative badges, intrusive animations, or a cluttered dashboard appearance.
- Project imagery should stand out against the calm overall palette.

### Proposed color palette

The warm yellow direction is agreed upon. The following exact colors are initial candidates and may be adjusted when we see the actual design.

| Role | Color | Hex |
| --- | --- | --- |
| Page background | Warm pale cream-yellow | `#FFF9E8` |
| Card surface | Light ivory | `#FFFDF5` |
| Primary text | Warm charcoal | `#292720` |
| Secondary text | Muted warm gray | `#625E52` |
| Borders / dividers | Soft beige | `#E5DDC7` |
| Accent | Muted golden ochre | `#96702B` |
| Strong button background | Deep warm charcoal | `#343027` |
| Button text | Cream white | `#FFFDF5` |

Use the accent sparingly for active states, links, and the scroll progress indicator. Text and interactive states must remain legible against the warm backgrounds.

### Typography and components

- Use a clean, modern sans-serif (e.g., Geist or Inter; final font choice is open).
- Name and section headings should be visually distinct, with a clear hierarchy.
- Use restrained rounded corners and consistent card padding.
- Use real screenshots, project demonstrations, and authentic organization logos whenever available.
- Prefer simple iconography for contact links and project actions.
- Maintain a cohesive look across desktop and mobile. Light theme is the initial priority; dark mode is not yet required.

## 3. Homepage structure

The homepage is a vertically scrolling overview, in this order:

1. Navigation header
2. Introduction and education
3. Experience / work
4. Personal projects
5. About me
6. Footer

The introduction should be compact enough that a desktop visitor can begin seeing the experience section without scrolling excessively.

### Desktop layout sketch

```text
+---------------------------------------------------------+
| Tianqi Pan            Experience  Projects  About Resume  |
+---------------------------------------------------------+
| INTRODUCTION                                            |
| Name / short introduction                 [Photo?]      |
| UofT · Computer Science & Statistics                    |
| ASIP · Dean's List Scholar                              |
| GitHub · LinkedIn · Email · View Resume                 |
+---------------------------------------------------------+
| EXPERIENCE                                              |
| [Logo] Organization · Role               Dates         |
|        Description / accomplishments                    |
|        Technology tags                                  |
+---------------------------------------------------------+
| PERSONAL PROJECTS                                       |
| +------------------------+ +-------------------------+  |
| | Demo image             | | Demo image              |  |
| | Project title          | | Project title           |  |
| | Description            | | Description             |  |
| | Skills · Demo · GitHub  | | Skills · Demo · GitHub   |  |
| +------------------------+ +-------------------------+  |
+---------------------------------------------------------+
| ABOUT ME                                                |
| Interests · direction · personal background             |
+---------------------------------------------------------+
| Contact information / social links                      |
+---------------------------------------------------------+
```

## 4. Navigation header

At the top of the site, display:

- The name **Tianqi Pan**, functioning as a link back to the top.
- **Experience** (work experience section).
- **Projects** (personal projects section).
- **About** (personal background section).
- **Résumé** (an easy-to-access résumé link).

Initially, the section links should take visitors directly to the relevant homepage section. The résumé should also have a prominent link in the introduction. Any dedicated pages or further navigation can be refined as content grows.

On mobile, compact navigation should remain easy to find and operate without crowding the small screen.

## 5. Introduction and education

### Introduction

Give visitors essential information immediately:

- Name and a short introductory statement.
- Current status as a Computer Science and Statistics student at the University of Toronto.
- Primary interests: AI agents, machine learning, software engineering, and backend systems.
- Toronto, Canada (if location is displayed).
- Direct GitHub, LinkedIn, and email links, with recognizable icons and accessible labels.
- A prominent **View résumé** action.
- Optional personal portrait, positioned alongside the introduction if a suitable photo is available.

The final introduction copy and contact URLs should be supplied or confirmed before publication. The section should feel approachable and confident without making inflated claims.

### Education

Education belongs near the top, integrated into or immediately beside the introduction, rather than occupying a large standalone section.

Display:

- University of Toronto (St. George).
- Double Major in Computer Science and Statistics.
- Arts & Science Internship Program (ASIP).
- Dean's List Scholar.

An authentic university mark or a simple education icon may accompany this compact block. The exact arrangement and whether to display dates remain open.

## 6. Experience / work section

Use a compact, reverse-chronological vertical list. It should scale naturally as new internships and roles are added.

Each experience entry should include:

- Organization logo or representative icon.
- Organization name.
- Role / position.
- Start and end dates (or Present).
- Brief description of responsibilities, work, achievements, or impact.
- Relevant technologies used, presented as subtle labels if useful.
- Optional location and external organization/team link.

Use a concise description by default, with more detail only when it adds meaningful context. Clearly explain Tianqi's actual personal contributions rather than just describing the organization.

Initial example: GenAI Genesis — Software Engineer (October 2026–Present). Final descriptions must be factually verified before publishing.

## 7. Personal projects section

This is the central visual showcase of the website.

### Desktop and mobile presentation

- Desktop: a responsive two-column grid of project cards.
- Mobile: a single-column list of cards.
- Use consistent thumbnail aspect ratios, with sufficiently large demonstration images.
- Cards should have subtle borders and restrained hover effects without excessive animation.

### Project card contents

Each card should contain:

1. A clear demo screenshot, project preview, or meaningful visual.
2. Project name.
3. Short description of what the project does and the problem it solves.
4. Tianqi's individual contribution, especially for team/hackathon work.
5. Relevant technologies and skills.
6. GitHub/repository link when available.
7. Live demo or project link when available.

Reserve space for project outcome, award, or impact only when meaningful and factual. Avoid empty or broken links when a repository or demo does not exist.

### Optional deeper project views

A project card may open a dedicated detail page in the future. If selected, a detail view could explain motivation, architecture, implementation, technical decisions, results, limitations, team contributions, and demos. This is a proposed enhancement, not a requirement for the initial visual prototype.

Potential projects to showcase include Argus, the MNIST neural network from scratch, and the award-winning food analysis hackathon project. Their content, imagery, and publication readiness should be confirmed separately.

## 8. About section

The About section should complement, rather than repeat, the introduction.

Possible content:

- Longer personal and engineering background.
- Interest in AI agents, intelligent systems, ML, and backend engineering.
- What Tianqi is currently learning or building.
- Career direction and personal interests.

Keep it sincere and reasonably concise. The exact text and any imagery remain open.

## 9. Scrolling progress bar and mascot

This is the site's distinctive playful interaction.

### Behavior

- At the very top of the homepage, show the regular navigation header.
- As the visitor scrolls down (proposed transition: after the introductory area), hide the full header and replace it with a small, floating horizontal progress indicator.
- The filled portion advances continuously as the visitor scrolls down and decreases as they scroll up.
- Progress represents the current scroll position across the scrollable page; the bar should reach 100% at the bottom.
- A small cartoon character appears at the edge of the filled progress bar, visually pushing or moving it left and right.
- When scrolling down, the character faces/moves right. When scrolling up, it faces/moves left.
- When the visitor returns to the top, restore the normal navigation header.
- The progress bar should be compact, non-intrusive, and visually consistent with the warm palette.

### Concept sketch

```text
Intro          Experience         Projects           About
[===================][little mascot]--------------------]
                     ^ current scroll position
```

Possible mascot designs: a mini robot, a small pixel-art character, or a custom personal mascot. The final character, illustration style, and animation details have not been decided.

### Optional navigation enhancement

Clickable section markers could allow visitors to jump to Intro, Experience, Projects, or About after the full header disappears. A small menu or back-to-top control is another possible secondary navigation solution. Ensure that the site remains easy to navigate even while the regular header is hidden.

### Interaction constraints

- Keep the mascot subtle and do not cover content or navigation.
- Avoid continuous motion when the visitor is not scrolling.
- Use smooth movement without delaying actual scrolling or causing layout shifts.
- Respect reduced-motion preferences; progress and navigation should still function without animation.
- On mobile, maintain a compact indicator and adequate touch targets.

## 10. Footer

Use a minimal footer containing:

- A simple invitation to connect.
- GitHub, LinkedIn, and email links.
- Optional copyright line or name.

Avoid duplicating large amounts of the introduction or adding unnecessary decorative content.

## 11. Responsive and usability requirements

- Desktop and mobile must maintain the same content hierarchy.
- Two-column project grid should collapse gracefully on narrow screens.
- Experience entries should remain readable, with dates wrapping where necessary.
- Buttons and links should support keyboard navigation and visible focus states.
- Use meaningful alternative text for images and accessible names for icon-only controls.
- Prioritize sufficient text contrast, legibility, comfortable line lengths, and quick loading.
- Project visuals should be optimized and should not cause unexpected layout shifts.

## 12. Design decisions still open

- Final palette values, accent usage, and font choice.
- Personal portrait and its placement.
- Mascot appearance, animation style, and progress-bar placement.
- Exact threshold for transitioning from the header to the progress bar.
- Whether section markers are clickable and how hidden-header navigation will work.
- Exact introductory and About copy, confirmed URLs, project descriptions, and résumé file.
- Whether to include dedicated project pages in the initial release.
- Whether to provide a dark theme later.

## 13. Implementation scope and next steps

1. Finalize the homepage visual direction and layout.
2. Select the real portfolio content, logos, portraits, and project demonstration images.
3. Refine the progress bar and mascot interaction.
4. Build the frontend first with Next.js and TypeScript.
5. Review the resulting site on desktop and mobile.
6. Discuss and document backend architecture, database/storage, FastAPI integration, Supabase, authentication, and publishing workflow separately.

This document is the design reference for the website project. It does not yet specify backend behavior, database schema, API contracts, or authentication. No implementation has started as part of this brief.

## 14. Initial personal content and development placeholders

This section provides realistic content for the first frontend implementation, so the prototype can be built without waiting for every final asset, link, or description. It is based on Tianqi's known academic background, experience, and projects as of December 2026.

**Important:** Treat suggested wording and unconfirmed details as draft content. Do not publish fabricated metrics, links, dates, project statuses, or unverified claims. Replace placeholders with confirmed information before launch.

### 14.1 Profile and introduction

| Field | Initial content |
| --- | --- |
| Full name | Tianqi Pan |
| Location | Toronto, Canada |
| Current status | Second-year undergraduate student at the University of Toronto |
| Degree | Double Major in Computer Science and Statistics |
| Campus | St. George |
| Academic program | Arts & Science Internship Program (ASIP) |
| Academic recognition | Dean's List Scholar |
| Expected graduation | 2029 (subject to change depending on ASIP work terms; confirm before publishing) |
| Professional focus | Software engineering, AI engineering, AI agents, and machine learning |
| Current role | Software Engineer at GenAI Genesis |
| Portrait | Placeholder until Tianqi provides a photo |
| GitHub | Placeholder link; confirm the public profile URL |
| LinkedIn | Placeholder link; confirm the public profile URL |
| Email | Placeholder; provide the preferred public contact email |
| Résumé | Placeholder; upload or link the finalized public résumé PDF |

Suggested homepage introduction:

> Hi, I'm Tianqi! I'm a Computer Science and Statistics student at the University of Toronto, interested in AI agents, machine learning, and building reliable software. I enjoy exploring how intelligent systems work and turning ideas into practical projects.

Suggested compact education information:

> University of Toronto · Computer Science & Statistics  
> Arts & Science Internship Program (ASIP) · Dean's List Scholar

The homepage should present the profile in first person. The final wording should feel natural to Tianqi and can be refined during the design review.

### 14.2 Experience

#### GenAI Genesis — Software Engineer

- **Dates:** October 2026–Present
- **Location:** Toronto, Ontario
- **Organization:** GenAI Genesis hackathon
- **Technologies:** TypeScript, Next.js, Supabase
- **Draft description:** Contribute to the development of the hackathon platform, working on backend functionality and implementing interfaces designed by the design team.
- **Known work:**
  - Help implement platform navigation, including sidebar and navigation bar functionality.
  - Contribute to event schedule and current-event features.
  - Collaborate with the engineering and design teams to translate requirements into working features.
- **Logo:** Use the official GenAI Genesis mark or a neutral placeholder.
- **External link:** Confirm the organization website.
- **Publication note:** Do not claim future responsibilities, internal tooling, scale, or numerical impact unless verified.

This is the primary professional experience for the initial homepage. New roles can be added to the same structure when available.

### 14.3 Personal project inventory

Use the following proposed project order for initial development. It emphasizes AI/backend work, engineering fundamentals, and meaningful accomplishments. The order and featured selection can change.

#### 1. Argus — AI Scam Detection

- **Category:** AI / Full-Stack Software
- **Draft description:** A browser-extension project intended to analyze potentially fraudulent messages, assign a risk assessment, and explain the warning signs.
- **Tianqi's contribution:** Backend API development and LLM integration, including a FastAPI analysis endpoint and structured responses. Team-related implementation details should be verified against the repository before publishing.
- **Technologies:** Python, FastAPI, LLM integration; browser-extension technologies can be added after confirmation.
- **Visual placeholder:** Screenshot or mockup of the extension warning panel and analyzed message.
- **GitHub / demo:** Placeholder pending confirmed public links.
- **Status:** Hackathon/team project; verify current demo and deployment availability.

#### 2. MNIST Neural Network from Scratch

- **Category:** Machine Learning / AI Fundamentals
- **Draft description:** A handwritten-digit recognizer that explores the fundamentals of neural networks by implementing core operations from scratch in Python rather than relying on a high-level deep learning framework.
- **Tianqi's contribution:** Implemented foundational neural network logic and matrix operations in Python; the planned refreshed version should show the implementation more clearly.
- **Technologies:** Python, linear algebra, neural networks, MNIST.
- **Visual placeholder:** Example handwritten digits, model prediction display, or a diagram of the actual network architecture.
- **GitHub / demo:** Placeholder pending the finalized repository and demonstration.
- **Status:** Earlier implementation exists; a new/revised implementation is planned. Do not present the revised version or results as complete until confirmed.

#### 3. AI Food Analysis — Best Use of Gemini Award

- **Category:** AI / Hackathon
- **Project name:** Official name to be confirmed.
- **Draft description:** A food-management web application where users upload a photo of food and Gemini identifies food items, quantities, estimated calories, and expiration information. Stored results can support meal suggestions.
- **Achievement:** Won Best Use of Gemini at a first-year hackathon.
- **Technologies:** Gemini API, cloud-backed JSON storage; confirm the remaining stack and specific personal contributions.
- **Visual placeholder:** Screenshot of the food upload and analysis workflow, or project award photo if appropriate.
- **GitHub / demo:** Placeholder pending confirmed public links.
- **Publication note:** Present model outputs as estimates, not guaranteed accuracy; do not invent quantitative performance metrics.

#### 4. Workout Template Application — CSC207 Team Project

- **Category:** Software Engineering / Object-Oriented Design
- **Project name:** Official name to be confirmed.
- **Draft description:** A team-built application that allows users to create, edit, save, import, and export workout templates, with organized workout search and filtering features.
- **Tianqi's contribution:** Worked on workout-template use cases, input/output boundaries, interactors, controllers, presenters, view models, persistence workflows, and filtering using the Specification pattern.
- **Technologies / concepts:** Java, Clean Architecture, SOLID principles, design patterns.
- **Visual placeholder:** Screenshot of the template editor or search interface.
- **GitHub / demo:** Placeholder pending confirmation that the course project may be shared publicly.

#### 5. Playlistify (optional)

- **Category:** Software Engineering
- **Description, features, personal contribution, stack, screenshot, and links:** To be supplied and verified.
- **Display:** Include only when there is enough information to represent the project accurately.

#### Future / in-progress: Personal AI Agent ("AI Self")

- **Category:** AI Engineering / Agents
- **Draft concept:** A personal AI assistant designed to explore intelligent agents, contextual memory, and eventually retrieval-augmented generation (RAG).
- **Current direction:** A Python/FastAPI foundation for organizing AI interactions and memory-related functionality.
- **Status:** In development/learning; do not describe planned capabilities as already implemented.
- **Display:** Consider marking as "In development" if featured, or include under "Currently building" in About.

#### Optional: This portfolio website

Once the site itself is implemented, consider showing it as a project describing its real frontend architecture and, later, its actual backend and content management capabilities. The finished implementation—not the planned stack—should determine the published description.

### 14.4 Skills and interests

The site can communicate skills through experience and project technology tags instead of requiring a large dedicated skills section.

| Area | Known knowledge / experience |
| --- | --- |
| Programming languages | Python, Java, C++, TypeScript, JavaScript, R |
| Web development | React, Next.js, FastAPI |
| Databases and storage | Supabase, SQLite, SQLAlchemy |
| Software engineering | Object-oriented design, Clean Architecture, SOLID, design patterns, Git |
| AI fundamentals | Neural networks, linear algebra, probability and statistics, LLM APIs |
| Current learning interests | AI agents, retrieval-augmented generation (RAG), deeper ML engineering |

Only list technologies at a level Tianqi can comfortably discuss in an interview. Do not present PyTorch, Hugging Face, LangChain, LangGraph, or vector databases as established expertise without confirming hands-on experience.

### 14.5 About me — draft copy

> I'm currently studying Computer Science and Statistics at the University of Toronto. I'm particularly interested in the intersection of software engineering and artificial intelligence, especially AI agents and building practical intelligent systems.
>
> I enjoy learning how technology works underneath the abstractions, from implementing neural networks from scratch to designing backend systems and collaborating on team projects. I'm currently exploring how retrieval, memory, and agent architectures can be used to build more useful AI applications.

Potential optional personal details can be added later with Tianqi's approval. The About section should primarily focus on the person behind the projects and his professional curiosity, rather than restating the résumé.

### 14.6 Content and assets still needed

- Confirm the final display name, public email, GitHub and LinkedIn links.
- Provide a preferred portrait, if using one.
- Supply the latest public résumé PDF.
- Confirm GenAI Genesis logo and website, and review experience wording.
- Confirm project names, repository permissions/public URLs, live demos, implementation status, and technologies.
- Supply real screenshots, demos, architecture visuals, or award photos for selected projects.
- Confirm award details and attribution for team projects.
- Verify any future impact metrics, graduation dates, and achievements before publication.

For the first prototype, use clearly labeled visual placeholders and omit unavailable social/project destinations (or render them as disabled). Development-only placeholders should never be mistaken for real links or published factual information.

