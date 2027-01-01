<div align="center">

# KathaaKaar

**A full-stack serialized storytelling platform for readers, writers, and platform administrators.**

*Write branching chapters, translate stories on the fly, track reading streaks, schedule releases, collaborate with editors, and run moderation & subscriptions from a single workspace.*

![React](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8.3-646cff?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)
![Drizzle ORM](https://img.shields.io/badge/Drizzle_ORM-0.45-c5f74f?style=flat-square&logo=drizzle&logoColor=111111)
![SQLite](https://img.shields.io/badge/SQLite-node:sqlite-003b57?style=flat-square&logo=sqlite&logoColor=white)
![Playwright](https://img.shields.io/badge/E2E-Playwright-2ead33?style=flat-square&logo=playwright&logoColor=white)

<br />

<img src="docs/screenshots/01-library.png" alt="KathaaKaar Library & Featured Hero Carousel" width="100%" />

</div>

---

## Highlights

| Area | What You Can Do |
| --- | --- |
| **Reader Experience** | Rotating hero showcase, search/filter/sort catalog, distraction-free reader dock, read-aloud TTS, font scaling, dark mode, bookshelves (`Want to Read`, `Reading`, `Favorites`), chapter bookmarks & highlights, threaded comments with reporting, in-chapter translation, reading streaks & monthly goals |
| **Author Studio (`/author/*`)** | Dedicated dashboard, story & draft manager, **Monaco Editor** with outline drawer, split/merge, SVG embed & PDF export, **analytics dashboard** with views & per-chapter completion bars, **scheduled publishing** loop (`60s` interval), **editorial review workflow**, and **co-author / editor collaboration** |
| **Audience & Alerts** | Follow authors directly from author bio tooltips (feature-flagged), follower counts, automatic new-chapter alerts for immediate & scheduled releases, and an in-app notifications bell dropdown |
| **Admin Console (`/admin/*`)** | Platform overview metrics, story & tier controls, user/role management, **content moderation queue**, **site-wide settings & feature flags**, **maintenance mode** (with admin bypass), **audit log viewer** with CSV export, and **promo codes & gift subscriptions** (`$0` checkout redemption) |
| **Routing & Security** | History API routing across public, `/login`, `/story/*`, `/author/*`, and `/admin/*` with role-based guards, email OTP for readers, credential login for writers/admins, Zod validation, and persistent audit logging |

---

## Feature Tour

### Public Library & Sign-In

Browse published serialized novels in multiple languages with live search, genre/access-tier filters, and a rotating featured carousel. Protected routes seamlessly redirect through a dedicated `/login` page with safe internal `?next=` return URLs.

| Featured Library Catalog | Dedicated Sign-In (`/login`) |
| :---: | :---: |
| <img src="docs/screenshots/01-library.png" alt="Public library view with featured hero carousel" width="100%" /> | <img src="docs/screenshots/12-login.png" alt="Dedicated sign-in page with Reader OTP and Writer/Admin tabs" width="100%" /> |

---

### Reader Experience & Mobile Reading

A calm, typography-first reading dock with chapter navigation, speed-adjustable read-aloud, font size controls, focus mode, reading progress tracking, bookshelves, bookmarks, inline highlights, in-chapter translation, and threaded chapter discussions wired directly into moderation.

<img src="docs/screenshots/02-reader.png" alt="Desktop reader workspace with bookshelf, bookmark, highlight, and translation toolbar" width="100%" />

| Chapter Discussions & Reporting | Responsive Mobile Reader (`390×844`) |
| :---: | :---: |
| <img src="docs/screenshots/03-reader-comments.png" alt="Chapter discussion panel with comment box and report button" width="100%" /> | <img src="docs/screenshots/13-mobile-reader.png" alt="Mobile responsive reader view" width="320" /> |

---

### Author Studio & Writing Workspace (`/author/*`)

Writers get a full studio workflow — from drafting inside a custom Monaco Editor with chapter splitting, revisions, SVG embeds, and exports, to tracking reader drop-off analytics, scheduling future releases, and collaborating with co-authors and editors.

<img src="docs/screenshots/04-editor.png" alt="Monaco-based chapter editor with outline, export, split chapter, and revision history" width="100%" />

| Analytics & Completion Funnel (`/author/analytics`) | Scheduled Publishing & Review (`/author/schedule`) |
| :---: | :---: |
| <img src="docs/screenshots/05-author-analytics.png" alt="Author analytics dashboard with KPI cards and per-chapter completion bars" width="100%" /> | <img src="docs/screenshots/06-author-schedule.png" alt="Scheduled publishing and editorial review workflow" width="100%" /> |

---

### Platform Administration (`/admin/*`)

Administrators control catalog health, moderation queues, global branding & feature flags, promo codes, and full security/activity audit logs — all from one role-guarded console.

<img src="docs/screenshots/07-admin-overview.png" alt="Admin console overview dashboard with platform metrics" width="100%" />

| Content Moderation (`/admin/moderation`) | Site Settings & Feature Flags (`/admin/settings`) |
| :---: | :---: |
| <img src="docs/screenshots/08-admin-moderation.png" alt="Admin moderation queue for story and comment reports" width="100%" /> | <img src="docs/screenshots/09-admin-settings.png" alt="Admin site-wide settings and feature flag toggles" width="100%" /> |

| Audit Logs & CSV Export (`/admin/logs`) | Promo Codes & Gift Passes (`/admin/promos`) |
| :---: | :---: |
| <img src="docs/screenshots/10-admin-logs.png" alt="Admin audit logs with category filters and CSV export" width="100%" /> | <img src="docs/screenshots/11-admin-promos.png" alt="Admin promo code and gift pass management" width="100%" /> |

---

## Route Map

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Library catalog & featured carousel |
| `/login` | Public | Reader OTP and Writer/Admin sign-in (`?next=` redirect) |
| `/story/:storyId` | Public / Auth | Story reader (auto-resumes saved chapter) |
| `/story/:storyId/chapter/:chapterId` | Public / Auth | Specific chapter reader |
| `/author/dashboard` | Writer / Admin | Author Studio summary & quick actions |
| `/author/stories` | Writer / Admin | Story manager & collaborator team controls |
| `/author/stories/:storyId/edit` | Owner / Co-author / Admin | Full Monaco chapter editor |
| `/author/analytics` | Writer / Admin | Views, likes/dislikes, followers & completion funnel |
| `/author/schedule` | Writer / Admin | Scheduled chapter publishing & editorial review |
| `/author/notifications` | Writer / Admin | Author activity & alerts feed |
| `/admin/overview` | Admin | Platform metrics & catalog breakdown |
| `/admin/stories` | Admin | Catalog moderation, tiers & status overrides |
| `/admin/users` | Admin | Roles, status & gifted access |
| `/admin/moderation` | Admin | Reported stories, chapters & comments queue |
| `/admin/pricing` | Admin | Subscription plans & billing mode |
| `/admin/promos` | Admin | Promo codes, trials & gift subscriptions |
| `/admin/payments` | Admin | Checkout & redemption history |
| `/admin/settings` | Admin | Branding, banner, maintenance mode & feature flags |
| `/admin/logs` | Admin | Filterable audit logs & CSV export |

---

## Architecture & Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons, Monaco Editor, `driver.js`, `jspdf`
- **Backend:** Express 4 served via `server.ts` (mounts Vite middleware in dev; serves static `dist/` + SPA fallback in production)
- **Database & ORM:** Built-in `node:sqlite` (`DatabaseSync`, WAL mode) with **Drizzle ORM** (`server/schema.ts` + custom synchronous adapter `server/drizzle.ts`) for typed queries and straightforward future migration to PostgreSQL
- **Scheduler:** Lightweight idempotent `60s` interval loop (`server/scheduler.ts`) that auto-publishes due scheduled chapters, logs audit entries, and notifies followers
- **Testing:** End-to-end **Playwright** test suites (`tests/e2e/`) running against isolated `VACUUM INTO` SQLite snapshots so your live database is never mutated

---

## Getting Started

### Prerequisites

- **Node.js** `22.x`+ (built-in `node:sqlite` support)
- **npm**

### Local Development

```bash
# 1. Install dependencies
npm install

# 2. Optional: copy environment template
cp .env.example .env

# 3. Start full-stack dev server (Express + Vite on http://localhost:3000)
npm run dev
```

> **Note:** AI provider API keys (Gemini / OpenRouter) can be configured directly inside the app by an administrator and are stored in SQLite. `STRIPE_SECRET_KEY` is optional — when unset, checkout runs with the built-in Stripe Test Mode simulator.

### Build & Production

```bash
npm run build   # Builds frontend bundle into dist/
npm run start   # Starts Express production server
```

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start development server (`tsx server.ts`) |
| `npm run build` | Build production frontend (`vite build`) |
| `npm run start` | Run production server (`node server.ts`) |
| `npm run lint` | Type-check codebase (`tsc --noEmit`) |
| `npm run test:e2e` | Run all Playwright E2E specs against an isolated DB snapshot |
| `npm run test:e2e:ui` | Open Playwright interactive test runner |
| `npm run test:e2e:report` | View the latest Playwright HTML report |
| `npm run db:generate` | Generate Drizzle migrations from `server/schema.ts` |
| `npm run db:push` | Push schema changes via Drizzle Kit |
| `npm run db:check` | Validate Drizzle migration metadata |
| `npm run db:studio` | Launch Drizzle Studio to browse SQLite tables |

---

## Project Structure

```text
├── docs/
│   ├── editor-help-guide.md     # In-app editor guide
│   └── screenshots/             # Feature screenshots used in this README
├── scripts/
│   └── run-e2e.mjs              # Isolated snapshot E2E test harness
├── server/
│   ├── db.ts                    # SQLite bootstrap, migrations & Drizzle repositories
│   ├── drizzle.ts               # Synchronous node:sqlite Drizzle adapter
│   ├── gemini.ts                # AI generation & chapter translation helpers
│   ├── logger.ts                # Structured logger & persistent audit writer
│   ├── scheduler.ts             # Scheduled chapter publishing loop
│   └── schema.ts                # Single-source-of-truth Drizzle schema
├── src/
│   ├── components/              # Library, Reader, Editor, Author Studio & Admin UI
│   ├── hooks/                   # Read-aloud & reader preference hooks
│   ├── utils/                   # History API router, translator & reading helpers
│   ├── api.ts                   # Typed API client
│   └── types.ts                 # Shared TypeScript types
├── tests/e2e/                   # Feature-named Playwright test suites
├── drizzle.config.ts
└── server.ts                    # Express API & SPA server entrypoint
```

---

## End-to-End Test Suites

Playwright suites are organized by feature under `tests/e2e/`:

- `01-api-health-and-auth.spec.ts` — Health checks & authentication flows
- `02-library-and-hero.spec.ts` — Catalog browsing, filters & featured carousel
- `03-reader-reading-state.spec.ts` — Chapter progress & read/unread persistence
- `04-writer-studio-crud.spec.ts` — Story/chapter CRUD & editing flows
- `05-admin-and-security.spec.ts` — Admin access controls & security checks
- `06-routing-guards-and-logs.spec.ts` — URL routing, `/login` redirects & audit logs
- `07-admin-moderation-settings-logs-promos.spec.ts` — Moderation queue, feature flags, logs & promo checkout
- `08-reader-shelves-comments-streaks.spec.ts` — Bookshelves, bookmarks, highlights, comments, streaks & translation flags
- `09-author-analytics-schedule-follows-collab.spec.ts` — Analytics, scheduling, editorial review, collaborators, follows & notifications

---

<div align="center">
  <sub>Built with care for storytellers and readers · KathaaKaar</sub>
</div>
