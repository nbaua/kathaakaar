# KathaaKaar Feature Roadmap & Implementation Checklist

> **Living checklist:** Maintained in `docs/` while implementing phases one by one so context stays intact across sessions. Delete this file once all checked phases are complete and verified.

---

## Status Legend
- `[ ]` Not started
- `[~]` In progress
- `[x]` Completed & verified (build + lint + Playwright tests green)

---

## Phase 0 — Routing, Dedicated Login & Logging Foundation
Goal: Replace pure in-memory `view` state with real URL routing, role-guarded entry points, a clean login flow, and persistent audit/activity logging so all Admin and Author features sit on clean routes.

### 0.1 Client-Side URL Routing (History API, no heavy router dependency)
- [x] Create lightweight route parser/builder utility (`src/utils/router.ts`) supporting:
  - Public & Reader routes:
    - `/` — Library
    - `/login` — Dedicated sign-in page (supports `?next=/admin/overview` redirect after login)
    - `/story/:storyId` — Story reader (default/last chapter)
    - `/story/:storyId/chapter/:chapterId` — Specific chapter reader
  - Admin routes (all prefixed with `/admin/`):
    - `/admin` → redirects to `/admin/overview`
    - `/admin/overview`
    - `/admin/stories`
    - `/admin/users`
    - `/admin/pricing`
    - `/admin/payments`
    - `/admin/moderation` *(Phase 1)*
    - `/admin/settings` *(Phase 1)*
    - `/admin/logs` *(Phase 1)*
    - `/admin/promos` *(Phase 1)*
  - Author routes (all prefixed with `/author/`):
    - `/author` → redirects to `/author/dashboard`
    - `/author/dashboard` *(overview & quick actions)*
    - `/author/stories` *(my stories & drafts)*
    - `/author/stories/:storyId/edit` *(editor workspace)*
    - `/author/stories/:storyId/edit/:chapterId` *(specific chapter editor)*
    - `/author/analytics` *(Phase 3)*
    - `/author/schedule` *(Phase 3)*
    - `/author/notifications` *(Phase 3)*
- [x] Sync `App.tsx` navigation with `window.history.pushState` / `replaceState` and `popstate` (browser back/forward, direct URL refresh).
- [x] Update `server.ts` SPA fallback so `/admin/*`, `/author/*`, `/story/*`, `/login` return `index.html` cleanly in both dev and production (never 404). *(Already active via Vite `appType: 'spa'` in dev and `app.get('*')` in prod; verified via Playwright reload tests.)*
- [x] Update Playwright tests for route-aware navigation & reload persistence (`tests/e2e/03-reader-reading-state.spec.ts` and `tests/e2e/06-routing-guards-and-logs.spec.ts`).

### 0.2 Improved Login & Role-Based Route Guards
- [x] Add dedicated `/login` view (`src/components/LoginPage.tsx`, reusing existing email OTP + writer/admin login logic) with `?next=` safe internal redirect validation (blocks `//`, `\`, `/login` loops).
- [x] Keep quick `AuthModal` working for inline sign-in prompts (e.g., locked chapters), with `"Open full sign-in page"` link to `/login`.
- [x] Route guards:
  - Unauthenticated visit to `/admin/*` or `/author/*` → redirects to `/login?next=<encoded-path>`.
  - Non-admin visiting `/admin/*` → shows clean "Access denied" state with link back to Library / Author Studio.
  - Reader (non-writer, non-admin) visiting `/author/*` → shows clean "Writer access required" state with link back to Library.
  - After login: preserve `?next=` if authorized; otherwise route admin → `/admin/overview`, writer → `/author/dashboard`, reader → `/`.
- [x] Refresh/session-expiry handling: clear session state gracefully and redirect guarded routes to `/login` (with loading check while verifying session to avoid flash).

### 0.3 Persistent Audit, Auth & Application Logging
- [x] Add `audit_logs` SQLite table in `server/db.ts`:
  - `id`, `actor_user_id`, `actor_label`, `actor_role`, `category` (`auth` | `admin` | `moderation` | `story` | `billing` | `settings` | `system`), `action`, `target_type`, `target_id`, `summary`, `metadata_json`, `ip_address`, `created_at`.
  - Indexed on `(created_at DESC)`, `(category, created_at DESC)`, `(actor_user_id, created_at DESC)`.
- [x] Add structured logger helper (`server/logger.ts`) that writes consistent JSON-formatted server logs (method, path, status, duration, request id, user id/role, redacted payloads — never logging passwords/tokens/OTP codes) plus `recordAudit(...)`.
- [x] Hook logging into existing key actions:
  - Auth: writer/admin login success & failure/blocked, reader OTP request & verify/failure/blocked, logout.
  - Admin: user role/status changes, pricing updates, story status/tier changes, story deletions.
  - Writer: story create/publish/unpublish/delete, chapter delete.
- [x] Add admin API endpoint `GET /api/admin/logs` with filters (`category`, `actor`, `search`, `from`, `to`, pagination).

---

## Phase 1 — Expanding the Admin Area (`/admin/*`)
Goal: Give admins full moderation, site-wide configuration, audit visibility, and subscription promo management.

### 1.1 Content Moderation Queue & Reports (`/admin/moderation`)
- [x] Add `content_reports` SQLite table (`id`, `story_id`, `chapter_id`, `reporter_user_id`, `reason`, `details`, `status` [`open` | `in_review` | `resolved` | `dismissed`], `admin_notes`, `resolved_by`, `resolved_at`, `created_at`, `updated_at`).
- [x] Reader-facing "Report issue" button (subtle action in ReaderView header/footer) + modal with reason dropdown (`spam`, `harassment`, `copyright`, `formatting`, `other`) and notes.
- [x] Backend routes:
  - `POST /api/reports` (authenticated or rate-limited public)
  - `GET /api/admin/reports` (filtered + paginated)
  - `PATCH /api/admin/reports/:id` (update status, admin notes, optional action: unpublish chapter / deactivate story)
- [x] Admin UI tab `/admin/moderation`: open report counter badge, filter by status/reason, inline preview link, action buttons (Hide/Unpublish, Dismiss, Resolve) with audit logging.

### 1.2 Site-Wide Settings & Feature Flags (`/admin/settings`)
- [x] Add `site_settings` SQLite table (key/value JSON with `updated_by`, `updated_at`) with safe defaults:
  - Branding: `siteName`, `tagline`, `announcementBanner` (text + enabled + tone)
  - Hero carousel: `featuredCount` (1–8), `rotationSeconds` (5–30)
  - Access & onboarding: `allowReaderSignup`, `maintenanceMode`, `maintenanceMessage`
  - Feature flags: `enableComments`, `enableTranslation`, `enableReports`, `enableFollows`, `enableAiTools`
- [x] Public read endpoint `GET /api/site-config` (returns only safe public settings — never secrets).
- [x] Admin endpoints `GET /api/admin/settings` and `PATCH /api/admin/settings` (validated via Zod, recorded in `audit_logs`).
- [x] Wire announcement banner, maintenance mode (admins bypass), hero rotation settings, and feature flags into `App.tsx` / `LibraryView.tsx`.
- [x] Admin UI tab `/admin/settings` grouped cleanly into Branding, Access, and Feature Flags.

### 1.3 Audit Log & Activity History (`/admin/logs`)
- [x] Admin UI tab `/admin/logs` displaying `audit_logs`:
  - Category chips/filter, search by actor/target/summary, date range filter, pagination.
  - Expandable row metadata inspector (safe formatted JSON).
  - Export filtered view as CSV.

### 1.4 Promo Codes, Trials & Gift Subscriptions (`/admin/promos`)
- [x] Add `promo_codes` table (`id`, `code`, `discount_type` [`percent` | `fixed_cents` | `trial_days` | `gift_months`], `value`, `max_uses`, `used_count`, `expires_at`, `active`, `created_by`, `created_at`) and `promo_redemptions` table.
- [x] Admin routes: `GET /api/admin/promos`, `POST /api/admin/promos`, `PATCH /api/admin/promos/:id`, `DELETE /api/admin/promos/:id`.
- [x] Checkout integration: `POST /api/billing/validate-promo` + optional `promoCode` inside `POST /api/billing/checkout` (atomic redemption inside transaction).
- [x] Admin UI tab `/admin/promos`: create/toggle/expire promo codes, view redemption counts, and gift Premium access to a specific user from `/admin/users`.

---

## ORM Foundation — Drizzle ORM (Added After Phase 1)
Goal: Introduce lightweight, zero-native-addon **Drizzle ORM** over the existing Node built-in `node:sqlite` (`DatabaseSync`) connection so all new tables and future migrations (e.g., SQLite → PostgreSQL) share a single typed schema.

### Completed Now
- [x] Install `drizzle-orm` and `drizzle-kit` (pure JS/TS — no native C++ addons needed on Windows/Node 24 or Linux/Node 22).
- [x] Define complete single-source-of-truth schema in `server/schema.ts` mirroring all 23 existing SQLite tables and indexes 1-to-1.
- [x] Implement lightweight synchronous `node:sqlite` Drizzle adapter in `server/drizzle.ts` (`createNodeSqliteDrizzle`) sharing the existing `DatabaseSync` instance, WAL mode, and foreign keys.
- [x] Add `drizzle.config.ts` and npm scripts: `npm run db:generate`, `npm run db:push`, `npm run db:check`, `npm run db:studio`.
- [x] Export `orm` and `schema` from `server/db.ts` and migrate all Phase 1 repository functions (`content_reports`, `site_settings`, `promo_codes`, `promo_redemptions` reads/writes) to Drizzle query builders as the reference pattern.

### Incremental Legacy Migration & Future Postgres Swap
- [ ] *(Optional, incremental)* Migrate remaining legacy Phase 0 / core `db.prepare(...)` functions in `server/db.ts` (stories, chapters, users, sessions, billing, audit logs) to `orm` module-by-module as they are touched.
- [ ] *(When migrating to PostgreSQL later)*
  1. Swap `drizzle-orm/sqlite-core` builders in `server/schema.ts` → `drizzle-orm/pg-core` (`pgTable`, `text`, `integer`, `real`, `timestamp`, etc.).
  2. Swap `server/drizzle.ts` adapter (`node:sqlite`) → `drizzle-orm/node-postgres` (`pg`) or `postgres-js` and convert exported repository functions to `async/await`.
  3. Generate initial Postgres migration via `npm run db:generate` and apply with `npm run db:push`, then run a one-shot data copy script from `data/kathaakaar.sqlite`.

---

## Phase 2 — Reader Experience & Retention
Goal: Deepen day-to-day reading engagement with translation, personal library tools, discussions, and reading habits.

### 2.1 In-Chapter Translation
- [x] Feature-flagged via `enableTranslation` site setting.
- [x] Client utility `src/utils/translator.ts`:
  - Detect browser support for Chrome's built-in `Translator` API (`'Translator' in self`).
  - Support translating chapter prose on-device (e.g., Hindi/Tamil/etc. → English) with progress indicator and instant toggle back to Original.
- [x] Optional server fallback route `POST /api/chapters/:id/translate` (cached by `chapterId + targetLang + contentHash` in SQLite `chapter_translations` table, using configured AI provider when browser API is unavailable).
- [x] ReaderView toggle button near the top header (`Translate` → target language picker → `Show original`).

### 2.2 Bookshelves, Bookmarks & Highlights
- [x] Define new tables in `server/schema.ts` (Drizzle ORM) and query via `orm` (mirroring `CREATE TABLE IF NOT EXISTS` bootstrap until migrations fully replace manual DDL):
  - `user_bookshelves` (`user_id`, `story_id`, `shelf` [`want_to_read` | `reading` | `favorites`], `created_at`)
  - `user_bookmarks` (`id`, `user_id`, `story_id`, `chapter_id`, `paragraph_index`, `snippet`, `note`, `created_at`)
  - `user_highlights` (`id`, `user_id`, `story_id`, `chapter_id`, `start_offset`, `end_offset`, `text`, `color`, `note`, `created_at`)
- [x] Backend CRUD routes under `/api/account/bookshelf`, `/api/account/bookmarks`, `/api/account/highlights`.
- [x] UI integration: Save-to-Shelf button on story cards/reader, bookmark toggle per chapter, "My Library" section/tabs in Account Profile modal or Library filter.

### 2.3 Chapter Comments & Reader Discussions
- [x] Feature-flagged via `enableComments` site setting.
- [x] Add `chapter_comments` table in `server/schema.ts` (Drizzle ORM) and query via `orm` (`id`, `story_id`, `chapter_id`, `user_id`, `parent_id`, `body`, `status` [`visible` | `hidden` | `deleted`], `created_at`, `updated_at`).
- [x] Backend routes: `GET /api/chapters/:id/comments`, `POST /api/chapters/:id/comments`, `DELETE /api/comments/:id` (owner/author/admin), `POST /api/comments/:id/report` (links into Phase 1 moderation queue!).
- [x] Clean, collapsible end-of-chapter discussion panel in `ReaderView` with one-level replies, author badge, and report/delete actions.

### 2.4 Reading Streaks, Stats & Goals
- [x] Add `reading_activity_days` table in `server/schema.ts` (Drizzle ORM) and query via `orm` (`user_id`, `activity_date`, `chapters_read`, `words_read`, `minutes_estimated`) updated automatically when chapters are marked read or progress advances.
- [x] Compute current streak, longest streak, monthly chapters read, total words read, top genres/languages.
- [x] Display compact Reading Stats & optional monthly chapter goal inside Account Profile modal and Library greeting shelf.

---

## Phase 3 — Author & Creator Tools (`/author/*`)
Goal: Give writers a dedicated studio hub (`/author/*`) with analytics, scheduling, audience growth, and collaboration.

### 3.1 Dedicated Author Workspace Shell (`/author/*`)
- [ ] Author layout with persistent sub-navigation tabs: **Dashboard** (`/author/dashboard`), **My Stories** (`/author/stories`), **Analytics** (`/author/analytics`), **Schedule** (`/author/schedule`), **Activity** (`/author/notifications`).
- [ ] Keep `/author/stories/:storyId/edit` launching the existing `MonacoChapterEditor` + `ChapterSidebar` cleanly.

### 3.2 Author Analytics Dashboard (`/author/analytics`)
- [ ] Add `chapter_read_events` / scroll depth summary table in `server/schema.ts` (Drizzle ORM) (`story_id`, `chapter_id`, `user_key`, `max_scroll_pct`, `completed`, `updated_at`) for drop-off tracking without violating privacy.
- [ ] Backend endpoint `GET /api/author/analytics` using Drizzle `orm` queries (scoped strictly to owned/co-authored stories; admins can inspect all).
- [ ] Clean visual cards & simple bar/funnel charts (views, likes/dislikes ratio, completion rate, per-chapter drop-off).

### 3.3 Scheduled Publishing (`/author/schedule`)
- [ ] Add `scheduled_publish_at` (ISO timestamp, nullable) column to `chapters` (and optionally `stories`) in `server/schema.ts` + safe migration.
- [ ] Lightweight server interval job (`server/scheduler.ts`, runs every 60s, safe/idempotent) using Drizzle `orm` to publish due chapters, update story word/chapter stats, record an audit log entry, and trigger follower notifications.
- [ ] UI date/time picker in chapter/story publish controls + `/author/schedule` calendar/list view to reschedule or cancel.

### 3.4 Follow Authors & New-Chapter Alerts
- [ ] Feature-flagged via `enableFollows` site setting.
- [ ] Add `author_follows` (`follower_user_id`, `author_user_id`, `created_at`) and `notifications` (`id`, `user_id`, `type`, `title`, `body`, `link_path`, `is_read`, `created_at`) tables in `server/schema.ts` (Drizzle ORM) and query via `orm`.
- [ ] Follow/Following toggle button on `AuthorTooltip` and author headers.
- [ ] Emit notifications when a followed author publishes a new story or chapter (immediate or scheduled).
- [ ] In-app bell notification dropdown in `TopControlBar` with mark-read / mark-all-read and direct route link.

### 3.5 Co-Authors & Editorial Review Workflow
- [ ] Add `story_collaborators` table (`story_id`, `user_id`, `role` [`co_author` | `editor`], `invited_by`, `created_at`) and `review_status` (`none` | `in_review` | `changes_requested` | `approved`) + `review_notes` on `chapters`/`stories` in `server/schema.ts` (Drizzle ORM).
- [ ] Extend `canManageStory` / `ensureCanManageStory` permission checks to respect collaborators appropriately (e.g., co-authors can edit drafts, editors can review/approve/comment).
- [ ] UI panel in Story Settings / Author Studio to add/remove collaborators by username/email and submit/approve chapters for review.

---

## Cross-Cutting Verification Checklist (Run After Every Phase)
- [x] `npm run lint` (`tsc --noEmit`) passes cleanly. *(Phase 0, Phase 1 & Phase 2 verified)*
- [x] `npm run build` (`vite build`) succeeds cleanly. *(Phase 0, Phase 1 & Phase 2 verified)*
- [x] `npm run test:e2e` passes all existing + newly added Playwright tests against isolated SQLite snapshot. *(Phase 0: 23/23; Phase 1: 4/4, 27/27 total; Phase 2: 4/4 in `08-phase2-reader-features.spec.ts`)*
- [x] Real database (`data/kathaakaar.sqlite`) migrates cleanly with existing 36 stories / 126 chapters / 17 users preserved. *(Verified: 36 stories, 126 chapters, 17 users + 6 new Phase 2 tables)*
- [x] Check mobile viewport (`390x844`) for zero horizontal overflow on all new pages. *(Verified on Library, Reader with Phase 2 controls, `/author/dashboard`, `/admin/moderation`, `/admin/promos`, `/admin/settings`, `/admin/logs`)*
- [x] Keep `docs/roadmap-checklist.md` updated after each completed milestone. *(Updated after Phase 0, Phase 1 & Phase 2)*

---

## Recommended Execution Order
1. **Phase 0** — Routing (`/admin/*`, `/author/*`, `/story/*`, `/login`), login guards, and persistent audit logging *(foundation for everything else)*
2. **Phase 1.2 + 1.3** — Site-wide Settings/Feature Flags (`/admin/settings`) & Audit Log viewer (`/admin/logs`)
3. **Phase 1.1** — Content Moderation Queue (`/admin/moderation`)
4. **Phase 1.4** — Promo Codes & Gift Subscriptions (`/admin/promos`)
5. **Phase 2** — Translation → Bookshelves/Bookmarks/Highlights → Comments (wired to Moderation) → Reading Streaks
6. **Phase 3** — Author Hub (`/author/*`) → Analytics → Scheduled Publishing → Follows & Notifications → Co-Authors/Review
7. **Final cleanup** — Delete `docs/roadmap-checklist.md` once all items are checked off.
