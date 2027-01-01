import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { and, asc, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { createNodeSqliteDrizzle } from './drizzle.ts';
import * as schema from './schema.ts';
import { countWords, DEFAULT_COVER_CROP, DEFAULT_SITE_CONFIG, getFreeChapterCount, getMinFreeChapterCount, normalizeCoverCrop } from '../src/types.ts';
import type {
  AccessTier,
  AccountSummary,
  AdminOverview,
  AdminStoryRecord,
  AdminUserRecord,
  AuditLogCategory,
  AuditLogRecord,
  AuthorAnalyticsOverview,
  AuthorFollowStatus,
  AuthUser,
  BillingPlans,
  BookshelfEntry,
  BookshelfType,
  CancellationQuote,
  Chapter,
  ChapterAnalyticsRow,
  ChapterComment,
  ChapterKind,
  ChapterReviewStatus,
  ChapterRevision,
  CollaboratorRole,
  CommentStatus,
  ContentReportRecord,
  CoverCrop,
  EngagementStats,
  GenerationAction,
  HighlightColor,
  NotificationRecord,
  OpenRouterModelOption,
  OutlineItem,
  PaginatedResult,
  PromoCodeRecord,
  PromoDiscountType,
  PromoValidationResult,
  ReactionType,
  ReadingProgress,
  ReadingStats,
  ReportReason,
  ReportStatus,
  SavedPrompt,
  ScheduledChapterItem,
  SiteConfig,
  Story,
  StoryAnalyticsSummary,
  StoryCollaboratorRecord,
  StoryDetail,
  StoryLength,
  StoryStatus,
  SubscriptionPayment,
  SubscriptionPlan,
  SubscriptionStatus,
  TargetAudience,
  UserBookmark,
  UserHighlight,
  UserRole,
  WritingStyle,
} from '../src/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.KATHAAKAAR_DB_PATH
  ? path.resolve(process.env.KATHAAKAAR_DB_PATH)
  : path.resolve(DATA_DIR, 'kathaakaar.sqlite');
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export const orm = createNodeSqliteDrizzle(db, { schema: schema.schema });
export { schema };

let txDepth = 0;

export function runInTransaction<T>(fn: () => T): T {
  const isOuter = txDepth === 0;
  const savepoint = `kk_sp_${txDepth}`;
  txDepth += 1;
  db.exec(isOuter ? 'BEGIN IMMEDIATE;' : `SAVEPOINT ${savepoint};`);
  try {
    const result = fn();
    db.exec(isOuter ? 'COMMIT;' : `RELEASE SAVEPOINT ${savepoint};`);
    return result;
  } catch (err) {
    try {
      db.exec(isOuter ? 'ROLLBACK;' : `ROLLBACK TO SAVEPOINT ${savepoint};`);
      if (!isOuter) {
        db.exec(`RELEASE SAVEPOINT ${savepoint};`);
      }
    } catch {
      // Preserve original error if rollback already occurred.
    }
    throw err;
  } finally {
    txDepth -= 1;
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS stories (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    synopsis TEXT NOT NULL DEFAULT '',
    cover_image TEXT NOT NULL DEFAULT '',
    character_details TEXT NOT NULL DEFAULT '',
    setting_atmosphere TEXT NOT NULL DEFAULT '',
    target_audience TEXT NOT NULL DEFAULT 'General',
    writing_style TEXT NOT NULL DEFAULT 'Descriptive',
    story_length TEXT NOT NULL DEFAULT 'Too Long (1200 - 1500 words)',
    language TEXT NOT NULL DEFAULT 'English',
    ai_model TEXT NOT NULL DEFAULT 'gemini-helium',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chapters (
    id TEXT PRIMARY KEY,
    story_id TEXT NOT NULL,
    chapter_order INTEGER NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'chapter',
    word_count INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    draft_title TEXT,
    draft_content TEXT,
    draft_updated_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_chapters_story_order
    ON chapters (story_id, chapter_order);

  CREATE TABLE IF NOT EXISTS chapter_revisions (
    id TEXT PRIMARY KEY,
    chapter_id TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_revisions_chapter_created
    ON chapter_revisions (chapter_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS prompts (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    prompt_text TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'chapter',
    last_used_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS story_outlines (
    id TEXT PRIMARY KEY,
    story_id TEXT NOT NULL,
    chapter_order INTEGER NOT NULL,
    title TEXT NOT NULL,
    arc_stage TEXT NOT NULL DEFAULT 'Developing',
    summary TEXT NOT NULL DEFAULT '',
    drafted_chapter_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (drafted_chapter_id) REFERENCES chapters(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_outlines_story_order
    ON story_outlines (story_id, chapter_order);

  CREATE TABLE IF NOT EXISTS provider_settings (
    provider TEXT PRIMARY KEY,
    api_key TEXT NOT NULL DEFAULT '',
    selected_models_json TEXT NOT NULL DEFAULT '[]',
    last_synced_at TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL,
    email TEXT UNIQUE,
    username TEXT UNIQUE,
    password_hash TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_expires
    ON sessions (expires_at);

  CREATE TABLE IF NOT EXISTS email_login_codes (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    code TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_email_codes_email
    ON email_login_codes (email, created_at DESC);

  DROP TABLE IF EXISTS reading_progress;

  CREATE TABLE IF NOT EXISTS user_story_reads (
    user_id TEXT NOT NULL,
    story_id TEXT NOT NULL,
    last_chapter_id TEXT,
    scroll_pct REAL NOT NULL DEFAULT 0,
    manually_read INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, story_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_chapter_reads (
    user_id TEXT NOT NULL,
    story_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    read_at TEXT NOT NULL,
    PRIMARY KEY (user_id, chapter_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_user_chapter_reads_user_story
    ON user_chapter_reads (user_id, story_id);

  CREATE TABLE IF NOT EXISTS story_views (
    story_id TEXT NOT NULL,
    actor_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (story_id, actor_key),
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS chapter_views (
    chapter_id TEXT NOT NULL,
    story_id TEXT NOT NULL,
    actor_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (chapter_id, actor_key),
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_chapter_views_story
    ON chapter_views (story_id);

  CREATE TABLE IF NOT EXISTS story_reactions (
    story_id TEXT NOT NULL,
    actor_key TEXT NOT NULL,
    reaction TEXT NOT NULL CHECK (reaction IN ('like', 'dislike')),
    updated_at TEXT NOT NULL,
    PRIMARY KEY (story_id, actor_key),
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS chapter_reactions (
    chapter_id TEXT NOT NULL,
    story_id TEXT NOT NULL,
    actor_key TEXT NOT NULL,
    reaction TEXT NOT NULL CHECK (reaction IN ('like', 'dislike')),
    updated_at TEXT NOT NULL,
    PRIMARY KEY (chapter_id, actor_key),
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_user_id TEXT,
    actor_label TEXT,
    actor_role TEXT,
    category TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    summary TEXT NOT NULL,
    metadata_json TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
    ON audit_logs (created_at DESC);

  CREATE INDEX IF NOT EXISTS idx_audit_logs_category_created
    ON audit_logs (category, created_at DESC);

  CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
    ON audit_logs (actor_user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS content_reports (
    id TEXT PRIMARY KEY,
    story_id TEXT NOT NULL,
    chapter_id TEXT,
    reporter_user_id TEXT,
    reporter_label TEXT,
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    admin_notes TEXT NOT NULL DEFAULT '',
    resolved_by TEXT,
    resolved_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_content_reports_status_created
    ON content_reports (status, created_at DESC);

  CREATE INDEX IF NOT EXISTS idx_content_reports_story
    ON content_reports (story_id);

  CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_by TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS promo_codes (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    discount_type TEXT NOT NULL,
    value INTEGER NOT NULL,
    max_uses INTEGER,
    used_count INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    notes TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS promo_redemptions (
    id TEXT PRIMARY KEY,
    promo_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    plan TEXT NOT NULL,
    discount_cents INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (promo_id) REFERENCES promo_codes(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_promo_redemptions_promo
    ON promo_redemptions (promo_id, created_at DESC);

  CREATE INDEX IF NOT EXISTS idx_promo_redemptions_user
    ON promo_redemptions (user_id, created_at DESC);

  CREATE INDEX IF NOT EXISTS idx_chapter_reactions_story
    ON chapter_reactions (story_id);

  CREATE TABLE IF NOT EXISTS generation_ratings (
    id TEXT PRIMARY KEY,
    chapter_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    model_id TEXT NOT NULL,
    rating TEXT NOT NULL CHECK (rating IN ('good', 'bad')),
    created_at TEXT NOT NULL,
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(chapter_id, user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_generation_ratings_model
    ON generation_ratings(model_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS subscription_payments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    plan TEXT NOT NULL CHECK (plan IN ('monthly', 'yearly')),
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL CHECK (status IN ('succeeded', 'failed', 'refunded')),
    payment_provider TEXT NOT NULL DEFAULT 'stripe_test',
    provider_session_id TEXT NOT NULL,
    card_brand TEXT NOT NULL DEFAULT 'Visa',
    card_last4 TEXT NOT NULL DEFAULT '4242',
    period_start TEXT NOT NULL,
    period_end TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_sub_payments_user_created
    ON subscription_payments(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS chapter_translations (
    id TEXT PRIMARY KEY,
    chapter_id TEXT NOT NULL,
    target_lang TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    translated_title TEXT NOT NULL,
    translated_content TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'gemini',
    created_at TEXT NOT NULL,
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_chapter_translations_unique
    ON chapter_translations(chapter_id, target_lang, content_hash);

  CREATE TABLE IF NOT EXISTS user_bookshelves (
    user_id TEXT NOT NULL,
    story_id TEXT NOT NULL,
    shelf TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, story_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_user_bookshelves_user
    ON user_bookshelves(user_id, shelf);

  CREATE TABLE IF NOT EXISTS user_bookmarks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    story_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    paragraph_index INTEGER NOT NULL DEFAULT 0,
    snippet TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_user_bookmarks_user_created
    ON user_bookmarks(user_id, created_at DESC);

  CREATE INDEX IF NOT EXISTS idx_user_bookmarks_user_chapter
    ON user_bookmarks(user_id, chapter_id);

  CREATE TABLE IF NOT EXISTS user_highlights (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    story_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    start_offset INTEGER NOT NULL DEFAULT 0,
    end_offset INTEGER NOT NULL DEFAULT 0,
    text TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT 'amber',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_user_highlights_user_created
    ON user_highlights(user_id, created_at DESC);

  CREATE INDEX IF NOT EXISTS idx_user_highlights_user_chapter
    ON user_highlights(user_id, chapter_id);

  CREATE TABLE IF NOT EXISTS chapter_comments (
    id TEXT PRIMARY KEY,
    story_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    parent_id TEXT,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'visible',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_chapter_comments_chapter_created
    ON chapter_comments(chapter_id, created_at ASC);

  CREATE INDEX IF NOT EXISTS idx_chapter_comments_story
    ON chapter_comments(story_id);

  CREATE TABLE IF NOT EXISTS reading_activity_days (
    user_id TEXT NOT NULL,
    activity_date TEXT NOT NULL,
    chapters_read INTEGER NOT NULL DEFAULT 0,
    words_read INTEGER NOT NULL DEFAULT 0,
    minutes_estimated INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, activity_date),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS chapter_read_events (
    story_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    user_key TEXT NOT NULL,
    max_scroll_pct INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (chapter_id, user_key),
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_chapter_read_events_story
    ON chapter_read_events(story_id);

  CREATE TABLE IF NOT EXISTS author_follows (
    follower_user_id TEXT NOT NULL,
    author_user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (follower_user_id, author_user_id),
    FOREIGN KEY (follower_user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (author_user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_author_follows_author
    ON author_follows(author_user_id);

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    link_path TEXT NOT NULL DEFAULT '/',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created
    ON notifications(user_id, is_read, created_at DESC);

  CREATE TABLE IF NOT EXISTS story_collaborators (
    story_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'co_author',
    invited_by TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (story_id, user_id),
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_story_collaborators_user
    ON story_collaborators(user_id);
`);

// Safe migrations: add newer story metadata columns if absent
const storyColumns = db
  .prepare('PRAGMA table_info(stories)')
  .all() as unknown as Array<{ name: string }>;
const ensureStoryColumn = (name: string, ddl: string) => {
  if (!storyColumns.some((c) => c.name === name)) {
    db.exec(`ALTER TABLE stories ADD COLUMN ${ddl};`);
  }
};
ensureStoryColumn('access_tier', "access_tier TEXT NOT NULL DEFAULT 'free'");
ensureStoryColumn('genre', "genre TEXT NOT NULL DEFAULT ''");
ensureStoryColumn('author_name', "author_name TEXT NOT NULL DEFAULT ''");
ensureStoryColumn('author_bio', "author_bio TEXT NOT NULL DEFAULT ''");
ensureStoryColumn('cover_crop', "cover_crop TEXT NOT NULL DEFAULT ''");
ensureStoryColumn('owner_id', 'owner_id TEXT');
ensureStoryColumn('is_published', 'is_published INTEGER NOT NULL DEFAULT 1');
ensureStoryColumn('status', "status TEXT NOT NULL DEFAULT 'published'");

// Backfill status column for any pre-existing unpublished rows
db.prepare("UPDATE stories SET status = 'draft' WHERE is_published = 0 AND status = 'published'").run();

// Ensure display_name and bio columns exist on users
const userColumns = db
  .prepare('PRAGMA table_info(users)')
  .all() as unknown as Array<{ name: string }>;
if (!userColumns.some((c) => c.name === 'display_name')) {
  db.exec("ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT '';");
}
if (!userColumns.some((c) => c.name === 'bio')) {
  db.exec("ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT '';");
}
const ensureUserColumn = (name: string, ddl: string) => {
  if (!userColumns.some((c) => c.name === name)) {
    db.exec(`ALTER TABLE users ADD COLUMN ${ddl};`);
  }
};
ensureUserColumn('is_blocked', 'is_blocked INTEGER NOT NULL DEFAULT 0');
ensureUserColumn('blocked_reason', "blocked_reason TEXT NOT NULL DEFAULT ''");
ensureUserColumn('blocked_at', 'blocked_at TEXT');
ensureUserColumn('subscription_tier', 'subscription_tier TEXT');
ensureUserColumn('subscription_status', "subscription_status TEXT NOT NULL DEFAULT 'none'");
ensureUserColumn('subscription_started_at', 'subscription_started_at TEXT');
ensureUserColumn('subscription_expires_at', 'subscription_expires_at TEXT');
ensureUserColumn('stripe_customer_id', 'stripe_customer_id TEXT');

// Ensure is_published column exists on chapters (existing chapters remain published)
const chapterColumns = db
  .prepare('PRAGMA table_info(chapters)')
  .all() as unknown as Array<{ name: string }>;
if (!chapterColumns.some((c) => c.name === 'is_published')) {
  db.exec('ALTER TABLE chapters ADD COLUMN is_published INTEGER NOT NULL DEFAULT 1;');
}
if (!chapterColumns.some((c) => c.name === 'draft_title')) {
  db.exec('ALTER TABLE chapters ADD COLUMN draft_title TEXT;');
}
if (!chapterColumns.some((c) => c.name === 'draft_content')) {
  db.exec('ALTER TABLE chapters ADD COLUMN draft_content TEXT;');
}
if (!chapterColumns.some((c) => c.name === 'draft_updated_at')) {
  db.exec('ALTER TABLE chapters ADD COLUMN draft_updated_at TEXT;');
}
if (!chapterColumns.some((c) => c.name === 'is_free')) {
  db.exec('ALTER TABLE chapters ADD COLUMN is_free INTEGER;');
}
if (!chapterColumns.some((c) => c.name === 'scheduled_publish_at')) {
  db.exec('ALTER TABLE chapters ADD COLUMN scheduled_publish_at TEXT;');
}
if (!chapterColumns.some((c) => c.name === 'review_status')) {
  db.exec("ALTER TABLE chapters ADD COLUMN review_status TEXT NOT NULL DEFAULT 'none';");
}
if (!chapterColumns.some((c) => c.name === 'review_notes')) {
  db.exec("ALTER TABLE chapters ADD COLUMN review_notes TEXT NOT NULL DEFAULT '';");
}

// Populate starter stories with genre/author metadata if still blank
db.prepare(`
  UPDATE stories
  SET genre = 'Mystery',
      author_name = 'Aarav Kulkarni',
      author_bio = 'Writes quiet coastal mysteries set along monsoon-era rail lines and forgotten civic archives.'
  WHERE id = 'story_monsoon_viaduct' AND genre = '' AND author_name = ''
`).run();
db.prepare(`
  UPDATE stories
  SET genre = 'Sci-Fi',
      author_name = 'Nandini Rao',
      author_bio = 'Explores archival astronomy, speculative cartography, and the human stories hidden in old star plates.'
  WHERE id = 'story_glass_observatory' AND genre = '' AND author_name = ''
`).run();

// Migrate any stories referencing retired Gemini 2.5 IDs to free-tier Gemini Helium
db.prepare(`
  UPDATE stories
  SET ai_model = 'gemini-helium'
  WHERE ai_model IN ('gemini-2.5-flash', 'gemini-2.5-pro')
`).run();

interface StoryRow {
  id: string;
  owner_id?: string | null;
  is_published?: number;
  status?: string;
  title: string;
  synopsis: string;
  cover_image: string;
  cover_crop?: string;
  genre?: string;
  author_name?: string;
  author_bio?: string;
  character_details: string;
  setting_atmosphere: string;
  target_audience: string;
  writing_style: string;
  story_length: string;
  language: string;
  ai_model: string;
  access_tier?: string;
  created_at: string;
  updated_at: string;
  chapter_count?: number;
  custom_free_count?: number | null;
  total_words?: number;
  view_count?: number;
  like_count?: number;
  dislike_count?: number;
  user_reaction?: string | null;
}

interface ChapterRow {
  id: string;
  story_id: string;
  chapter_order: number;
  title: string;
  content: string;
  kind: string;
  word_count: number;
  is_published?: number;
  draft_title?: string | null;
  draft_content?: string | null;
  draft_updated_at?: string | null;
  is_free?: number | null;
  view_count?: number;
  like_count?: number;
  dislike_count?: number;
  user_reaction?: string | null;
  created_at: string;
  updated_at: string;
}

interface RevisionRow {
  id: string;
  chapter_id: string;
  title: string;
  content: string;
  note: string;
  created_at: string;
}

interface PromptRow {
  id: string;
  label: string;
  prompt_text: string;
  mode: string;
  last_used_at: string;
  created_at: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeAccessTier(raw?: string): AccessTier {
  if (raw === 'freemium' || raw === 'premium') return raw;
  return 'free';
}

function parseCoverCrop(raw?: string): CoverCrop {
  if (!raw) return DEFAULT_COVER_CROP;
  try {
    return normalizeCoverCrop(JSON.parse(raw));
  } catch {
    return DEFAULT_COVER_CROP;
  }
}

function normalizeReaction(raw?: string | null): ReactionType | null {
  if (raw === 'like') return 'like';
  if (raw === 'dislike') return 'dislike';
  return null;
}

function normalizeStoryStatus(raw?: string, isPublishedFlag?: number): StoryStatus {
  if (raw === 'draft' || raw === 'published' || raw === 'inactive') return raw;
  if (isPublishedFlag !== undefined && Number(isPublishedFlag) === 0) return 'draft';
  return 'published';
}

function mapStory(row: StoryRow): Story {
  const accessTier = normalizeAccessTier(row.access_tier);
  const chapterCount = Number(row.chapter_count ?? 0);
  const status = normalizeStoryStatus(row.status, row.is_published);
  return {
    id: row.id,
    ownerId: row.owner_id ?? null,
    status,
    isPublished: status === 'published',
    title: row.title,
    synopsis: row.synopsis,
    coverImage: row.cover_image,
    coverCrop: parseCoverCrop(row.cover_crop),
    genre: row.genre ?? '',
    authorName: row.author_name ?? '',
    authorBio: row.author_bio ?? '',
    characterDetails: row.character_details,
    settingAtmosphere: row.setting_atmosphere,
    targetAudience: row.target_audience as TargetAudience,
    writingStyle: row.writing_style as WritingStyle,
    storyLength: row.story_length as StoryLength,
    language: row.language,
    aiModel: row.ai_model,
    accessTier,
    freeChapterCount:
      accessTier === 'freemium' && chapterCount <= 1
        ? chapterCount
        : accessTier === 'freemium' &&
          row.custom_free_count !== null &&
          row.custom_free_count !== undefined
        ? Number(row.custom_free_count)
        : getFreeChapterCount(accessTier, chapterCount),
    chapterCount,
    totalWords: Number(row.total_words ?? 0),
    viewCount: Number(row.view_count ?? 0),
    likeCount: Number(row.like_count ?? 0),
    dislikeCount: Number(row.dislike_count ?? 0),
    userReaction: normalizeReaction(row.user_reaction),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapChapter(row: ChapterRow): Chapter {
  const draftTitle = row.draft_title ?? null;
  const draftContent = row.draft_content ?? null;
  const draftUpdatedAt = row.draft_updated_at ?? null;
  return {
    id: row.id,
    storyId: row.story_id,
    chapterOrder: row.chapter_order,
    title: row.title,
    content: row.content,
    kind: row.kind as ChapterKind,
    wordCount: row.word_count,
    isPublished: row.is_published === undefined ? true : Number(row.is_published) !== 0,
    draftTitle,
    draftContent,
    draftUpdatedAt,
    hasUnpublishedDraft: draftTitle !== null || draftContent !== null,
    isFree: row.is_free === null || row.is_free === undefined ? null : Number(row.is_free) !== 0,
    viewCount: Number(row.view_count ?? 0),
    likeCount: Number(row.like_count ?? 0),
    dislikeCount: Number(row.dislike_count ?? 0),
    userReaction: normalizeReaction(row.user_reaction),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRevision(row: RevisionRow): ChapterRevision {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    title: row.title,
    content: row.content,
    note: row.note,
    createdAt: row.created_at,
  };
}

function mapPrompt(row: PromptRow): SavedPrompt {
  return {
    id: row.id,
    label: row.label,
    promptText: row.prompt_text,
    mode: row.mode as GenerationAction,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
  };
}

function seedStarterDataIfEmpty(): void {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM stories').get() as { count: number };
  if (existing.count > 0) return;

  const ts = nowIso();
  const s1Id = 'story_monsoon_viaduct';
  const s2Id = 'story_glass_observatory';

  db.prepare(`
    INSERT INTO stories (
      id, title, synopsis, cover_image, character_details, setting_atmosphere,
      target_audience, writing_style, story_length, language, ai_model, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    s1Id,
    'The Last Signal at Bhimbetka Halt',
    'During the heaviest monsoon in forty years, a retired telegraph clerk discovers an unscheduled brass lantern burning on a forgotten stone viaduct.',
    '/src/assets/images/cover_clockwork_monsoon_1797835569623.jpg',
    'Raghav Deshmukh (64): patient, observant retired stationmaster who keeps every timetable since 1978 in cloth-bound ledgers. Meera Nair (29): hydrologist measuring flood erosion along the Konkan viaduct, skeptical yet deeply curious about forgotten civic records.',
    'Coastal Western Ghats during late July monsoon. Persistent silver rain, wet basalt arches, kerosene lantern warmth against blue-grey fog, distant rumble of the night freight.',
    'Adult',
    'Descriptive',
    'Medium (600 - 900 words)',
    'English',
    'gemini-helium',
    ts,
    ts
  );

  const ch1Content = `The rain arrived in horizontal sheets before the evening bell could finish its third stroke. Along the stone viaduct, water poured from the carved weep-holes in neat, braided columns, disappearing into the mist that had swallowed the valley since dawn.

Raghav Deshmukh adjusted the wick of his storm lantern and stepped beneath the narrow timber awning of the halt platform. Officially, Bhimbetka Halt had not sold a ticket in eleven years. The paint on the station board had softened into pale chips, yet every Tuesday and Friday he swept the moss from the steps and oiled the iron lever of the outer signal—a habit born less from nostalgia than from respect for well-made things.

That evening, **a second light** flickered two arches across the bridge.

He raised his hand to shield his brow, counting the arches beneath the shifting cloud line. *Impossible,* he murmured. The inspection trolley had been canceled at noon because the culvert near Km 42 was running six inches below the sleepers. Whoever stood beneath that umbrella on the far abutment had walked the service parapet in the dark.

> "A bridge remembers weight differently than a road does," his father used to say. "Listen to the stone before you trust the timetable."

By the time Raghav crossed the slippery ballast with his oilskin buttoned to the collar, the stranger had folded a brass surveyor's tripod beside a waterproof satchel. It was a young woman with rain darkening the edges of her braid and a notebook held tightly inside a waxed sleeve.

"You're the gentleman who keeps the 1978 logbook," she said, raising her voice just enough to carry over the river rushing eighty feet below. "I'm Meera Nair. The district office told me the viaduct records were lost in the fire."

Raghav lowered the lantern so it cast a calm ring across the wet planks between them. <u>The fire had taken the parcel office, never the ledger room.</u>

"Some pages don't survive damp air," he replied quietly. "Come inside the shelter before the coastal wind turns. Whatever you came to measure, it will still be waiting when the kettle boils."`;

  const ch2Content = `Inside the tin-roofed clerk's cabin, the smell of damp cedar mingled with roasted chicory. Raghav unlocked a steel trunk resting on two bricks above the damp floor and withdrew three linen-bound ledgers tied with faded cotton tape.

Meera opened the topmost book slowly, careful not to crease the brittle margins. Between the ordinary entries—freight weights, lamp oil rations, monsoon culvert readings—ran neat **pencil annotations** in a smaller, tilted script. Every seven years, on the exact night the tide peaked against the southern estuary, someone had logged a **half-millimeter drift** in the fourth arch.

"Your predecessors tracked this manually," Meera whispered, tracing the column with her thumbnail. "Modern sensors only went on the bridge last spring."

She pulled a folded transparency sheet from her satchel and laid it over the 1991 page. *The curves matched almost line for line.* Where the river had shifted two meters west after the landslide, the old clerk had noted it in four economical words: *Channel hungry. Watch pier four.*`;

  db.prepare(`
    INSERT INTO chapters (id, story_id, chapter_order, title, content, kind, word_count, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('ch_monsoon_1', s1Id, 1, 'Lanterns on the Fourth Arch', ch1Content, 'chapter', countWords(ch1Content), ts, ts);

  db.prepare(`
    INSERT INTO chapters (id, story_id, chapter_order, title, content, kind, word_count, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('ch_monsoon_2', s1Id, 2, 'The Ledger Beneath the Floor', ch2Content, 'chapter', countWords(ch2Content), ts, ts);

  db.prepare(`
    INSERT INTO stories (
      id, title, synopsis, cover_image, character_details, setting_atmosphere,
      target_audience, writing_style, story_length, language, ai_model, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    s2Id,
    'Letters from the Glass Observatory',
    'An apprentice cartographer cataloging forgotten star plates uncovers margin notes predicting a comet nobody remembers naming.',
    '/src/assets/images/cover_glass_observatory_1797835567501.jpg',
    'Aanya Sen (23): meticulous astronomy fellow drawn to archival glass plates. Dr. Henrik Lind (58): quiet observatory archivist who refuses to seal the northern dome.',
    'High-altitude cedar ridge observatory under crisp autumn twilight. Cool glass domes, brass meridian circles, graphite pencils, silence interrupted only by ticking sidereal clocks.',
    'Young Adult',
    'Narrative',
    'Long (900 - 1200 words)',
    'English',
    'gemini-helium',
    ts,
    ts
  );

  const s2Ch1 = `Every plate in drawer fourteen smelled faintly of collodion and pine resin. Aanya lifted the glass rectangle toward the green-shaded desk lamp, resting her elbows on the felt blotter so her fingers would never slip.

Most of the 1934 autumn exposures carried neat white ink indices in the lower corner. **Plate 14-C** carried something else entirely: a crescent sketched in wax pencil, with a brief note dated four weeks *before* the moon could have been in that phase.

Across the rotunda, the sidereal clock clicked once—soft, exact, unhurried. Aanya set the loupe beside her notebook and stepped out onto the iron catwalk just as Dr. Lind swung open the curved shutter of the smaller dome.`;

  db.prepare(`
    INSERT INTO chapters (id, story_id, chapter_order, title, content, kind, word_count, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('ch_obs_1', s2Id, 1, 'Drawer Fourteen', s2Ch1, 'chapter', countWords(s2Ch1), ts, ts);

  const starterPrompts: Array<{ id: string; label: string; text: string; mode: GenerationAction }> = [
    {
      id: 'prompt_next_chapter',
      label: 'Advance tension with sensory detail',
      text: 'Continue directly from the last chapter. Introduce a subtle clue that forces the protagonists to leave shelter before midnight, keeping pacing taut and dialogue grounded.',
      mode: 'chapter',
    },
    {
      id: 'prompt_plot_twist',
      label: 'Reveal hidden motive behind the records',
      text: 'Craft an unexpected but earned plot twist revealing that a trusted archival record was deliberately altered decades ago to protect someone still alive.',
      mode: 'plot_twist',
    },
    {
      id: 'prompt_character_arc',
      label: 'Quiet turning point between leads',
      text: 'Write a character arc beat where the cautious mentor confronts their own regret and shares an unspoken truth with the younger protagonist.',
      mode: 'character_arc',
    },
    {
      id: 'prompt_opening_scene',
      label: 'Evocative chapter opening in weather',
      text: 'Open the next chapter with a distinct shift in weather and light, anchoring the reader inside a single concrete object before widening into the scene.',
      mode: 'chapter',
    },
  ];

  const insertPrompt = db.prepare(`
    INSERT INTO prompts (id, label, prompt_text, mode, last_used_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const p of starterPrompts) {
    insertPrompt.run(p.id, p.label, p.text, p.mode, ts, ts);
  }
}

seedStarterDataIfEmpty();

function normalizeTitleForMatch(title: string): string {
  return title.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function syncAllStoryOutlines(): void {
  const stories = db.prepare('SELECT id FROM stories').all() as unknown as Array<{ id: string }>;
  for (const s of stories) {
    try {
      syncOutlineWithChapters(s.id, { orderSource: 'chapters' });
    } catch {
      // Skip any corrupted story row without blocking server startup
    }
  }
}

syncAllStoryOutlines();

function touchStory(storyId: string): void {
  db.prepare('UPDATE stories SET updated_at = ? WHERE id = ?').run(nowIso(), storyId);
}

export function listStories(
  actorKey?: string | null,
  viewer?: { id: string; role: UserRole } | null
): Story[] {
  const safeActor = actorKey ?? '';
  const viewerRole = viewer?.role ?? 'guest';
  const viewerId = viewer?.id ?? '';

  const rows = db.prepare(`
    SELECT
      s.*,
      CASE
        WHEN ? = 'admin' OR (? = 'writer' AND s.owner_id = ?)
          THEN (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id)
        ELSE (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_published = 1)
      END AS chapter_count,
      CASE
        WHEN s.access_tier = 'freemium'
          AND EXISTS (SELECT 1 FROM chapters ch WHERE ch.story_id = s.id AND ch.is_free IS NOT NULL)
          THEN (
            SELECT COUNT(*) FROM chapters ch
            WHERE ch.story_id = s.id
              AND ch.is_free = 1
              AND (? = 'admin' OR (? = 'writer' AND s.owner_id = ?) OR ch.is_published = 1)
          )
        ELSE NULL
      END AS custom_free_count,
      CASE
        WHEN ? = 'admin' OR (? = 'writer' AND s.owner_id = ?)
          THEN COALESCE((SELECT SUM(ch.word_count) FROM chapters ch WHERE ch.story_id = s.id), 0)
        ELSE COALESCE((SELECT SUM(ch.word_count) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_published = 1), 0)
      END AS total_words,
      (SELECT COUNT(*) FROM story_views sv WHERE sv.story_id = s.id) AS view_count,
      (SELECT COUNT(*) FROM story_reactions sr WHERE sr.story_id = s.id AND sr.reaction = 'like') AS like_count,
      (SELECT COUNT(*) FROM story_reactions sr WHERE sr.story_id = s.id AND sr.reaction = 'dislike') AS dislike_count,
      (SELECT sr.reaction FROM story_reactions sr WHERE sr.story_id = s.id AND sr.actor_key = ? LIMIT 1) AS user_reaction
    FROM stories s
    WHERE (
      ? = 'admin'
      OR s.status = 'published'
      OR (? = 'writer' AND s.owner_id = ?)
    )
    ORDER BY s.updated_at DESC
  `).all(
    viewerRole,
    viewerRole,
    viewerId,
    viewerRole,
    viewerRole,
    viewerId,
    viewerRole,
    viewerRole,
    viewerId,
    safeActor,
    viewerRole,
    viewerRole,
    viewerId
  ) as unknown as StoryRow[];

  return rows.map(mapStory);
}

export function getStoryDetail(storyId: string, actorKey?: string | null): StoryDetail | null {
  const safeActor = actorKey ?? '';
  const storyRow = db.prepare(`
    SELECT
      s.*,
      COUNT(DISTINCT c.id) AS chapter_count,
      CASE
        WHEN s.access_tier = 'freemium'
          AND EXISTS (SELECT 1 FROM chapters ch WHERE ch.story_id = s.id AND ch.is_free IS NOT NULL)
          THEN (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_free = 1)
        ELSE NULL
      END AS custom_free_count,
      COALESCE((SELECT SUM(ch.word_count) FROM chapters ch WHERE ch.story_id = s.id), 0) AS total_words,
      (SELECT COUNT(*) FROM story_views sv WHERE sv.story_id = s.id) AS view_count,
      (SELECT COUNT(*) FROM story_reactions sr WHERE sr.story_id = s.id AND sr.reaction = 'like') AS like_count,
      (SELECT COUNT(*) FROM story_reactions sr WHERE sr.story_id = s.id AND sr.reaction = 'dislike') AS dislike_count,
      (SELECT sr.reaction FROM story_reactions sr WHERE sr.story_id = s.id AND sr.actor_key = ? LIMIT 1) AS user_reaction
    FROM stories s
    LEFT JOIN chapters c ON c.story_id = s.id
    WHERE s.id = ?
    GROUP BY s.id
  `).get(safeActor, storyId) as unknown as StoryRow | undefined;

  if (!storyRow) return null;

  const chapterRows = db.prepare(`
    SELECT
      ch.*,
      (SELECT COUNT(*) FROM chapter_views cv WHERE cv.chapter_id = ch.id) AS view_count,
      (SELECT COUNT(*) FROM chapter_reactions cr WHERE cr.chapter_id = ch.id AND cr.reaction = 'like') AS like_count,
      (SELECT COUNT(*) FROM chapter_reactions cr WHERE cr.chapter_id = ch.id AND cr.reaction = 'dislike') AS dislike_count,
      (SELECT cr.reaction FROM chapter_reactions cr WHERE cr.chapter_id = ch.id AND cr.actor_key = ? LIMIT 1) AS user_reaction
    FROM chapters ch
    WHERE ch.story_id = ?
    ORDER BY ch.chapter_order ASC, ch.created_at ASC
  `).all(safeActor, storyId) as unknown as ChapterRow[];

  return {
    ...mapStory(storyRow),
    chapters: chapterRows.map(mapChapter),
  };
}

export interface CreateStoryInput {
  ownerId?: string | null;
  status?: StoryStatus;
  isPublished?: boolean;
  title: string;
  synopsis?: string;
  coverImage?: string;
  coverCrop?: CoverCrop;
  genre?: string;
  authorName?: string;
  authorBio?: string;
  characterDetails: string;
  settingAtmosphere?: string;
  targetAudience: TargetAudience;
  writingStyle: WritingStyle;
  storyLength: StoryLength;
  language: string;
  aiModel: string;
  accessTier?: AccessTier;
}

export function createStory(input: CreateStoryInput): StoryDetail {
  const id = `story_${crypto.randomUUID().slice(0, 12)}`;
  const ts = nowIso();
  const cropJson = JSON.stringify(normalizeCoverCrop(input.coverCrop));
  const status: StoryStatus =
    input.status ?? (input.isPublished === true ? 'published' : 'draft');
  const isPublished = status === 'published' ? 1 : 0;
  db.prepare(`
    INSERT INTO stories (
      id, owner_id, status, is_published, title, synopsis, cover_image, cover_crop, genre, author_name, author_bio,
      character_details, setting_atmosphere,
      target_audience, writing_style, story_length, language, ai_model, access_tier, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.ownerId ?? null,
    status,
    isPublished,
    input.title.trim(),
    (input.synopsis ?? '').trim(),
    (input.coverImage ?? '').trim(),
    cropJson,
    (input.genre ?? '').trim(),
    (input.authorName ?? '').trim(),
    (input.authorBio ?? '').trim(),
    input.characterDetails.trim(),
    (input.settingAtmosphere ?? '').trim(),
    input.targetAudience,
    input.writingStyle,
    input.storyLength,
    input.language,
    input.aiModel,
    normalizeAccessTier(input.accessTier),
    ts,
    ts
  );
  return getStoryDetail(id)!;
}

export type UpdateStoryInput = Partial<CreateStoryInput>;

export function updateStory(storyId: string, patch: UpdateStoryInput): StoryDetail | null {
  const current = db.prepare('SELECT * FROM stories WHERE id = ?').get(storyId) as unknown as StoryRow | undefined;
  if (!current) return null;

  const ts = nowIso();
  const nextCropJson =
    patch.coverCrop !== undefined
      ? JSON.stringify(normalizeCoverCrop(patch.coverCrop))
      : current.cover_crop ?? '';
  const currentStatus = normalizeStoryStatus(current.status, current.is_published);
  const nextStatus: StoryStatus =
    patch.status !== undefined
      ? patch.status
      : patch.isPublished !== undefined
      ? patch.isPublished
        ? 'published'
        : currentStatus === 'inactive'
        ? 'inactive'
        : 'draft'
      : currentStatus;
  const nextPublished = nextStatus === 'published' ? 1 : 0;

  db.prepare(`
    UPDATE stories SET
      status = ?,
      is_published = ?,
      title = ?,
      synopsis = ?,
      cover_image = ?,
      cover_crop = ?,
      genre = ?,
      author_name = ?,
      author_bio = ?,
      character_details = ?,
      setting_atmosphere = ?,
      target_audience = ?,
      writing_style = ?,
      story_length = ?,
      language = ?,
      ai_model = ?,
      access_tier = ?,
      updated_at = ?
    WHERE id = ?
  `).run(
    nextStatus,
    nextPublished,
    (patch.title ?? current.title).trim(),
    (patch.synopsis ?? current.synopsis).trim(),
    (patch.coverImage ?? current.cover_image).trim(),
    nextCropJson,
    (patch.genre ?? current.genre ?? '').trim(),
    (patch.authorName ?? current.author_name ?? '').trim(),
    (patch.authorBio ?? current.author_bio ?? '').trim(),
    (patch.characterDetails ?? current.character_details).trim(),
    (patch.settingAtmosphere ?? current.setting_atmosphere).trim(),
    patch.targetAudience ?? current.target_audience,
    patch.writingStyle ?? current.writing_style,
    patch.storyLength ?? current.story_length,
    patch.language ?? current.language,
    patch.aiModel ?? current.ai_model,
    patch.accessTier ? normalizeAccessTier(patch.accessTier) : normalizeAccessTier(current.access_tier),
    ts,
    storyId
  );

  return getStoryDetail(storyId);
}

export function publishAllDraftChaptersForStory(storyId: string): number {
  return runInTransaction(() => {
    const draftRows = (db
      .prepare('SELECT * FROM chapters WHERE story_id = ? AND is_published = 0')
      .all(storyId) as unknown as ChapterRow[]).filter(
      (row) => (row.draft_content ?? row.content).trim().length > 0
    );
    if (draftRows.length === 0) return 0;

    const ts = nowIso();
    for (const row of draftRows) {
      const nextTitle = (row.draft_title ?? row.title).trim() || row.title;
      const nextContent = row.draft_content ?? row.content;
      const words = countWords(nextContent);
      recordRevision(row.id, row.title, row.content, 'Published chapter with story');
      db.prepare(`
        UPDATE chapters
        SET title = ?, content = ?, word_count = ?, is_published = 1,
            draft_title = NULL, draft_content = NULL, draft_updated_at = NULL, updated_at = ?
        WHERE id = ? AND story_id = ?
      `).run(nextTitle, nextContent, words, ts, row.id, storyId);
      if (nextTitle !== row.title) {
        db.prepare(`
          UPDATE story_outlines SET title = ?, updated_at = ?
          WHERE drafted_chapter_id = ? AND story_id = ?
        `).run(nextTitle, ts, row.id, storyId);
      }
    }
    touchStory(storyId);
    syncOutlineWithChapters(storyId, { orderSource: 'chapters' });
    return draftRows.length;
  });
}

export function setStoryFreeChapterIds(storyId: string, freeChapterIds: string[]): void {
  runInTransaction(() => {
    const rows = db
      .prepare('SELECT id FROM chapters WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC')
      .all(storyId) as unknown as Array<{ id: string }>;
    if (rows.length === 0) return;
    const allowed = new Set(freeChapterIds);
    const updateStmt = db.prepare('UPDATE chapters SET is_free = ?, updated_at = ? WHERE id = ? AND story_id = ?');
    const ts = nowIso();
    for (const row of rows) {
      updateStmt.run(allowed.has(row.id) ? 1 : 0, ts, row.id, storyId);
    }
    touchStory(storyId);
  });
}

export function resetStoryFreeChapterSelection(storyId: string): void {
  runInTransaction(() => {
    db.prepare('UPDATE chapters SET is_free = NULL, updated_at = ? WHERE story_id = ?').run(
      nowIso(),
      storyId
    );
    touchStory(storyId);
  });
}

export function toggleChapterFreeForFreemium(
  storyId: string,
  chapterId: string,
  isFree: boolean
): Chapter | null {
  return runInTransaction(() => {
    const rows = db
      .prepare('SELECT id, is_free FROM chapters WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC')
      .all(storyId) as unknown as Array<{ id: string; is_free: number | null }>;
    if (rows.length === 0 || !rows.some((r) => r.id === chapterId)) return null;

    const hasCustom = rows.some((r) => r.is_free !== null && r.is_free !== undefined);
    const ts = nowIso();
    const updateStmt = db.prepare('UPDATE chapters SET is_free = ?, updated_at = ? WHERE id = ? AND story_id = ?');

    if (!hasCustom) {
      const defaultFreeCount = getFreeChapterCount('freemium', rows.length);
      rows.forEach((row, index) => {
        const nextVal = row.id === chapterId ? (isFree ? 1 : 0) : index < defaultFreeCount ? 1 : 0;
        updateStmt.run(nextVal, ts, row.id, storyId);
      });
    } else {
      updateStmt.run(isFree ? 1 : 0, ts, chapterId, storyId);
    }

    touchStory(storyId);
    return getChapterById(chapterId);
  });
}

export function ensureFreemiumMinimumAfterChange(storyId: string): boolean {
  return runInTransaction(() => {
    const storyRow = db
      .prepare('SELECT access_tier FROM stories WHERE id = ?')
      .get(storyId) as unknown as { access_tier: string } | undefined;
    if (!storyRow || storyRow.access_tier !== 'freemium') return false;

    const rows = db
      .prepare(
        'SELECT id, is_published, is_free FROM chapters WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC'
      )
      .all(storyId) as unknown as Array<{ id: string; is_published: number; is_free: number | null }>;

    if (rows.length === 0) return false;
    const hasCustom = rows.some((r) => r.is_free !== null && r.is_free !== undefined);
    if (!hasCustom) return false;

    const published = rows.filter((r) => Number(r.is_published) !== 0);
    const scoped = published.length > 0 ? published : rows;
    const minFree = getMinFreeChapterCount(scoped.length);
    let freeCount = scoped.filter((r) => r.is_free === 1).length;
    if (freeCount >= minFree) return false;

    const ts = nowIso();
    const promoteStmt = db.prepare('UPDATE chapters SET is_free = 1, updated_at = ? WHERE id = ? AND story_id = ?');
    for (const row of scoped) {
      if (freeCount >= minFree) break;
      if (row.is_free !== 1) {
        promoteStmt.run(ts, row.id, storyId);
        freeCount += 1;
      }
    }
    touchStory(storyId);
    return true;
  });
}

export function deleteStory(storyId: string): boolean {
  const res = db.prepare('DELETE FROM stories WHERE id = ?').run(storyId);
  return Number(res.changes) > 0;
}

export function getChapterById(chapterId: string): Chapter | null {
  const row = db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as unknown as ChapterRow | undefined;
  return row ? mapChapter(row) : null;
}

export function createChapter(
  storyId: string,
  title: string,
  content: string,
  kind: ChapterKind = 'chapter',
  isPublished = true
): Chapter | null {
  return runInTransaction(() => {
    const storyExists = db.prepare('SELECT id FROM stories WHERE id = ?').get(storyId);
    if (!storyExists) return null;

    const maxOrderRow = db
      .prepare('SELECT COALESCE(MAX(chapter_order), 0) AS max_order FROM chapters WHERE story_id = ?')
      .get(storyId) as unknown as { max_order: number };
    const order = Number(maxOrderRow.max_order) + 1;

    const id = `ch_${crypto.randomUUID().slice(0, 12)}`;
    const ts = nowIso();
    const resolvedTitle = title.trim() || `Chapter ${order}`;
    const words = countWords(content);

    db.prepare(`
      INSERT INTO chapters (id, story_id, chapter_order, title, content, kind, word_count, is_published, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, storyId, order, resolvedTitle, content, kind, words, isPublished ? 1 : 0, ts, ts);

    const arcStage =
      kind === 'plot_twist'
        ? 'Plot Twist'
        : kind === 'character_arc'
        ? 'Character Arc'
        : 'Drafted';
    const normalizedTitle = normalizeTitleForMatch(resolvedTitle);
    const unlinkedOutlines = db
      .prepare(
        'SELECT id, title, chapter_order FROM story_outlines WHERE story_id = ? AND drafted_chapter_id IS NULL ORDER BY chapter_order ASC, created_at ASC'
      )
      .all(storyId) as unknown as Array<{ id: string; title: string; chapter_order: number }>;
    const matchingBeat = normalizedTitle
      ? unlinkedOutlines.find((o) => normalizeTitleForMatch(o.title) === normalizedTitle)
      : undefined;

    if (matchingBeat) {
      db.prepare(`
        UPDATE story_outlines SET drafted_chapter_id = ?, title = ?, updated_at = ?
        WHERE id = ?
      `).run(id, resolvedTitle, ts, matchingBeat.id);
    } else {
      const maxOutlineRow = db
        .prepare('SELECT COALESCE(MAX(chapter_order), 0) AS max_order FROM story_outlines WHERE story_id = ?')
        .get(storyId) as unknown as { max_order: number };
      const outlineOrder = Math.max(order, Number(maxOutlineRow.max_order) + 1);
      db.prepare(`
        INSERT INTO story_outlines (
          id, story_id, chapter_order, title, arc_stage, summary, drafted_chapter_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?)
      `).run(`out_${crypto.randomUUID().slice(0, 12)}`, storyId, outlineOrder, resolvedTitle, arcStage, id, ts, ts);
    }

    touchStory(storyId);
    syncOutlineWithChapters(storyId, { orderSource: 'chapters' });
    return getChapterById(id);
  });
}

export function recordRevision(chapterId: string, title: string, content: string, note: string): void {
  db.prepare(`
    INSERT INTO chapter_revisions (id, chapter_id, title, content, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(`rev_${crypto.randomUUID().slice(0, 12)}`, chapterId, title, content, note, nowIso());

  // Keep most recent 25 revisions per chapter
  db.prepare(`
    DELETE FROM chapter_revisions
    WHERE chapter_id = ?
      AND id NOT IN (
        SELECT id FROM chapter_revisions
        WHERE chapter_id = ?
        ORDER BY created_at DESC
        LIMIT 25
      )
  `).run(chapterId, chapterId);
}

export function updateChapter(
  chapterId: string,
  patch: {
    title?: string;
    content?: string;
    kind?: ChapterKind;
    isPublished?: boolean;
    saveAsDraft?: boolean;
    discardDraft?: boolean;
    saveRevisionNote?: string;
  }
): Chapter | null {
  return runInTransaction(() => {
    const current = db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as unknown as ChapterRow | undefined;
    if (!current) return null;

    const currentPublished = current.is_published === undefined ? true : Number(current.is_published) !== 0;
    const currentDraftTitle = current.draft_title ?? null;
    const currentDraftContent = current.draft_content ?? null;
    const hasCurrentDraft = currentDraftTitle !== null || currentDraftContent !== null;
    const effectiveTitle = currentDraftTitle ?? current.title;
    const effectiveContent = currentDraftContent ?? current.content;
    const nextKind = patch.kind ?? (current.kind as ChapterKind);
    const ts = nowIso();

    const syncKindToOutline = () => {
      if (nextKind === current.kind) return;
      const nextDefaultStage =
        nextKind === 'plot_twist'
          ? 'Plot Twist'
          : nextKind === 'character_arc'
          ? 'Character Arc'
          : 'Drafted';
      db.prepare(`
        UPDATE story_outlines SET arc_stage = ?, updated_at = ?
        WHERE drafted_chapter_id = ? AND story_id = ?
          AND arc_stage IN ('Drafted', 'Plot Twist', 'Character Arc')
      `).run(nextDefaultStage, ts, chapterId, current.story_id);
    };

    if (patch.discardDraft) {
      db.prepare(`
        UPDATE chapters SET
          draft_title = NULL,
          draft_content = NULL,
          draft_updated_at = NULL,
          updated_at = ?
        WHERE id = ?
      `).run(ts, chapterId);
      touchStory(current.story_id);
      return getChapterById(chapterId);
    }

    // Saving edits as draft on an ALREADY-published chapter preserves the live published version
    if (patch.saveAsDraft && currentPublished && patch.isPublished !== true) {
      const nextDraftTitle = (patch.title ?? effectiveTitle).trim() || current.title;
      const nextDraftContent = patch.content ?? effectiveContent;

      if (
        patch.saveRevisionNote &&
        (nextDraftContent !== effectiveContent || nextDraftTitle !== effectiveTitle)
      ) {
        recordRevision(chapterId, effectiveTitle, effectiveContent, patch.saveRevisionNote);
      }

      const matchesLive = nextDraftTitle === current.title && nextDraftContent === current.content;
      db.prepare(`
        UPDATE chapters SET
          kind = ?,
          draft_title = ?,
          draft_content = ?,
          draft_updated_at = ?,
          updated_at = ?
        WHERE id = ?
      `).run(
        nextKind,
        matchesLive ? null : nextDraftTitle,
        matchesLive ? null : nextDraftContent,
        matchesLive ? null : ts,
        ts,
        chapterId
      );

      syncKindToOutline();
      touchStory(current.story_id);
      syncOutlineWithChapters(current.story_id, { orderSource: 'chapters' });
      return getChapterById(chapterId);
    }

    // Publishing promotes draft buffer to live and clears draft columns
    if (patch.isPublished === true) {
      const nextTitle = (patch.title ?? effectiveTitle).trim() || current.title;
      const nextContent = patch.content ?? effectiveContent;

      if (
        patch.saveRevisionNote &&
        (nextContent !== current.content ||
          nextTitle !== current.title ||
          !currentPublished ||
          hasCurrentDraft)
      ) {
        recordRevision(chapterId, current.title, current.content, patch.saveRevisionNote);
      }

      const words = countWords(nextContent);
      db.prepare(`
        UPDATE chapters SET
          title = ?,
          content = ?,
          kind = ?,
          word_count = ?,
          is_published = 1,
          draft_title = NULL,
          draft_content = NULL,
          draft_updated_at = NULL,
          updated_at = ?
        WHERE id = ?
      `).run(nextTitle, nextContent, nextKind, words, ts, chapterId);

      if (nextTitle !== current.title) {
        db.prepare(`
          UPDATE story_outlines SET title = ?, updated_at = ?
          WHERE drafted_chapter_id = ? AND story_id = ?
        `).run(nextTitle, ts, chapterId, current.story_id);
      }
      syncKindToOutline();
      touchStory(current.story_id);
      syncOutlineWithChapters(current.story_id, { orderSource: 'chapters' });
      return getChapterById(chapterId);
    }

    // Unpublished chapter (or explicit unpublish/direct update)
    const nextPublished = patch.isPublished ?? currentPublished;
    if (
      patch.saveRevisionNote &&
      ((patch.content !== undefined && patch.content !== current.content) ||
        hasCurrentDraft ||
        nextPublished !== currentPublished)
    ) {
      recordRevision(chapterId, current.title, current.content, patch.saveRevisionNote);
      if (hasCurrentDraft && (effectiveContent !== current.content || effectiveTitle !== current.title)) {
        recordRevision(chapterId, effectiveTitle, effectiveContent, `${patch.saveRevisionNote} (with draft edits)`);
      }
    }

    const nextTitle = (patch.title ?? effectiveTitle).trim() || effectiveTitle || current.title;
    // When unpublishing, never overwrite non-empty saved content with an empty string from a stale client buffer
    const incomingContent = patch.content;
    const nextContent =
      incomingContent === undefined
        ? effectiveContent
        : patch.isPublished === false && incomingContent.trim().length === 0 && effectiveContent.trim().length > 0
        ? effectiveContent
        : incomingContent;
    const words = countWords(nextContent);

    db.prepare(`
      UPDATE chapters SET
        title = ?,
        content = ?,
        kind = ?,
        word_count = ?,
        is_published = ?,
        draft_title = NULL,
        draft_content = NULL,
        draft_updated_at = NULL,
        updated_at = ?
      WHERE id = ?
    `).run(nextTitle, nextContent, nextKind, words, nextPublished ? 1 : 0, ts, chapterId);

    if (nextTitle !== current.title) {
      db.prepare(`
        UPDATE story_outlines SET title = ?, updated_at = ?
        WHERE drafted_chapter_id = ? AND story_id = ?
      `).run(nextTitle, ts, chapterId, current.story_id);
    }
    syncKindToOutline();
    touchStory(current.story_id);
    syncOutlineWithChapters(current.story_id, { orderSource: 'chapters' });
    return getChapterById(chapterId);
  });
}

export function deleteChapter(chapterId: string): boolean {
  return runInTransaction(() => {
    const current = db.prepare('SELECT story_id FROM chapters WHERE id = ?').get(chapterId) as unknown as
      | { story_id: string }
      | undefined;
    if (!current) return false;

    // Remove the linked outline entry first so no ghost item remains
    db.prepare('DELETE FROM story_outlines WHERE story_id = ? AND drafted_chapter_id = ?').run(
      current.story_id,
      chapterId
    );

    const res = db.prepare('DELETE FROM chapters WHERE id = ?').run(chapterId);
    if (Number(res.changes) === 0) return false;

    resequenceChapters(current.story_id);
    touchStory(current.story_id);
    return true;
  });
}

export function resequenceChapters(storyId: string, orderedIds?: string[]): Chapter[] {
  return runInTransaction(() => {
    const rows = db.prepare(`
      SELECT id FROM chapters WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC
    `).all(storyId) as unknown as Array<{ id: string }>;

    const existingIds = rows.map((r) => r.id);
    const finalOrder =
      orderedIds && orderedIds.length > 0
        ? [
            ...orderedIds.filter((id) => existingIds.includes(id)),
            ...existingIds.filter((id) => !orderedIds.includes(id)),
          ]
        : existingIds;

    const updateOrder = db.prepare('UPDATE chapters SET chapter_order = ? WHERE id = ? AND story_id = ?');
    finalOrder.forEach((id, index) => {
      updateOrder.run(index + 1, id, storyId);
    });

    // Mirror chapter ordering into linked outline entries (preserving unlinked planned beats after or in place)
    syncOutlineWithChapters(storyId, { orderSource: 'chapters' });
    touchStory(storyId);

    const updated = db.prepare(`
      SELECT * FROM chapters WHERE story_id = ? ORDER BY chapter_order ASC
    `).all(storyId) as unknown as ChapterRow[];
    return updated.map(mapChapter);
  });
}

export function mergeChapterIntoTarget(
  sourceChapterId: string,
  targetChapterId: string,
  deleteSource = true
): { targetChapter: Chapter; removedSourceId: string | null } | null {
  return runInTransaction(() => {
    if (sourceChapterId === targetChapterId) return null;

    const source = db.prepare('SELECT * FROM chapters WHERE id = ?').get(sourceChapterId) as unknown as
      | ChapterRow
      | undefined;
    const target = db.prepare('SELECT * FROM chapters WHERE id = ?').get(targetChapterId) as unknown as
      | ChapterRow
      | undefined;
    if (!source || !target || source.story_id !== target.story_id) return null;

    const targetEffectiveTitle = target.draft_title ?? target.title;
    const targetEffectiveContent = target.draft_content ?? target.content;
    const sourceEffectiveContent = source.draft_content ?? source.content;
    const targetPublished = target.is_published === undefined ? true : Number(target.is_published) !== 0;

    // Save a revision snapshot before modifying the target chapter
    recordRevision(
      target.id,
      targetEffectiveTitle,
      targetEffectiveContent,
      `Before merging "${source.title}"`
    );

    const sectionDivider =
      source.kind === 'plot_twist'
        ? `\n\n---\n\n### Plot Twist — ${source.title}\n\n`
        : source.kind === 'character_arc'
        ? `\n\n---\n\n### Character Arc — ${source.title}\n\n`
        : `\n\n---\n\n### ${source.title}\n\n`;

    const mergedContent = `${targetEffectiveContent.trimEnd()}${sectionDivider}${sourceEffectiveContent.trimStart()}`;
    const updatedTarget = updateChapter(target.id, {
      content: mergedContent,
      saveAsDraft: targetPublished ? true : undefined,
    });
    if (!updatedTarget) return null;

    let removedSourceId: string | null = null;
    if (deleteSource) {
      db.prepare('DELETE FROM story_outlines WHERE story_id = ? AND drafted_chapter_id = ?').run(
        source.story_id,
        source.id
      );
      db.prepare('DELETE FROM chapters WHERE id = ?').run(source.id);
      resequenceChapters(source.story_id);
      removedSourceId = source.id;
    }

    touchStory(source.story_id);
    return { targetChapter: updatedTarget, removedSourceId };
  });
}

export function splitChapterAtLine(
  sourceChapterId: string,
  title: string,
  startLineNumber: number,
  currentContent?: string
): { sourceChapter: Chapter; newChapter: Chapter } | null {
  return runInTransaction(() => {
    const source = db.prepare('SELECT * FROM chapters WHERE id = ?').get(sourceChapterId) as unknown as
      | ChapterRow
      | undefined;
    if (!source) return null;

    const content = currentContent ?? source.content;
    const lineCount = content.length === 0 ? 0 : content.split(/\r\n|\n|\r/).length;
    const minimumStartLine = Math.floor(lineCount / 2) + 1;
    if (startLineNumber < 2 || startLineNumber < minimumStartLine || startLineNumber > lineCount) return null;

    let splitOffset = 0;
    let line = 1;
    const newlinePattern = /\r\n|\n|\r/g;
    let match: RegExpExecArray | null;
    while ((match = newlinePattern.exec(content)) && line < startLineNumber) {
      splitOffset = match.index + match[0].length;
      line++;
    }
    if (line !== startLineNumber) return null;

    const sourceContent = content.slice(0, splitOffset).trimEnd();
    const newContent = content.slice(splitOffset).trimStart();
    if (!sourceContent.trim() || !newContent.trim()) return null;

    syncOutlineWithChapters(source.story_id);
    recordRevision(source.id, source.title, source.content, `Before splitting chapter at line ${startLineNumber}`);

    const ts = nowIso();
    const sourceOrder = Number(source.chapter_order);
    db.prepare(`
      UPDATE chapters SET chapter_order = chapter_order + 1
      WHERE story_id = ? AND chapter_order > ?
    `).run(source.story_id, sourceOrder);

    const newChapterId = `ch_${crypto.randomUUID().slice(0, 12)}`;
    const newOrder = sourceOrder + 1;
    const resolvedNewTitle = title.trim() || `Chapter ${newOrder}`;
    db.prepare(`
      INSERT INTO chapters (
        id, story_id, chapter_order, title, content, kind, word_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newChapterId,
      source.story_id,
      newOrder,
      resolvedNewTitle,
      newContent,
      source.kind,
      countWords(newContent),
      ts,
      ts
    );

    db.prepare(`
      UPDATE chapters SET content = ?, word_count = ?, updated_at = ?
      WHERE id = ?
    `).run(sourceContent, countWords(sourceContent), ts, source.id);

    const sourceOutline = db
      .prepare('SELECT chapter_order FROM story_outlines WHERE story_id = ? AND drafted_chapter_id = ?')
      .get(source.story_id, source.id) as unknown as { chapter_order: number } | undefined;
    const outlineInsertOrder = sourceOutline ? Number(sourceOutline.chapter_order) + 1 : newOrder;

    db.prepare(`
      UPDATE story_outlines SET chapter_order = chapter_order + 1, updated_at = ?
      WHERE story_id = ? AND chapter_order >= ?
    `).run(ts, source.story_id, outlineInsertOrder);
    db.prepare(`
      INSERT INTO story_outlines (
        id, story_id, chapter_order, title, arc_stage, summary, drafted_chapter_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'Drafted', '', ?, ?, ?)
    `).run(
      `out_${crypto.randomUUID().slice(0, 12)}`,
      source.story_id,
      outlineInsertOrder,
      resolvedNewTitle,
      newChapterId,
      ts,
      ts
    );

    syncOutlineWithChapters(source.story_id, { orderSource: 'chapters' });
    touchStory(source.story_id);
    const sourceChapter = getChapterById(source.id);
    const newChapter = getChapterById(newChapterId);
    if (!sourceChapter || !newChapter) return null;
    return { sourceChapter, newChapter };
  });
}

export function listChapterRevisions(chapterId: string): ChapterRevision[] {
  const rows = db.prepare(`
    SELECT * FROM chapter_revisions
    WHERE chapter_id = ?
    ORDER BY created_at DESC
    LIMIT 25
  `).all(chapterId) as unknown as RevisionRow[];
  return rows.map(mapRevision);
}

export function restoreChapterRevision(chapterId: string, revisionId: string): Chapter | null {
  const current = db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as unknown as
    | ChapterRow
    | undefined;
  const rev = db.prepare('SELECT * FROM chapter_revisions WHERE id = ? AND chapter_id = ?').get(
    revisionId,
    chapterId
  ) as unknown as RevisionRow | undefined;

  if (!current || !rev) return null;

  const backupTitle = current.draft_title ?? current.title;
  const backupContent = current.draft_content ?? current.content;
  recordRevision(chapterId, backupTitle, backupContent, 'Before restoring revision');
  return updateChapter(chapterId, { title: rev.title, content: rev.content, saveAsDraft: true });
}

export function listPrompts(limit = 25): SavedPrompt[] {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const rows = db.prepare(`
    SELECT * FROM prompts
    ORDER BY last_used_at DESC
    LIMIT ?
  `).all(safeLimit) as unknown as PromptRow[];
  return rows.map(mapPrompt);
}

export function savePrompt(promptText: string, mode: GenerationAction = 'chapter', label?: string): SavedPrompt {
  const trimmed = promptText.trim();
  const ts = nowIso();
  const existing = db
    .prepare('SELECT * FROM prompts WHERE prompt_text = ? AND mode = ? LIMIT 1')
    .get(trimmed, mode) as unknown as PromptRow | undefined;

  if (existing) {
    db.prepare('UPDATE prompts SET last_used_at = ?, label = ? WHERE id = ?').run(
      ts,
      label?.trim() || existing.label,
      existing.id
    );
    const updated = db.prepare('SELECT * FROM prompts WHERE id = ?').get(existing.id) as unknown as PromptRow;
    return mapPrompt(updated);
  }

  const autoLabel =
    label?.trim() ||
    (trimmed.length > 52 ? `${trimmed.slice(0, 52).trim()}…` : trimmed);
  const id = `prompt_${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(`
    INSERT INTO prompts (id, label, prompt_text, mode, last_used_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, autoLabel, trimmed, mode, ts, ts);

  const created = db.prepare('SELECT * FROM prompts WHERE id = ?').get(id) as unknown as PromptRow;
  return mapPrompt(created);
}

export function touchPrompt(promptId: string): SavedPrompt | null {
  const existing = db.prepare('SELECT * FROM prompts WHERE id = ?').get(promptId) as unknown as PromptRow | undefined;
  if (!existing) return null;
  db.prepare('UPDATE prompts SET last_used_at = ? WHERE id = ?').run(nowIso(), promptId);
  const updated = db.prepare('SELECT * FROM prompts WHERE id = ?').get(promptId) as unknown as PromptRow;
  return mapPrompt(updated);
}

interface OutlineRow {
  id: string;
  story_id: string;
  chapter_order: number;
  title: string;
  arc_stage: string;
  summary: string;
  drafted_chapter_id: string | null;
  chapter_is_published?: number | null;
  chapter_has_draft?: number | null;
  created_at: string;
  updated_at: string;
}

function mapOutline(row: OutlineRow): OutlineItem {
  return {
    id: row.id,
    storyId: row.story_id,
    chapterOrder: row.chapter_order,
    title: row.title,
    arcStage: row.arc_stage,
    summary: row.summary,
    draftedChapterId: row.drafted_chapter_id,
    chapterIsPublished:
      row.chapter_is_published === undefined || row.chapter_is_published === null
        ? null
        : Number(row.chapter_is_published) !== 0,
    chapterHasUnpublishedDraft:
      row.chapter_has_draft === undefined || row.chapter_has_draft === null
        ? null
        : Number(row.chapter_has_draft) !== 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listOutline(storyId: string): OutlineItem[] {
  syncOutlineWithChapters(storyId, { orderSource: 'chapters' });
  const rows = db.prepare(`
    SELECT
      so.*,
      c.is_published AS chapter_is_published,
      (c.draft_title IS NOT NULL OR c.draft_content IS NOT NULL) AS chapter_has_draft
    FROM story_outlines so
    LEFT JOIN chapters c ON c.id = so.drafted_chapter_id
    WHERE so.story_id = ?
    ORDER BY so.chapter_order ASC, so.created_at ASC
  `).all(storyId) as unknown as OutlineRow[];
  return rows.map(mapOutline);
}

/**
 * Reconciles `chapters` and `story_outlines` into a single canonical state.
 * - Cleans dangling or duplicate `drafted_chapter_id` pointers.
 * - Links unlinked chapters to matching unlinked outline items (same title or legacy "Chapter N" placeholder).
 * - Creates missing linked outline items for any chapter that still has none (using the real chapter title).
 * - Always keeps linked outline item titles aligned with their chapter titles.
 * - When `orderSource === 'chapters'`, mirrors chapter order into linked outline items (keeping planned beats in place).
 * - When `orderSource === 'outline'`, mirrors linked outline item order into chapters.
 */
export function syncOutlineWithChapters(
  storyId: string,
  options: { orderSource?: 'chapters' | 'outline' } = {}
): void {
  const orderSource = options.orderSource ?? 'chapters';
  runInTransaction(() => {
    const ts = nowIso();
    const chapters = db.prepare(`
      SELECT id, chapter_order, title, kind, created_at FROM chapters
      WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC
    `).all(storyId) as unknown as Array<{
      id: string;
      chapter_order: number;
      title: string;
      kind: ChapterKind;
      created_at: string;
    }>;

    // Ensure contiguous chapter numbering 1..N first
    const updateChapterOrder = db.prepare('UPDATE chapters SET chapter_order = ? WHERE id = ?');
    chapters.forEach((ch, idx) => {
      const expected = idx + 1;
      if (ch.chapter_order !== expected) {
        updateChapterOrder.run(expected, ch.id);
        ch.chapter_order = expected;
      }
    });

    const chapterById = new Map(chapters.map((c) => [c.id, c]));

    const outlines = db.prepare(`
      SELECT id, chapter_order, title, arc_stage, summary, drafted_chapter_id, created_at
      FROM story_outlines
      WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC
    `).all(storyId) as unknown as Array<{
      id: string;
      chapter_order: number;
      title: string;
      arc_stage: string;
      summary: string;
      drafted_chapter_id: string | null;
      created_at: string;
    }>;

    // 1. Remove dangling or duplicate drafted_chapter_id links
    const claimedChapterIds = new Set<string>();
    const clearLink = db.prepare('UPDATE story_outlines SET drafted_chapter_id = NULL, updated_at = ? WHERE id = ?');
    outlines.forEach((item) => {
      if (!item.drafted_chapter_id) return;
      if (!chapterById.has(item.drafted_chapter_id) || claimedChapterIds.has(item.drafted_chapter_id)) {
        clearLink.run(ts, item.id);
        item.drafted_chapter_id = null;
      } else {
        claimedChapterIds.add(item.drafted_chapter_id);
      }
    });

    // 2. Match unlinked chapters to existing unlinked outline rows by exact title first,
    //    then by legacy placeholder ("Chapter N" with empty summary) at same position.
    const unlinkedChapters = chapters.filter((c) => !claimedChapterIds.has(c.id));
    const linkRow = db.prepare(
      'UPDATE story_outlines SET drafted_chapter_id = ?, title = ?, updated_at = ? WHERE id = ?'
    );
    const usedOutlineIds = new Set(outlines.filter((o) => o.drafted_chapter_id).map((o) => o.id));

    for (const ch of unlinkedChapters) {
      const normalizedTitle = normalizeTitleForMatch(ch.title);
      let candidate = normalizedTitle
        ? outlines.find(
            (o) =>
              !o.drafted_chapter_id &&
              !usedOutlineIds.has(o.id) &&
              normalizeTitleForMatch(o.title) === normalizedTitle
          )
        : undefined;
      if (!candidate) {
        candidate = outlines.find(
          (o) =>
            !o.drafted_chapter_id &&
            !usedOutlineIds.has(o.id) &&
            o.chapter_order === ch.chapter_order &&
            !o.summary.trim() &&
            /^chapter\s+\d+$/i.test(o.title.trim())
        );
      }
      if (candidate) {
        linkRow.run(ch.id, ch.title, ts, candidate.id);
        candidate.drafted_chapter_id = ch.id;
        candidate.title = ch.title;
        claimedChapterIds.add(ch.id);
        usedOutlineIds.add(candidate.id);
      }
    }

    // 3. Insert missing outline rows for any chapters still unlinked
    const insertOutline = db.prepare(`
      INSERT INTO story_outlines (
        id, story_id, chapter_order, title, arc_stage, summary, drafted_chapter_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?)
    `);
    for (const ch of chapters) {
      if (claimedChapterIds.has(ch.id)) continue;
      const newId = `out_${crypto.randomUUID().slice(0, 12)}`;
      const arcStage =
        ch.kind === 'plot_twist'
          ? 'Plot Twist'
          : ch.kind === 'character_arc'
          ? 'Character Arc'
          : 'Drafted';
      insertOutline.run(newId, storyId, ch.chapter_order, ch.title, arcStage, ch.id, ts, ts);
      outlines.push({
        id: newId,
        chapter_order: ch.chapter_order,
        title: ch.title,
        arc_stage: arcStage,
        summary: '',
        drafted_chapter_id: ch.id,
        created_at: ts,
      });
      claimedChapterIds.add(ch.id);
    }

    // 4. Sync titles for all linked outline rows so outline titles always match chapter titles
    const updateOutlineTitle = db.prepare('UPDATE story_outlines SET title = ?, updated_at = ? WHERE id = ?');
    for (const item of outlines) {
      if (!item.drafted_chapter_id) continue;
      const ch = chapterById.get(item.drafted_chapter_id);
      if (ch && item.title !== ch.title) {
        updateOutlineTitle.run(ch.title, ts, item.id);
        item.title = ch.title;
      }
    }

    // 5. Reconcile ordering cleanly
    const updateOutlineOrder = db.prepare('UPDATE story_outlines SET chapter_order = ?, updated_at = ? WHERE id = ?');
    if (orderSource === 'outline') {
      // Preserve outline order, and align chapters to match linked outline order
      outlines.sort((a, b) => a.chapter_order - b.chapter_order || a.created_at.localeCompare(b.created_at));
      outlines.forEach((item, idx) => {
        const expected = idx + 1;
        if (item.chapter_order !== expected) {
          updateOutlineOrder.run(expected, ts, item.id);
          item.chapter_order = expected;
        }
      });
      const linkedInOutlineOrder = outlines
        .filter((o) => o.drafted_chapter_id && chapterById.has(o.drafted_chapter_id))
        .map((o) => o.drafted_chapter_id!);
      linkedInOutlineOrder.forEach((chId, idx) => {
        const ch = chapterById.get(chId)!;
        const expected = idx + 1;
        if (ch.chapter_order !== expected) {
          updateChapterOrder.run(expected, chId);
          ch.chapter_order = expected;
        }
      });
    } else {
      // Preserve chapter order for all linked items by slotting them into the
      // existing linked positions so unlinked planned beats stay put.
      const ordered = [...outlines].sort(
        (a, b) => a.chapter_order - b.chapter_order || a.created_at.localeCompare(b.created_at)
      );
      const linkedSortedByChapter = ordered
        .filter((o) => o.drafted_chapter_id && chapterById.has(o.drafted_chapter_id))
        .sort((a, b) => {
          const ao = chapterById.get(a.drafted_chapter_id!)!.chapter_order;
          const bo = chapterById.get(b.drafted_chapter_id!)!.chapter_order;
          return ao - bo;
        });

      let linkedIdx = 0;
      const finalOutlines = ordered.map((item) => {
        if (item.drafted_chapter_id && chapterById.has(item.drafted_chapter_id)) {
          return linkedSortedByChapter[linkedIdx++];
        }
        return item;
      });
      finalOutlines.forEach((item, idx) => {
        const expected = idx + 1;
        if (item.chapter_order !== expected) {
          updateOutlineOrder.run(expected, ts, item.id);
        }
      });
    }
  });
}

export function getOutlineItem(itemId: string): OutlineItem | null {
  const row = db
    .prepare(`
      SELECT
        so.*,
        c.is_published AS chapter_is_published,
        (c.draft_title IS NOT NULL OR c.draft_content IS NOT NULL) AS chapter_has_draft
      FROM story_outlines so
      LEFT JOIN chapters c ON c.id = so.drafted_chapter_id
      WHERE so.id = ?
    `)
    .get(itemId) as unknown as OutlineRow | undefined;
  return row ? mapOutline(row) : null;
}

export function replaceOutline(
  storyId: string,
  items: Array<{ chapterOrder: number; title: string; arcStage: string; summary: string }>
): OutlineItem[] {
  return runInTransaction(() => {
    const ts = nowIso();
    // Preserve links and titles for already-drafted chapters so regenerating an outline never orphans chapters
    const existingChapters = db
      .prepare('SELECT id, chapter_order, title, kind FROM chapters WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC')
      .all(storyId) as unknown as Array<{ id: string; chapter_order: number; title: string; kind: ChapterKind }>;

    db.prepare('DELETE FROM story_outlines WHERE story_id = ?').run(storyId);
    const insert = db.prepare(`
      INSERT INTO story_outlines (
        id, story_id, chapter_order, title, arc_stage, summary, drafted_chapter_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const totalSlots = Math.max(items.length, existingChapters.length);
    for (let idx = 0; idx < totalSlots; idx++) {
      const existingChapter = existingChapters[idx];
      const planned = items[idx];
      const order = idx + 1;
      const defaultStage = existingChapter
        ? existingChapter.kind === 'plot_twist'
          ? 'Plot Twist'
          : existingChapter.kind === 'character_arc'
          ? 'Character Arc'
          : 'Drafted'
        : 'Developing';

      insert.run(
        `out_${crypto.randomUUID().slice(0, 12)}`,
        storyId,
        order,
        existingChapter ? existingChapter.title : (planned?.title.trim() || `Chapter ${order}`),
        planned?.arcStage.trim() || defaultStage,
        planned?.summary.trim() ?? '',
        existingChapter ? existingChapter.id : null,
        ts,
        ts
      );
    }

    syncOutlineWithChapters(storyId, { orderSource: 'chapters' });
    touchStory(storyId);
    return listOutline(storyId);
  });
}

export function reorderOutline(storyId: string, orderedIds: string[]): OutlineItem[] {
  return runInTransaction(() => {
    const rows = db
      .prepare('SELECT id FROM story_outlines WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC')
      .all(storyId) as unknown as Array<{ id: string }>;
    const existingIds = rows.map((row) => row.id);
    const finalOrder = [
      ...orderedIds.filter((id) => existingIds.includes(id)),
      ...existingIds.filter((id) => !orderedIds.includes(id)),
    ];
    const ts = nowIso();
    const update = db.prepare('UPDATE story_outlines SET chapter_order = ?, updated_at = ? WHERE id = ?');
    finalOrder.forEach((id, index) => update.run(index + 1, ts, id));

    // Mirror linked outline order directly into chapters
    syncOutlineWithChapters(storyId, { orderSource: 'outline' });
    touchStory(storyId);
    return listOutline(storyId);
  });
}

export function addOutlineItem(
  storyId: string,
  input: { title: string; arcStage?: string; summary?: string }
): OutlineItem | null {
  return runInTransaction(() => {
    const exists = db.prepare('SELECT id FROM stories WHERE id = ?').get(storyId);
    if (!exists) return null;
    const maxRow = db
      .prepare('SELECT COALESCE(MAX(chapter_order), 0) AS max_order FROM story_outlines WHERE story_id = ?')
      .get(storyId) as unknown as { max_order: number };
    const order = Number(maxRow.max_order) + 1;
    const id = `out_${crypto.randomUUID().slice(0, 12)}`;
    const ts = nowIso();
    db.prepare(`
      INSERT INTO story_outlines (
        id, story_id, chapter_order, title, arc_stage, summary, drafted_chapter_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
    `).run(
      id,
      storyId,
      order,
      input.title.trim() || `Chapter ${order}`,
      (input.arcStage ?? 'Developing').trim() || 'Developing',
      (input.summary ?? '').trim(),
      ts,
      ts
    );
    touchStory(storyId);
    return getOutlineItem(id);
  });
}

export function updateOutlineItem(
  itemId: string,
  patch: { title?: string; arcStage?: string; summary?: string }
): OutlineItem | null {
  return runInTransaction(() => {
    const current = db.prepare('SELECT * FROM story_outlines WHERE id = ?').get(itemId) as unknown as
      | OutlineRow
      | undefined;
    if (!current) return null;
    const ts = nowIso();
    const nextTitle = (patch.title ?? current.title).trim() || current.title;
    const nextStage = (patch.arcStage ?? current.arc_stage).trim() || current.arc_stage;
    const nextSummary = (patch.summary ?? current.summary).trim();

    db.prepare(`
      UPDATE story_outlines SET
        title = ?,
        arc_stage = ?,
        summary = ?,
        updated_at = ?
      WHERE id = ?
    `).run(nextTitle, nextStage, nextSummary, ts, itemId);

    // Push outline title rename and standard stage kind directly to the linked chapter
    if (current.drafted_chapter_id) {
      const stageNorm = nextStage.trim().toLowerCase();
      const mappedKind: ChapterKind | null =
        stageNorm === 'plot twist'
          ? 'plot_twist'
          : stageNorm === 'character arc'
          ? 'character_arc'
          : stageNorm === 'drafted' || stageNorm === 'chapter'
          ? 'chapter'
          : null;
      const titleChanged = nextTitle !== current.title;
      const stageChanged = nextStage !== current.arc_stage && mappedKind !== null;

      if (titleChanged && stageChanged && mappedKind) {
        db.prepare(`
          UPDATE chapters SET title = ?, kind = ?, updated_at = ?
          WHERE id = ? AND story_id = ?
        `).run(nextTitle, mappedKind, ts, current.drafted_chapter_id, current.story_id);
      } else if (titleChanged) {
        db.prepare(`
          UPDATE chapters SET title = ?, updated_at = ?
          WHERE id = ? AND story_id = ?
        `).run(nextTitle, ts, current.drafted_chapter_id, current.story_id);
      } else if (stageChanged && mappedKind) {
        db.prepare(`
          UPDATE chapters SET kind = ?, updated_at = ?
          WHERE id = ? AND story_id = ?
        `).run(mappedKind, ts, current.drafted_chapter_id, current.story_id);
      }
    }

    touchStory(current.story_id);
    return getOutlineItem(itemId);
  });
}

export function findExistingChapterForOutlineItem(
  itemId: string
): { id: string; title: string; chapterOrder: number; wordCount: number; isPublished: boolean } | null {
  const item = db
    .prepare('SELECT * FROM story_outlines WHERE id = ?')
    .get(itemId) as unknown as OutlineRow | undefined;
  if (!item) return null;

  const hasContent = (row: ChapterRow) => {
    const effective = row.draft_content ?? row.content;
    return row.word_count > 0 || effective.trim().length > 0;
  };

  const toSummary = (row: ChapterRow) => {
    const effectiveContent = row.draft_content ?? row.content;
    return {
      id: row.id,
      title: row.draft_title ?? row.title,
      chapterOrder: row.chapter_order,
      wordCount: Math.max(row.word_count, countWords(effectiveContent)),
      isPublished: row.is_published === undefined ? true : Number(row.is_published) !== 0,
    };
  };

  if (item.drafted_chapter_id) {
    const linked = db
      .prepare('SELECT * FROM chapters WHERE id = ? AND story_id = ?')
      .get(item.drafted_chapter_id, item.story_id) as unknown as ChapterRow | undefined;
    if (linked && hasContent(linked)) {
      return toSummary(linked);
    }
  }

  const normalized = normalizeTitleForMatch(item.title);
  if (!normalized) return null;
  const candidates = db
    .prepare('SELECT * FROM chapters WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC')
    .all(item.story_id) as unknown as ChapterRow[];
  const match = candidates.find(
    (ch) =>
      hasContent(ch) &&
      (normalizeTitleForMatch(ch.title) === normalized ||
        (ch.draft_title ? normalizeTitleForMatch(ch.draft_title) === normalized : false))
  );
  return match ? toSummary(match) : null;
}

/**
 * Atomically inserts a newly generated chapter OR updates/appends an existing chapter
 * AND links it to its outline item in a single transaction so neither table can ever
 * fall out of sync.
 */
export function commitOutlineDraft(
  itemId: string,
  title: string,
  content: string,
  kind: ChapterKind = 'chapter',
  options: {
    mode?: 'create' | 'replace' | 'append';
    targetChapterId?: string;
    isPublished?: boolean;
    allowDuplicate?: boolean;
  } = {}
): { chapter: Chapter; outline: OutlineItem[] } {
  const mode = options.mode ?? 'create';
  return runInTransaction(() => {
    const item = db
      .prepare('SELECT * FROM story_outlines WHERE id = ?')
      .get(itemId) as unknown as OutlineRow | undefined;
    if (!item) {
      throw new Error('OUTLINE_ITEM_MISSING');
    }

    const ts = nowIso();
    const resolvedTitle = title.trim() || item.title.trim() || `Chapter ${item.chapter_order}`;

    if (mode === 'replace' || mode === 'append') {
      const targetId = options.targetChapterId ?? item.drafted_chapter_id;
      const target = targetId
        ? (db
            .prepare('SELECT * FROM chapters WHERE id = ? AND story_id = ?')
            .get(targetId, item.story_id) as unknown as ChapterRow | undefined)
        : undefined;
      if (!target) {
        throw new Error('TARGET_CHAPTER_MISSING');
      }

      const effectiveTitle = target.draft_title ?? target.title;
      const effectiveContent = target.draft_content ?? target.content;
      const targetPublished = target.is_published === undefined ? true : Number(target.is_published) !== 0;

      recordRevision(
        target.id,
        effectiveTitle,
        effectiveContent,
        mode === 'replace'
          ? `Before replacing from outline "${resolvedTitle}"`
          : `Before appending from outline "${resolvedTitle}"`
      );

      const nextContent =
        mode === 'replace'
          ? content
          : effectiveContent.trim()
          ? `${effectiveContent.trimEnd()}\n\n---\n\n### ${resolvedTitle}\n\n${content.trimStart()}`
          : content;
      const nextWords = countWords(nextContent);

      // For already-published chapters, place outline replace/append edits into the draft buffer
      // so readers keep seeing the published version until the author clicks Publish.
      if (targetPublished && options.isPublished !== true) {
        const matchesLive = effectiveTitle === target.title && nextContent === target.content;
        db.prepare(`
          UPDATE chapters
          SET draft_title = ?, draft_content = ?, draft_updated_at = ?, updated_at = ?
          WHERE id = ? AND story_id = ?
        `).run(
          matchesLive ? null : effectiveTitle,
          matchesLive ? null : nextContent,
          matchesLive ? null : ts,
          ts,
          target.id,
          item.story_id
        );
      } else {
        const nextPublished = options.isPublished ?? targetPublished;
        db.prepare(`
          UPDATE chapters
          SET content = ?, word_count = ?, is_published = ?, draft_title = NULL, draft_content = NULL, draft_updated_at = NULL, updated_at = ?
          WHERE id = ? AND story_id = ?
        `).run(nextContent, nextWords, nextPublished ? 1 : 0, ts, target.id, item.story_id);
      }

      // Link outline row to this chapter if it was not already linked elsewhere
      const claimedElsewhere = db
        .prepare('SELECT id FROM story_outlines WHERE story_id = ? AND drafted_chapter_id = ? AND id != ?')
        .get(item.story_id, target.id, item.id);
      if (!claimedElsewhere) {
        db.prepare(`
          UPDATE story_outlines
          SET drafted_chapter_id = ?, updated_at = ?
          WHERE id = ?
        `).run(target.id, ts, item.id);
      }

      syncOutlineWithChapters(item.story_id, { orderSource: 'chapters' });
      touchStory(item.story_id);
      const updated = getChapterById(target.id);
      if (!updated) throw new Error('CHAPTER_COMMIT_FAILED');
      return {
        chapter: updated,
        outline: listOutline(item.story_id),
      };
    }

    if (item.drafted_chapter_id && !options.allowDuplicate) {
      const existing = db
        .prepare('SELECT id FROM chapters WHERE id = ? AND story_id = ?')
        .get(item.drafted_chapter_id, item.story_id);
      if (existing) {
        throw new Error('OUTLINE_ITEM_ALREADY_DRAFTED');
      }
    }

    const chapterId = `ch_${crypto.randomUUID().slice(0, 12)}`;
    const words = countWords(content);
    const isPublished = options.isPublished ?? false;

    // Place the chapter at the outline slot's relative order among drafted chapters
    const maxOrderRow = db
      .prepare('SELECT COALESCE(MAX(chapter_order), 0) AS max_order FROM chapters WHERE story_id = ?')
      .get(item.story_id) as unknown as { max_order: number };
    const appendOrder = Number(maxOrderRow.max_order) + 1;

    db.prepare(`
      INSERT INTO chapters (id, story_id, chapter_order, title, content, kind, word_count, is_published, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(chapterId, item.story_id, appendOrder, resolvedTitle, content, kind, words, isPublished ? 1 : 0, ts, ts);

    if (!item.drafted_chapter_id) {
      db.prepare(`
        UPDATE story_outlines
        SET drafted_chapter_id = ?, title = ?, updated_at = ?
        WHERE id = ?
      `).run(chapterId, resolvedTitle, ts, item.id);
    }

    // Reorder chapters so the newly drafted chapter lands at its outline position
    syncOutlineWithChapters(item.story_id, { orderSource: 'outline' });
    touchStory(item.story_id);

    const chapter = getChapterById(chapterId);
    if (!chapter) {
      throw new Error('CHAPTER_COMMIT_FAILED');
    }
    return {
      chapter,
      outline: listOutline(item.story_id),
    };
  });
}

export function deleteOutlineItem(
  itemId: string
): { deleted: boolean; deletedChapterId: string | null; storyId: string | null } {
  return runInTransaction(() => {
    const current = db
      .prepare('SELECT story_id, drafted_chapter_id FROM story_outlines WHERE id = ?')
      .get(itemId) as unknown as { story_id: string; drafted_chapter_id: string | null } | undefined;
    if (!current) {
      return { deleted: false, deletedChapterId: null, storyId: null };
    }

    const res = db.prepare('DELETE FROM story_outlines WHERE id = ?').run(itemId);
    if (Number(res.changes) === 0) {
      return { deleted: false, deletedChapterId: null, storyId: current.story_id };
    }

    let deletedChapterId: string | null = null;
    if (current.drafted_chapter_id) {
      const chRes = db
        .prepare('DELETE FROM chapters WHERE id = ? AND story_id = ?')
        .run(current.drafted_chapter_id, current.story_id);
      if (Number(chRes.changes) > 0) {
        deletedChapterId = current.drafted_chapter_id;
      }
    }

    syncOutlineWithChapters(current.story_id, { orderSource: 'outline' });
    touchStory(current.story_id);
    return { deleted: true, deletedChapterId, storyId: current.story_id };
  });
}

export function appendToChapterWithRevision(
  chapterId: string,
  addition: string,
  note = 'Before Continue Story append'
): { chapter: Chapter; previousRevisionId: string | null } | null {
  const current = db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as unknown as
    | ChapterRow
    | undefined;
  if (!current) return null;

  const effectiveTitle = current.draft_title ?? current.title;
  const effectiveContent = current.draft_content ?? current.content;
  const currentPublished = current.is_published === undefined ? true : Number(current.is_published) !== 0;

  const revId = `rev_${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(`
    INSERT INTO chapter_revisions (id, chapter_id, title, content, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(revId, chapterId, effectiveTitle, effectiveContent, note, nowIso());

  const sep = effectiveContent.trim() ? '\n\n' : '';
  const merged = `${effectiveContent.trimEnd()}${sep}${addition.trimStart()}`;
  const updated = updateChapter(chapterId, {
    content: merged,
    saveAsDraft: currentPublished ? true : undefined,
  });
  if (!updated) return null;

  return { chapter: updated, previousRevisionId: revId };
}

export interface ProviderSettingsRow {
  provider: string;
  api_key: string;
  selected_models_json: string;
  last_synced_at: string | null;
  updated_at: string;
}

export function getOpenRouterSettingsRow(): ProviderSettingsRow | null {
  const row = db
    .prepare('SELECT * FROM provider_settings WHERE provider = ?')
    .get('openrouter') as unknown as ProviderSettingsRow | undefined;
  return row ?? null;
}

export function parseSelectedModelsJson(raw: string): OpenRouterModelOption[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m): m is OpenRouterModelOption => {
        return (
          Boolean(m) &&
          typeof m === 'object' &&
          typeof (m as OpenRouterModelOption).id === 'string' &&
          typeof (m as OpenRouterModelOption).rawId === 'string' &&
          typeof (m as OpenRouterModelOption).label === 'string'
        );
      });
  } catch {
    return [];
  }
}

export function saveOpenRouterConnection(
  apiKey: string,
  selectedModels: OpenRouterModelOption[]
): void {
  const ts = nowIso();
  const safeModels = JSON.stringify(selectedModels);
  db.prepare(`
    INSERT INTO provider_settings (provider, api_key, selected_models_json, last_synced_at, updated_at)
    VALUES ('openrouter', ?, ?, ?, ?)
    ON CONFLICT(provider) DO UPDATE SET
      api_key = excluded.api_key,
      selected_models_json = excluded.selected_models_json,
      last_synced_at = excluded.last_synced_at,
      updated_at = excluded.updated_at
  `).run(apiKey, safeModels, ts, ts);
}

export function updateOpenRouterSelectedModels(
  selectedModels: OpenRouterModelOption[]
): void {
  const ts = nowIso();
  const safeModels = JSON.stringify(selectedModels);
  const existing = getOpenRouterSettingsRow();
  if (existing) {
    db.prepare(`
      UPDATE provider_settings
      SET selected_models_json = ?, last_synced_at = ?, updated_at = ?
      WHERE provider = 'openrouter'
    `).run(safeModels, ts, ts);
  } else {
    db.prepare(`
      INSERT INTO provider_settings (provider, api_key, selected_models_json, last_synced_at, updated_at)
      VALUES ('openrouter', '', ?, ?, ?)
    `).run(safeModels, ts, ts);
  }
}

export function disconnectOpenRouter(): void {
  db.prepare('DELETE FROM provider_settings WHERE provider = ?').run('openrouter');
  db.prepare(`
    UPDATE stories
    SET ai_model = 'gemini-helium'
    WHERE ai_model LIKE 'openrouter:%'
  `).run();
}

export interface GeminiSettingsRow {
  provider: string;
  api_key: string;
  updated_at: string;
}

export function getGeminiSettingsRow(): GeminiSettingsRow | null {
  const row = db
    .prepare('SELECT provider, api_key, updated_at FROM provider_settings WHERE provider = ?')
    .get('gemini') as unknown as GeminiSettingsRow | undefined;
  return row ?? null;
}

export function getEffectiveGeminiApiKey(): string {
  const dbKey = getGeminiSettingsRow()?.api_key?.trim();
  if (dbKey) return dbKey;
  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (envKey && envKey !== 'MY_GEMINI_API_KEY') return envKey;
  return '';
}

export function saveGeminiApiKey(apiKey: string): void {
  const ts = nowIso();
  db.prepare(`
    INSERT INTO provider_settings (provider, api_key, selected_models_json, last_synced_at, updated_at)
    VALUES ('gemini', ?, '[]', NULL, ?)
    ON CONFLICT(provider) DO UPDATE SET
      api_key = excluded.api_key,
      updated_at = excluded.updated_at
  `).run(apiKey, ts);
}

export function disconnectGemini(): void {
  db.prepare('DELETE FROM provider_settings WHERE provider = ?').run('gemini');
}

export function saveGenerationRating(input: {
  chapterId: string;
  userId: string;
  modelId: string;
  rating: 'good' | 'bad';
}): void {
  db.prepare(`
    INSERT INTO generation_ratings (id, chapter_id, user_id, model_id, rating, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(chapter_id, user_id) DO UPDATE SET
      model_id = excluded.model_id,
      rating = excluded.rating,
      created_at = excluded.created_at
  `).run(
    `rating_${crypto.randomUUID().slice(0, 12)}`,
    input.chapterId,
    input.userId,
    input.modelId.slice(0, 120),
    input.rating,
    nowIso()
  );
}

export function getGenerationRatingScore(modelId: string): number {
  const row = db.prepare(`
    SELECT
      SUM(CASE WHEN rating = 'good' THEN 1 ELSE 0 END) AS good_count,
      COUNT(*) AS total_count
    FROM generation_ratings
    WHERE model_id = ?
  `).get(modelId) as unknown as { good_count: number | null; total_count: number | null } | undefined;
  const total = Number(row?.total_count ?? 0);
  if (total === 0) return 0.5;
  const good = Number(row?.good_count ?? 0);
  return (good + 1) / (total + 2);
}

// ---------- Auth, Sessions (6h TTL), Email OTP & Reading Progress ----------

const SESSION_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const OTP_TTL_MS = 15 * 60 * 1000; // 15 minutes

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function upsertSeededStaffUser(
  username: string,
  password: string,
  role: 'admin' | 'writer',
  displayName: string,
  email: string | null = null,
  bio = ''
): string {
  const normalized = username.trim().toLowerCase();
  const existing = db
    .prepare('SELECT id, display_name, bio FROM users WHERE username = ? LIMIT 1')
    .get(normalized) as unknown as { id: string; display_name?: string; bio?: string } | undefined;

  if (existing) {
    if (!existing.display_name) {
      db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName, existing.id);
    }
    if (!existing.bio && bio) {
      db.prepare('UPDATE users SET bio = ? WHERE id = ?').run(bio, existing.id);
    }
    return existing.id;
  }

  const ts = nowIso();
  const id = role === 'admin' ? `usr_admin_${crypto.randomUUID().slice(0, 8)}` : `usr_writer_${normalized}`;
  db.prepare(`
    INSERT INTO users (id, role, email, username, display_name, bio, password_hash, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, role, email, normalized, displayName, bio, hashPassword(password), ts, ts);
  return id;
}

function ensureStaffUsersSeeded(): void {
  const adminUsername = (process.env.ADMIN_USERNAME?.trim() || 'admin').toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD?.trim() || 'admin';
  upsertSeededStaffUser(
    adminUsername,
    adminPassword,
    'admin',
    'Admin',
    null,
    'Managing editor overseeing KathaaKaar stories, access tiers, and platform settings.'
  );

  // Seeded author/writer accounts for multi-author ownership testing
  const aaravId = upsertSeededStaffUser(
    'aarav',
    'aarav',
    'writer',
    'Aarav Kulkarni',
    'aarav@kathaakaar.local',
    'Writes quiet coastal mysteries set along monsoon-era rail lines and forgotten civic archives.'
  );
  const nandiniId = upsertSeededStaffUser(
    'nandini',
    'nandini',
    'writer',
    'Nandini Rao',
    'nandini@kathaakaar.local',
    'Explores archival astronomy, speculative cartography, and the human stories hidden in old star plates.'
  );

  // Assign starter stories to their respective authors if unowned
  db.prepare(`
    UPDATE stories SET owner_id = ?, is_published = 1
    WHERE id = 'story_monsoon_viaduct' AND (owner_id IS NULL OR owner_id = '')
  `).run(aaravId);
  db.prepare(`
    UPDATE stories SET owner_id = ?, is_published = 1
    WHERE id = 'story_glass_observatory' AND (owner_id IS NULL OR owner_id = '')
  `).run(nandiniId);
}

ensureStaffUsersSeeded();

interface UserRow {
  id: string;
  role: string;
  email: string | null;
  username: string | null;
  display_name?: string | null;
  bio?: string | null;
  password_hash: string | null;
  is_blocked?: number;
  blocked_reason?: string | null;
  blocked_at?: string | null;
  subscription_tier?: string | null;
  subscription_status?: string | null;
  subscription_started_at?: string | null;
  subscription_expires_at?: string | null;
  stripe_customer_id?: string | null;
  created_at?: string;
  updated_at?: string;
}

function normalizeUserRole(raw: string): UserRole {
  if (raw === 'admin') return 'admin';
  if (raw === 'writer') return 'writer';
  return 'reader';
}

function normalizeSubscriptionTier(raw?: string | null): SubscriptionPlan | null {
  if (raw === 'monthly' || raw === 'yearly') return raw;
  return null;
}

function normalizeSubscriptionStatus(
  raw?: string | null,
  expiresAt?: string | null
): SubscriptionStatus {
  const status =
    raw === 'active' || raw === 'cancelled' || raw === 'expired' ? raw : 'none';
  if ((status === 'active' || status === 'cancelled') && expiresAt && expiresAt <= nowIso()) {
    return 'expired';
  }
  return status;
}

export function userHasActivePremium(
  role: UserRole,
  rawStatus?: string | null,
  expiresAt?: string | null
): boolean {
  if (role === 'admin') return true;
  if (!expiresAt || expiresAt <= nowIso()) return false;
  return rawStatus === 'active' || rawStatus === 'cancelled';
}

function mapAuthUser(row: UserRow, expiresAt: string): AuthUser {
  const role = normalizeUserRole(row.role);
  const subscriptionTier = normalizeSubscriptionTier(row.subscription_tier);
  const subscriptionStatus = normalizeSubscriptionStatus(
    row.subscription_status,
    row.subscription_expires_at
  );
  const hasActivePremium = userHasActivePremium(
    role,
    row.subscription_status,
    row.subscription_expires_at
  );
  return {
    id: row.id,
    role,
    email: row.email,
    username: row.username,
    displayName:
      row.display_name ||
      (role === 'admin' ? 'Admin' : row.username || row.email?.split('@')[0] || 'Reader'),
    bio: row.bio ?? '',
    isBlocked: Boolean(row.is_blocked),
    blockedReason: row.blocked_reason ?? '',
    subscriptionTier,
    subscriptionStatus,
    subscriptionStartedAt: row.subscription_started_at ?? null,
    subscriptionExpiresAt: row.subscription_expires_at ?? null,
    hasActivePremium,
    expiresAt,
  };
}

export function getUserByEmail(email: string): UserRow | undefined {
  return db
    .prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
    .get(email.trim().toLowerCase()) as unknown as UserRow | undefined;
}

export function getUserById(userId: string): UserRow | undefined {
  return db
    .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
    .get(userId) as unknown as UserRow | undefined;
}

export function authenticateStaff(
  username: string,
  password: string
): AuthUser | null {
  const cleaned = username.trim().toLowerCase();
  const row = db
    .prepare("SELECT * FROM users WHERE username = ? AND role IN ('admin', 'writer') LIMIT 1")
    .get(cleaned) as unknown as UserRow | undefined;
  if (!row || !row.password_hash) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return mapAuthUser(row, new Date(Date.now() + SESSION_TTL_MS).toISOString());
}

export function createEmailLoginCode(email: string): { code: string; expiresAt: string } {
  const normalized = email.trim().toLowerCase();
  const code = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  const ts = nowIso();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

  // Invalidate prior unconsumed codes for this email
  db.prepare('UPDATE email_login_codes SET consumed = 1 WHERE email = ? AND consumed = 0').run(
    normalized
  );

  db.prepare(`
    INSERT INTO email_login_codes (id, email, code, expires_at, consumed, created_at)
    VALUES (?, ?, ?, ?, 0, ?)
  `).run(`otp_${crypto.randomUUID().slice(0, 12)}`, normalized, code, expiresAt, ts);

  return { code, expiresAt };
}

export function verifyEmailLoginCode(email: string, enteredCode: string): AuthUser | null {
  const normalized = email.trim().toLowerCase();
  const code = enteredCode.trim();
  const now = nowIso();

  // MVP bypass code '1111' explicitly requested by the owner
  const isMvpBypass = code === '1111';

  const latest = db
    .prepare(`
      SELECT * FROM email_login_codes
      WHERE email = ? AND consumed = 0 AND expires_at > ?
      ORDER BY created_at DESC
      LIMIT 1
    `)
    .get(normalized, now) as unknown as
    | { id: string; code: string; expires_at: string }
    | undefined;

  if (!isMvpBypass) {
    if (!latest) return null;
    const a = Buffer.from(latest.code);
    const b = Buffer.from(code);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  }

  if (latest) {
    db.prepare('UPDATE email_login_codes SET consumed = 1 WHERE id = ?').run(latest.id);
  }

  let userRow = db
    .prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
    .get(normalized) as unknown as UserRow | undefined;

  if (!userRow) {
    const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
    db.prepare(`
      INSERT INTO users (id, role, email, username, display_name, password_hash, created_at, updated_at)
      VALUES (?, 'reader', ?, NULL, '', NULL, ?, ?)
    `).run(id, normalized, now, now);
    userRow = {
      id,
      role: 'reader',
      email: normalized,
      username: null,
      display_name: '',
      password_hash: null,
    };
  }

  return mapAuthUser(userRow, new Date(Date.now() + SESSION_TTL_MS).toISOString());
}

export function createSession(userId: string): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const ts = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  // Opportunistic cleanup of expired sessions
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(ts);

  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, userId, expiresAt, ts);

  return { token, expiresAt };
}

export function getSessionUser(rawToken: string | undefined | null): AuthUser | null {
  if (!rawToken || rawToken.length < 20) return null;
  const tokenHash = hashToken(rawToken);
  const now = nowIso();

  const row = db
    .prepare(`
      SELECT
        u.id, u.role, u.email, u.username, u.display_name, u.bio,
        u.is_blocked, u.blocked_reason, u.blocked_at,
        u.subscription_tier, u.subscription_status, u.subscription_started_at, u.subscription_expires_at,
        u.stripe_customer_id,
        s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?
      LIMIT 1
    `)
    .get(tokenHash, now) as unknown as (UserRow & { expires_at: string }) | undefined;

  if (!row || row.is_blocked) return null;
  return mapAuthUser({ ...row, password_hash: null }, row.expires_at);
}

export function deleteSession(rawToken: string | undefined | null): void {
  if (!rawToken) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(rawToken));
}

// ---------- Authenticated Per-User SQLite Reading State ----------

export interface UserStoryReadRecord {
  readChapterIds: string[];
  manuallyRead: boolean;
  updatedAt: number;
}

export type UserReadStateMap = Record<string, UserStoryReadRecord>;

export interface UserRecentReadEntry {
  storyId: string;
  chapterId: string;
  chapterOrder: number;
  chapterTitle: string;
  scrollPct: number;
  updatedAt: number;
}

export function getUserReadingProgress(userId: string, storyId: string): ReadingProgress | null {
  const row = db
    .prepare(`
      SELECT story_id, last_chapter_id, scroll_pct, updated_at
      FROM user_story_reads
      WHERE user_id = ? AND story_id = ?
      LIMIT 1
    `)
    .get(userId, storyId) as unknown as
    | { story_id: string; last_chapter_id: string | null; scroll_pct: number; updated_at: string }
    | undefined;
  if (!row || !row.last_chapter_id) return null;
  return {
    storyId: row.story_id,
    chapterId: row.last_chapter_id,
    scrollPct: Number(row.scroll_pct) || 0,
    updatedAt: row.updated_at,
  };
}

export function getUserReadingState(userId: string): {
  readState: UserReadStateMap;
  recentReads: UserRecentReadEntry[];
} {
  const storyRows = db
    .prepare(`
      SELECT
        usr.story_id,
        usr.last_chapter_id,
        usr.scroll_pct,
        usr.manually_read,
        usr.updated_at,
        c.chapter_order,
        c.title AS chapter_title
      FROM user_story_reads usr
      LEFT JOIN chapters c ON c.id = usr.last_chapter_id AND c.story_id = usr.story_id
      WHERE usr.user_id = ?
      ORDER BY usr.updated_at DESC
    `)
    .all(userId) as unknown as Array<{
      story_id: string;
      last_chapter_id: string | null;
      scroll_pct: number;
      manually_read: number;
      updated_at: string;
      chapter_order: number | null;
      chapter_title: string | null;
    }>;

  const chapterRows = db
    .prepare(`
      SELECT ucr.story_id, ucr.chapter_id, ucr.read_at
      FROM user_chapter_reads ucr
      INNER JOIN chapters c ON c.id = ucr.chapter_id AND c.story_id = ucr.story_id
      WHERE ucr.user_id = ?
    `)
    .all(userId) as unknown as Array<{
      story_id: string;
      chapter_id: string;
      read_at: string;
    }>;

  const readState: UserReadStateMap = {};
  const recentReads: UserRecentReadEntry[] = [];

  for (const row of storyRows) {
    const updatedMs = Date.parse(row.updated_at) || Date.now();
    readState[row.story_id] = {
      readChapterIds: [],
      manuallyRead: Number(row.manually_read) === 1,
      updatedAt: updatedMs,
    };
    if (row.last_chapter_id && row.chapter_order !== null && row.chapter_title !== null) {
      recentReads.push({
        storyId: row.story_id,
        chapterId: row.last_chapter_id,
        chapterOrder: Number(row.chapter_order),
        chapterTitle: row.chapter_title,
        scrollPct: Math.max(0, Math.min(100, Math.round(Number(row.scroll_pct) || 0))),
        updatedAt: updatedMs,
      });
    }
  }

  for (const ch of chapterRows) {
    const readMs = Date.parse(ch.read_at) || Date.now();
    if (!readState[ch.story_id]) {
      readState[ch.story_id] = {
        readChapterIds: [ch.chapter_id],
        manuallyRead: false,
        updatedAt: readMs,
      };
    } else {
      readState[ch.story_id].readChapterIds.push(ch.chapter_id);
      if (readMs > readState[ch.story_id].updatedAt) {
        readState[ch.story_id].updatedAt = readMs;
      }
    }
  }

  recentReads.sort((a, b) => b.updatedAt - a.updatedAt);
  return { readState, recentReads };
}

export function upsertUserReadingPosition(
  userId: string,
  storyId: string,
  chapterId: string | null,
  scrollPct: number
): ReadingProgress {
  const clamped = Math.max(0, Math.min(100, Number(scrollPct) || 0));
  const ts = nowIso();
  db.prepare(`
    INSERT INTO user_story_reads (user_id, story_id, last_chapter_id, scroll_pct, manually_read, updated_at)
    VALUES (?, ?, ?, ?, 0, ?)
    ON CONFLICT(user_id, story_id) DO UPDATE SET
      last_chapter_id = excluded.last_chapter_id,
      scroll_pct = excluded.scroll_pct,
      updated_at = excluded.updated_at
  `).run(userId, storyId, chapterId, clamped, ts);

  if (chapterId) {
    recordChapterReadEvent(storyId, chapterId, `user:${userId}`, clamped, clamped >= 95);
  }

  return {
    storyId,
    chapterId,
    scrollPct: clamped,
    updatedAt: ts,
  };
}

export function setUserStoryRead(
  userId: string,
  storyId: string,
  isRead: boolean
): { readState: UserReadStateMap; recentReads: UserRecentReadEntry[] } {
  return runInTransaction(() => {
    const ts = nowIso();
    if (isRead) {
      const chapters = db
        .prepare('SELECT id FROM chapters WHERE story_id = ?')
        .all(storyId) as unknown as Array<{ id: string }>;
      const insertCh = db.prepare(`
        INSERT OR IGNORE INTO user_chapter_reads (user_id, story_id, chapter_id, read_at)
        VALUES (?, ?, ?, ?)
      `);
      for (const ch of chapters) {
        insertCh.run(userId, storyId, ch.id, ts);
      }
      db.prepare(`
        INSERT INTO user_story_reads (user_id, story_id, last_chapter_id, scroll_pct, manually_read, updated_at)
        VALUES (?, ?, NULL, 100, 1, ?)
        ON CONFLICT(user_id, story_id) DO UPDATE SET
          scroll_pct = 100,
          manually_read = 1,
          updated_at = excluded.updated_at
      `).run(userId, storyId, ts);
    } else {
      db.prepare('DELETE FROM user_chapter_reads WHERE user_id = ? AND story_id = ?').run(userId, storyId);
      db.prepare('DELETE FROM user_story_reads WHERE user_id = ? AND story_id = ?').run(userId, storyId);
    }
    return getUserReadingState(userId);
  });
}

export function setUserChapterRead(
  userId: string,
  storyId: string,
  chapterId: string,
  isRead: boolean
): { readState: UserReadStateMap; recentReads: UserRecentReadEntry[] } {
  return runInTransaction(() => {
    const ts = nowIso();
    const prev = db
      .prepare('SELECT last_chapter_id, scroll_pct, manually_read FROM user_story_reads WHERE user_id = ? AND story_id = ?')
      .get(userId, storyId) as unknown as
      | { last_chapter_id: string | null; scroll_pct: number; manually_read: number }
      | undefined;

    if (isRead) {
      const insertRes = db.prepare(`
        INSERT OR IGNORE INTO user_chapter_reads (user_id, story_id, chapter_id, read_at)
        VALUES (?, ?, ?, ?)
      `).run(userId, storyId, chapterId, ts);

      if (Number(insertRes.changes) > 0) {
        const chapterRow = orm
          .select({ content: schema.chapters.content })
          .from(schema.chapters)
          .where(eq(schema.chapters.id, chapterId))
          .limit(1)
          .get();
        const words = chapterRow ? countWords(chapterRow.content) : 0;
        recordReadingActivity(userId, words, 1);
      }
      recordChapterReadEvent(storyId, chapterId, `user:${userId}`, 100, true);

      const totals = db
        .prepare(`
          SELECT
            (SELECT COUNT(*) FROM chapters WHERE story_id = ?) AS total_chapters,
            (SELECT COUNT(*) FROM user_chapter_reads ucr
             INNER JOIN chapters c ON c.id = ucr.chapter_id AND c.story_id = ucr.story_id
             WHERE ucr.user_id = ? AND ucr.story_id = ?) AS read_chapters
        `)
        .get(storyId, userId, storyId) as unknown as {
          total_chapters: number;
          read_chapters: number;
        };

      const allRead = totals.total_chapters > 0 && totals.read_chapters >= totals.total_chapters;
      const manuallyRead = (prev && Number(prev.manually_read) === 1) || allRead ? 1 : 0;

      db.prepare(`
        INSERT INTO user_story_reads (user_id, story_id, last_chapter_id, scroll_pct, manually_read, updated_at)
        VALUES (?, ?, ?, 100, ?, ?)
        ON CONFLICT(user_id, story_id) DO UPDATE SET
          last_chapter_id = excluded.last_chapter_id,
          scroll_pct = CASE
            WHEN user_story_reads.last_chapter_id = excluded.last_chapter_id AND user_story_reads.scroll_pct > 100
            THEN user_story_reads.scroll_pct
            ELSE 100
          END,
          manually_read = excluded.manually_read,
          updated_at = excluded.updated_at
      `).run(userId, storyId, chapterId, manuallyRead, ts);
    } else {
      // If the whole story was marked read without individual chapter rows, expand all other chapters first.
      if (prev && Number(prev.manually_read) === 1) {
        const otherChapters = db
          .prepare('SELECT id FROM chapters WHERE story_id = ? AND id != ?')
          .all(storyId, chapterId) as unknown as Array<{ id: string }>;
        const insertCh = db.prepare(`
          INSERT OR IGNORE INTO user_chapter_reads (user_id, story_id, chapter_id, read_at)
          VALUES (?, ?, ?, ?)
        `);
        for (const ch of otherChapters) {
          insertCh.run(userId, storyId, ch.id, ts);
        }
      }

      db.prepare('DELETE FROM user_chapter_reads WHERE user_id = ? AND story_id = ? AND chapter_id = ?').run(
        userId,
        storyId,
        chapterId
      );

      const remainingRow = db
        .prepare(`
          SELECT COUNT(*) AS remaining
          FROM user_chapter_reads ucr
          INNER JOIN chapters c ON c.id = ucr.chapter_id AND c.story_id = ucr.story_id
          WHERE ucr.user_id = ? AND ucr.story_id = ?
        `)
        .get(userId, storyId) as unknown as { remaining: number };

      if (remainingRow.remaining === 0 && (!prev?.last_chapter_id || prev.last_chapter_id === chapterId)) {
        db.prepare('DELETE FROM user_story_reads WHERE user_id = ? AND story_id = ?').run(userId, storyId);
      } else {
        const nextScroll = prev?.last_chapter_id === chapterId ? 0 : (prev?.scroll_pct ?? 0);
        db.prepare(`
          INSERT INTO user_story_reads (user_id, story_id, last_chapter_id, scroll_pct, manually_read, updated_at)
          VALUES (?, ?, ?, ?, 0, ?)
          ON CONFLICT(user_id, story_id) DO UPDATE SET
            scroll_pct = excluded.scroll_pct,
            manually_read = 0,
            updated_at = excluded.updated_at
        `).run(userId, storyId, prev?.last_chapter_id ?? null, nextScroll, ts);
      }
    }

    return getUserReadingState(userId);
  });
}

// ---------- Unique Views, Likes/Dislikes & Account Summary ----------

export function getStoryEngagement(storyId: string, actorKey?: string | null): EngagementStats {
  const safeActor = actorKey ?? '';
  const row = db
    .prepare(`
      SELECT
        (SELECT COUNT(*) FROM story_views WHERE story_id = ?) AS views,
        (SELECT COUNT(*) FROM story_reactions WHERE story_id = ? AND reaction = 'like') AS likes,
        (SELECT COUNT(*) FROM story_reactions WHERE story_id = ? AND reaction = 'dislike') AS dislikes,
        (SELECT reaction FROM story_reactions WHERE story_id = ? AND actor_key = ? LIMIT 1) AS user_reaction
    `)
    .get(storyId, storyId, storyId, storyId, safeActor) as unknown as {
      views: number;
      likes: number;
      dislikes: number;
      user_reaction: string | null;
    };

  return {
    views: Number(row?.views ?? 0),
    likes: Number(row?.likes ?? 0),
    dislikes: Number(row?.dislikes ?? 0),
    userReaction: normalizeReaction(row?.user_reaction),
  };
}

export function getChapterEngagement(chapterId: string, actorKey?: string | null): EngagementStats {
  const safeActor = actorKey ?? '';
  const row = db
    .prepare(`
      SELECT
        (SELECT COUNT(*) FROM chapter_views WHERE chapter_id = ?) AS views,
        (SELECT COUNT(*) FROM chapter_reactions WHERE chapter_id = ? AND reaction = 'like') AS likes,
        (SELECT COUNT(*) FROM chapter_reactions WHERE chapter_id = ? AND reaction = 'dislike') AS dislikes,
        (SELECT reaction FROM chapter_reactions WHERE chapter_id = ? AND actor_key = ? LIMIT 1) AS user_reaction
    `)
    .get(chapterId, chapterId, chapterId, chapterId, safeActor) as unknown as {
      views: number;
      likes: number;
      dislikes: number;
      user_reaction: string | null;
    };

  return {
    views: Number(row?.views ?? 0),
    likes: Number(row?.likes ?? 0),
    dislikes: Number(row?.dislikes ?? 0),
    userReaction: normalizeReaction(row?.user_reaction),
  };
}

export function recordStoryView(
  storyId: string,
  actorKey: string
): { stats: EngagementStats; recorded: boolean } {
  const res = db
    .prepare('INSERT OR IGNORE INTO story_views (story_id, actor_key, created_at) VALUES (?, ?, ?)')
    .run(storyId, actorKey, nowIso());
  return {
    recorded: Number(res.changes) > 0,
    stats: getStoryEngagement(storyId, actorKey),
  };
}

export function recordChapterView(
  chapterId: string,
  storyId: string,
  actorKey: string
): { stats: EngagementStats; recorded: boolean } {
  const res = db
    .prepare('INSERT OR IGNORE INTO chapter_views (chapter_id, story_id, actor_key, created_at) VALUES (?, ?, ?, ?)')
    .run(chapterId, storyId, actorKey, nowIso());
  return {
    recorded: Number(res.changes) > 0,
    stats: getChapterEngagement(chapterId, actorKey),
  };
}

export function toggleStoryReaction(
  storyId: string,
  actorKey: string,
  reaction: ReactionType
): EngagementStats {
  const existing = db
    .prepare('SELECT reaction FROM story_reactions WHERE story_id = ? AND actor_key = ? LIMIT 1')
    .get(storyId, actorKey) as unknown as { reaction: string } | undefined;

  if (existing?.reaction === reaction) {
    db.prepare('DELETE FROM story_reactions WHERE story_id = ? AND actor_key = ?').run(storyId, actorKey);
  } else {
    db.prepare(`
      INSERT INTO story_reactions (story_id, actor_key, reaction, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(story_id, actor_key) DO UPDATE SET
        reaction = excluded.reaction,
        updated_at = excluded.updated_at
    `).run(storyId, actorKey, reaction, nowIso());
  }

  return getStoryEngagement(storyId, actorKey);
}

export function toggleChapterReaction(
  chapterId: string,
  storyId: string,
  actorKey: string,
  reaction: ReactionType
): EngagementStats {
  const existing = db
    .prepare('SELECT reaction FROM chapter_reactions WHERE chapter_id = ? AND actor_key = ? LIMIT 1')
    .get(chapterId, actorKey) as unknown as { reaction: string } | undefined;

  if (existing?.reaction === reaction) {
    db.prepare('DELETE FROM chapter_reactions WHERE chapter_id = ? AND actor_key = ?').run(chapterId, actorKey);
  } else {
    db.prepare(`
      INSERT INTO chapter_reactions (chapter_id, story_id, actor_key, reaction, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(chapter_id, actor_key) DO UPDATE SET
        reaction = excluded.reaction,
        updated_at = excluded.updated_at
    `).run(chapterId, storyId, actorKey, reaction, nowIso());
  }

  return getChapterEngagement(chapterId, actorKey);
}

export function updateUserProfile(
  userId: string,
  patch: { displayName?: string; bio?: string },
  expiresAt: string
): AuthUser | null {
  const current = db
    .prepare('SELECT id, role, email, username, display_name, bio FROM users WHERE id = ? LIMIT 1')
    .get(userId) as unknown as {
      id: string;
      role: string;
      email: string | null;
      username: string | null;
      display_name?: string | null;
      bio?: string | null;
    } | undefined;
  if (!current) return null;

  const nextName = patch.displayName !== undefined ? patch.displayName.trim() : current.display_name ?? '';
  const nextBio = patch.bio !== undefined ? patch.bio.trim() : current.bio ?? '';
  const ts = nowIso();

  db.prepare('UPDATE users SET display_name = ?, bio = ?, updated_at = ? WHERE id = ?').run(
    nextName,
    nextBio,
    ts,
    userId
  );

  const role = normalizeUserRole(current.role);
  return {
    id: current.id,
    role,
    email: current.email,
    username: current.username,
    displayName: nextName || (role === 'admin' ? 'Admin' : current.username || current.email?.split('@')[0] || 'Reader'),
    bio: nextBio,
    expiresAt,
  };
}

export function getAccountSummary(user: AuthUser, actorKey?: string | null): AccountSummary {
  const safeActor = actorKey ?? '';
  const rows = db
    .prepare(`
      SELECT
        s.*,
        COUNT(DISTINCT c.id) AS chapter_count,
        COALESCE((SELECT SUM(ch.word_count) FROM chapters ch WHERE ch.story_id = s.id), 0) AS total_words,
        (SELECT COUNT(*) FROM story_views sv WHERE sv.story_id = s.id) AS view_count,
        (SELECT COUNT(*) FROM story_reactions sr WHERE sr.story_id = s.id AND sr.reaction = 'like') AS like_count,
        (SELECT COUNT(*) FROM story_reactions sr WHERE sr.story_id = s.id AND sr.reaction = 'dislike') AS dislike_count,
        (SELECT sr.reaction FROM story_reactions sr WHERE sr.story_id = s.id AND sr.actor_key = ? LIMIT 1) AS user_reaction
      FROM stories s
      LEFT JOIN chapters c ON c.story_id = s.id
      WHERE (? = 'admin' OR s.owner_id = ?)
      GROUP BY s.id
      ORDER BY view_count DESC, like_count DESC, s.updated_at DESC
    `)
    .all(safeActor, user.role, user.id) as unknown as StoryRow[];

  const stories = rows.map(mapStory);
  const totalViews = stories.reduce((sum, s) => sum + (s.viewCount ?? 0), 0);
  const totalLikes = stories.reduce((sum, s) => sum + (s.likeCount ?? 0), 0);
  const totalDislikes = stories.reduce((sum, s) => sum + (s.dislikeCount ?? 0), 0);
  const publishedCount = stories.filter((s) => s.status === 'published').length;

  const likedRow = db
    .prepare(`
      SELECT COUNT(*) AS cnt
      FROM story_reactions
      WHERE actor_key LIKE ? AND reaction = 'like'
    `)
    .get(`user:${user.id}:%`) as unknown as { cnt: number };

  return {
    user,
    stats: {
      storyCount: stories.length,
      publishedCount,
      totalViews,
      totalLikes,
      totalDislikes,
      likedStoriesCount: Number(likedRow?.cnt ?? 0),
    },
    stories,
  };
}

// ---------- Billing, Pricing & Admin Management ----------

const DEFAULT_BILLING_SETTINGS: Record<string, string> = {
  premium_monthly_price_cents: '1999',
  premium_yearly_price_cents: '19999',
  premium_currency: 'USD',
  premium_billing_enabled: '1',
};

function ensureDefaultBillingSettings(): void {
  const ts = nowIso();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO app_settings (key, value, updated_at)
    VALUES (?, ?, ?)
  `);
  for (const [key, value] of Object.entries(DEFAULT_BILLING_SETTINGS)) {
    stmt.run(key, value, ts);
  }
}

ensureDefaultBillingSettings();

export function getBillingPlans(): BillingPlans {
  const rows = db
    .prepare('SELECT key, value FROM app_settings WHERE key LIKE ?')
    .all('premium_%') as unknown as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const monthly = Number(map.get('premium_monthly_price_cents') ?? '1999');
  const yearly = Number(map.get('premium_yearly_price_cents') ?? '19999');
  const currency = (map.get('premium_currency') ?? 'USD').toUpperCase();
  const billingEnabled = (map.get('premium_billing_enabled') ?? '1') !== '0';

  return {
    monthlyPriceCents: Number.isFinite(monthly) && monthly >= 0 ? Math.round(monthly) : 1999,
    yearlyPriceCents: Number.isFinite(yearly) && yearly >= 0 ? Math.round(yearly) : 19999,
    currency: ['USD', 'INR', 'EUR', 'GBP'].includes(currency) ? currency : 'USD',
    billingEnabled,
    mode: 'stripe_test',
  };
}

export function updateBillingPlans(patch: {
  monthlyPriceCents?: number;
  yearlyPriceCents?: number;
  currency?: string;
  billingEnabled?: boolean;
}): BillingPlans {
  return runInTransaction(() => {
    const ts = nowIso();
    const upsert = db.prepare(`
      INSERT INTO app_settings (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `);
    if (patch.monthlyPriceCents !== undefined) {
      upsert.run('premium_monthly_price_cents', String(Math.round(patch.monthlyPriceCents)), ts);
    }
    if (patch.yearlyPriceCents !== undefined) {
      upsert.run('premium_yearly_price_cents', String(Math.round(patch.yearlyPriceCents)), ts);
    }
    if (patch.currency !== undefined) {
      upsert.run('premium_currency', patch.currency.toUpperCase(), ts);
    }
    if (patch.billingEnabled !== undefined) {
      upsert.run('premium_billing_enabled', patch.billingEnabled ? '1' : '0', ts);
    }
    return getBillingPlans();
  });
}

interface PaymentRow {
  id: string;
  user_id: string;
  user_email?: string | null;
  user_display_name?: string | null;
  plan: string;
  amount_cents: number;
  currency: string;
  status: string;
  payment_provider: string;
  provider_session_id: string;
  card_brand: string;
  card_last4: string;
  period_start: string;
  period_end: string;
  created_at: string;
}

function mapPayment(row: PaymentRow): SubscriptionPayment {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email ?? null,
    userDisplayName: row.user_display_name ?? null,
    plan: row.plan === 'yearly' ? 'yearly' : 'monthly',
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    status: row.status === 'failed' ? 'failed' : row.status === 'refunded' ? 'refunded' : 'succeeded',
    paymentProvider: row.payment_provider,
    providerSessionId: row.provider_session_id,
    cardBrand: row.card_brand,
    cardLast4: row.card_last4,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    createdAt: row.created_at,
  };
}

export function listUserPayments(userId: string, limit = 10): SubscriptionPayment[] {
  const rows = db
    .prepare(`
      SELECT sp.*, u.email AS user_email, u.display_name AS user_display_name
      FROM subscription_payments sp
      LEFT JOIN users u ON u.id = sp.user_id
      WHERE sp.user_id = ?
      ORDER BY sp.created_at DESC
      LIMIT ?
    `)
    .all(userId, limit) as unknown as PaymentRow[];
  return rows.map(mapPayment);
}

export function recordTestSubscriptionCheckout(params: {
  userId: string;
  plan: SubscriptionPlan;
  cardBrand: string;
  cardLast4: string;
  succeed: boolean;
  sessionExpiresAt: string;
  promoCode?: string;
}): {
  user: AuthUser;
  payment: SubscriptionPayment;
  appliedPromo: PromoValidationResult | null;
} | null {
  return runInTransaction(() => {
    const userRow = getUserById(params.userId);
    if (!userRow) return null;

    const plans = getBillingPlans();
    const baseAmountCents =
      params.plan === 'yearly' ? plans.yearlyPriceCents : plans.monthlyPriceCents;
    let amountCents = baseAmountCents;
    let bonusDays = 0;
    let appliedPromo: PromoValidationResult | null = null;
    let promoIdToRedeem: string | null = null;

    if (params.promoCode && params.promoCode.trim()) {
      const check = validatePromoCodeInternal(params.promoCode, params.plan, params.userId);
      if (check.valid && check.promoId) {
        appliedPromo = check.result;
        amountCents = check.result.finalAmountCents;
        bonusDays = check.result.bonusDays;
        promoIdToRedeem = check.promoId;
      }
    }

    const now = new Date();
    const nowStr = now.toISOString();
    const existingExpiryMs =
      userRow.subscription_expires_at && userRow.subscription_expires_at > nowStr
        ? new Date(userRow.subscription_expires_at).getTime()
        : now.getTime();
    const baseDays =
      appliedPromo &&
      (appliedPromo.discountType === 'trial_days' || appliedPromo.discountType === 'gift_months')
        ? 0
        : params.plan === 'yearly'
        ? 365
        : 30;
    const totalDays = Math.max(1, baseDays + bonusDays);
    const periodStart = new Date(existingExpiryMs).toISOString();
    const periodEnd = new Date(existingExpiryMs + totalDays * 24 * 60 * 60 * 1000).toISOString();
    const paymentId = `pay_${crypto.randomUUID().slice(0, 12)}`;
    const sessionId = `cs_test_${crypto.randomBytes(10).toString('hex')}`;
    const customerId =
      userRow.stripe_customer_id || `cus_test_${crypto.randomBytes(8).toString('hex')}`;

    db.prepare(`
      INSERT INTO subscription_payments (
        id, user_id, plan, amount_cents, currency, status,
        payment_provider, provider_session_id, card_brand, card_last4,
        period_start, period_end, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'stripe_test', ?, ?, ?, ?, ?, ?)
    `).run(
      paymentId,
      params.userId,
      params.plan,
      amountCents,
      plans.currency,
      params.succeed ? 'succeeded' : 'failed',
      sessionId,
      params.cardBrand,
      params.cardLast4,
      params.succeed ? periodStart : nowStr,
      params.succeed ? periodEnd : nowStr,
      nowStr
    );

    if (params.succeed) {
      db.prepare(`
        UPDATE users SET
          subscription_tier = ?,
          subscription_status = 'active',
          subscription_started_at = ?,
          subscription_expires_at = ?,
          stripe_customer_id = ?,
          updated_at = ?
        WHERE id = ?
      `).run(
        params.plan,
        userRow.subscription_started_at &&
          userRow.subscription_expires_at &&
          userRow.subscription_expires_at > nowStr
          ? userRow.subscription_started_at
          : nowStr,
        periodEnd,
        customerId,
        nowStr,
        params.userId
      );

      if (promoIdToRedeem && appliedPromo) {
        db.prepare(`
          INSERT INTO promo_redemptions (id, promo_id, user_id, plan, discount_cents, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          `pr_${crypto.randomUUID().slice(0, 12)}`,
          promoIdToRedeem,
          params.userId,
          params.plan,
          appliedPromo.discountCents,
          nowStr
        );
        db.prepare(`
          UPDATE promo_codes
          SET used_count = used_count + 1, updated_at = ?
          WHERE id = ?
        `).run(nowStr, promoIdToRedeem);
      }
    }

    const updatedUser = getUserById(params.userId)!;
    const paymentRow = db
      .prepare(`
        SELECT sp.*, u.email AS user_email, u.display_name AS user_display_name
        FROM subscription_payments sp
        LEFT JOIN users u ON u.id = sp.user_id
        WHERE sp.id = ?
      `)
      .get(paymentId) as unknown as PaymentRow;

    return {
      user: mapAuthUser(updatedUser, params.sessionExpiresAt),
      payment: mapPayment(paymentRow),
      appliedPromo,
    };
  });
}

function buildCancellationQuote(
  userRow: UserRow,
  now: Date = new Date()
): CancellationQuote | null {
  const role = normalizeUserRole(userRow.role);
  if (role === 'admin') return null;
  if (!userHasActivePremium(role, userRow.subscription_status, userRow.subscription_expires_at)) {
    return null;
  }
  const plan: SubscriptionPlan = userRow.subscription_tier === 'yearly' ? 'yearly' : 'monthly';
  const latestPayment = db
    .prepare(`
      SELECT * FROM subscription_payments
      WHERE user_id = ? AND status = 'succeeded'
      ORDER BY created_at DESC
      LIMIT 1
    `)
    .get(userRow.id) as unknown as PaymentRow | undefined;

  const plans = getBillingPlans();
  if (!latestPayment) {
    return {
      plan,
      currency: plans.currency,
      paidAmountCents: 0,
      grossRefundCents: 0,
      cancellationFeeCents: 0,
      refundAmountCents: 0,
      feePercent: 0,
      totalMonths: plan === 'yearly' ? 12 : 1,
      elapsedMonths: 0,
      remainingMonths: 0,
      policy: 'no_payment',
      cardBrand: '—',
      cardLast4: '—',
      explanation: 'No paid charge is on file for this plan (for example, an admin-granted plan). Cancelling ends Premium access immediately with no refund.',
    };
  }

  const paidAmountCents = Number(latestPayment.amount_cents);
  const currency = latestPayment.currency || plans.currency;

  if (plan === 'monthly') {
    const refundAmountCents = Math.round(paidAmountCents * 0.5);
    const cancellationFeeCents = Math.max(0, paidAmountCents - refundAmountCents);
    return {
      plan,
      currency,
      paidAmountCents,
      grossRefundCents: paidAmountCents,
      cancellationFeeCents,
      refundAmountCents,
      feePercent: 50,
      totalMonths: 1,
      elapsedMonths: 0,
      remainingMonths: 1,
      policy: 'monthly_50',
      cardBrand: latestPayment.card_brand,
      cardLast4: latestPayment.card_last4,
      explanation: 'Cancelling a monthly plan refunds 50% of your plan payment and retains 50%.',
    };
  }

  const startedIso = userRow.subscription_started_at || latestPayment.period_start || latestPayment.created_at;
  const startedMs = new Date(startedIso).getTime();
  const daysElapsed = Number.isFinite(startedMs)
    ? Math.max(0, (now.getTime() - startedMs) / (1000 * 60 * 60 * 24))
    : 0;
  const elapsedMonths = Math.min(12, Math.max(0, Math.floor(daysElapsed / (365 / 12))));
  const remainingMonths = Math.max(0, 12 - elapsedMonths);

  if (remainingMonths === 0) {
    return {
      plan,
      currency,
      paidAmountCents,
      grossRefundCents: 0,
      cancellationFeeCents: 0,
      refundAmountCents: 0,
      feePercent: 10,
      totalMonths: 12,
      elapsedMonths,
      remainingMonths: 0,
      policy: 'yearly_prorated_10',
      cardBrand: latestPayment.card_brand,
      cardLast4: latestPayment.card_last4,
      explanation: 'No full months remain in your yearly billing cycle, so no refund is due.',
    };
  }

  const paidMajor = paidAmountCents / 100;
  const grossMajor = Math.round((paidMajor * remainingMonths) / 12);
  const feeMajor = Math.round(grossMajor * 0.1);
  const netMajor = Math.max(0, Math.round(grossMajor - feeMajor));

  return {
    plan,
    currency,
    paidAmountCents,
    grossRefundCents: grossMajor * 100,
    cancellationFeeCents: feeMajor * 100,
    refundAmountCents: netMajor * 100,
    feePercent: 10,
    totalMonths: 12,
    elapsedMonths,
    remainingMonths,
    policy: 'yearly_prorated_10',
    cardBrand: latestPayment.card_brand,
    cardLast4: latestPayment.card_last4,
    explanation: `Cancelling a yearly plan refunds the remaining ${remainingMonths} month${remainingMonths === 1 ? '' : 's'} minus a 10% cancellation charge (rounded to the nearest whole unit).`,
  };
}

export function getCancellationQuote(userId: string): CancellationQuote | null {
  const row = getUserById(userId);
  if (!row) return null;
  return buildCancellationQuote(row);
}

export function cancelUserSubscription(
  userId: string,
  sessionExpiresAt: string
): {
  user: AuthUser;
  refundPayment: SubscriptionPayment | null;
  quote: CancellationQuote | null;
} | null {
  return runInTransaction(() => {
    const row = getUserById(userId);
    if (!row) return null;
    const now = new Date();
    const ts = now.toISOString();
    const quote = buildCancellationQuote(row, now);

    let refundPayment: SubscriptionPayment | null = null;
    if (quote && quote.refundAmountCents > 0 && quote.policy !== 'no_payment') {
      const paymentId = `pay_${crypto.randomUUID().slice(0, 12)}`;
      const refundId = `re_test_${crypto.randomBytes(10).toString('hex')}`;
      db.prepare(`
        INSERT INTO subscription_payments (
          id, user_id, plan, amount_cents, currency, status,
          payment_provider, provider_session_id, card_brand, card_last4,
          period_start, period_end, created_at
        ) VALUES (?, ?, ?, ?, ?, 'refunded', 'stripe_test', ?, ?, ?, ?, ?, ?)
      `).run(
        paymentId,
        userId,
        quote.plan,
        quote.refundAmountCents,
        quote.currency,
        refundId,
        quote.cardBrand,
        quote.cardLast4,
        ts,
        row.subscription_expires_at || ts,
        ts
      );
      const inserted = db
        .prepare(`
          SELECT sp.*, u.email AS user_email, u.display_name AS user_display_name
          FROM subscription_payments sp
          LEFT JOIN users u ON u.id = sp.user_id
          WHERE sp.id = ?
        `)
        .get(paymentId) as unknown as PaymentRow;
      refundPayment = mapPayment(inserted);
    }

    db.prepare(`
      UPDATE users SET
        subscription_status = 'cancelled',
        subscription_expires_at = ?,
        updated_at = ?
      WHERE id = ?
    `).run(ts, ts, userId);

    const updated = getUserById(userId)!;
    return {
      user: mapAuthUser(updated, sessionExpiresAt),
      refundPayment,
      quote,
    };
  });
}

export function getAdminOverview(): AdminOverview {
  const ts = nowIso();
  const userStats = db
    .prepare(`
      SELECT
        COUNT(*) AS total_users,
        SUM(CASE WHEN is_blocked = 1 THEN 1 ELSE 0 END) AS blocked_users,
        SUM(CASE WHEN subscription_status IN ('active', 'cancelled') AND subscription_expires_at > ? THEN 1 ELSE 0 END) AS active_subscribers
      FROM users
    `)
    .get(ts) as unknown as {
    total_users: number;
    blocked_users: number | null;
    active_subscribers: number | null;
  };

  const payStats = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN amount_cents WHEN status = 'refunded' THEN -amount_cents ELSE 0 END), 0) AS total_revenue_cents,
        SUM(CASE WHEN status = 'succeeded' THEN 1 ELSE 0 END) AS succeeded_payments
      FROM subscription_payments
    `)
    .get() as unknown as {
    total_revenue_cents: number;
    succeeded_payments: number | null;
  };

  const storyStats = db
    .prepare(`
      SELECT
        COUNT(*) AS total_stories,
        SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published_stories,
        SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft_stories,
        SUM(CASE WHEN status = 'inactive' THEN 1 ELSE 0 END) AS inactive_stories,
        SUM(CASE WHEN access_tier = 'premium' THEN 1 ELSE 0 END) AS premium_stories,
        SUM(CASE WHEN access_tier = 'freemium' THEN 1 ELSE 0 END) AS freemium_stories,
        SUM(CASE WHEN access_tier = 'free' THEN 1 ELSE 0 END) AS free_stories
      FROM stories
    `)
    .get() as unknown as {
    total_stories: number;
    published_stories: number | null;
    draft_stories: number | null;
    inactive_stories: number | null;
    premium_stories: number | null;
    freemium_stories: number | null;
    free_stories: number | null;
  };

  const chapterCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM chapters').get() as unknown as { cnt: number }
  ).cnt;

  return {
    totalUsers: Number(userStats.total_users ?? 0),
    blockedUsers: Number(userStats.blocked_users ?? 0),
    activeSubscribers: Number(userStats.active_subscribers ?? 0),
    totalRevenueCents: Number(payStats.total_revenue_cents ?? 0),
    succeededPayments: Number(payStats.succeeded_payments ?? 0),
    totalStories: Number(storyStats.total_stories ?? 0),
    publishedStories: Number(storyStats.published_stories ?? 0),
    draftStories: Number(storyStats.draft_stories ?? 0),
    inactiveStories: Number(storyStats.inactive_stories ?? 0),
    premiumStories: Number(storyStats.premium_stories ?? 0),
    freemiumStories: Number(storyStats.freemium_stories ?? 0),
    freeStories: Number(storyStats.free_stories ?? 0),
    totalChapters: Number(chapterCount ?? 0),
    plans: getBillingPlans(),
  };
}

export function listAdminUsers(params: {
  search?: string;
  role?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}): PaginatedResult<AdminUserRecord> {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const pageSize = Math.min(50, Math.max(5, Math.floor(params.pageSize ?? 10)));
  const conditions: string[] = [];
  const args: Array<string | number> = [];
  const ts = nowIso();

  if (params.search?.trim()) {
    const like = `%${params.search.trim().toLowerCase()}%`;
    conditions.push(
      '(LOWER(COALESCE(u.email, \'\')) LIKE ? OR LOWER(COALESCE(u.username, \'\')) LIKE ? OR LOWER(COALESCE(u.display_name, \'\')) LIKE ?)'
    );
    args.push(like, like, like);
  }
  if (params.role && ['admin', 'writer', 'reader'].includes(params.role)) {
    conditions.push('u.role = ?');
    args.push(params.role);
  }
  if (params.status === 'blocked') {
    conditions.push('u.is_blocked = 1');
  } else if (params.status === 'active') {
    conditions.push('u.is_blocked = 0');
  } else if (params.status === 'subscribed') {
    conditions.push("u.subscription_status IN ('active', 'cancelled') AND u.subscription_expires_at > ?");
    args.push(ts);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const total = Number(
    (
      db.prepare(`SELECT COUNT(*) AS cnt FROM users u ${where}`).get(...args) as unknown as {
        cnt: number;
      }
    ).cnt
  );
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * pageSize;

  const rows = db
    .prepare(`
      SELECT
        u.*,
        (SELECT COUNT(*) FROM stories s WHERE s.owner_id = u.id) AS story_count,
        COALESCE((SELECT SUM(CASE WHEN sp.status = 'succeeded' THEN sp.amount_cents WHEN sp.status = 'refunded' THEN -sp.amount_cents ELSE 0 END) FROM subscription_payments sp WHERE sp.user_id = u.id), 0) AS total_paid_cents
      FROM users u
      ${where}
      ORDER BY u.created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(...args, pageSize, offset) as unknown as Array<
    UserRow & { story_count: number; total_paid_cents: number }
  >;

  return {
    items: rows.map((row) => {
      const role = normalizeUserRole(row.role);
      return {
        id: row.id,
        role,
        email: row.email,
        username: row.username,
        displayName:
          row.display_name ||
          (role === 'admin' ? 'Admin' : row.username || row.email?.split('@')[0] || 'Reader'),
        isBlocked: Boolean(row.is_blocked),
        blockedReason: row.blocked_reason ?? '',
        blockedAt: row.blocked_at ?? null,
        subscriptionTier: normalizeSubscriptionTier(row.subscription_tier),
        subscriptionStatus: normalizeSubscriptionStatus(
          row.subscription_status,
          row.subscription_expires_at
        ),
        subscriptionStartedAt: row.subscription_started_at ?? null,
        subscriptionExpiresAt: row.subscription_expires_at ?? null,
        hasActivePremium: userHasActivePremium(
          role,
          row.subscription_status,
          row.subscription_expires_at
        ),
        storyCount: Number(row.story_count ?? 0),
        totalPaidCents: Number(row.total_paid_cents ?? 0),
        createdAt: row.created_at ?? '',
        updatedAt: row.updated_at ?? '',
      };
    }),
    total,
    page: safePage,
    pageSize,
    totalPages,
  };
}

export function updateAdminUser(
  userId: string,
  patch: {
    isBlocked?: boolean;
    blockedReason?: string;
    role?: UserRole;
    subscriptionAction?: 'grant_monthly' | 'grant_yearly' | 'revoke';
  }
): AdminUserRecord | null {
  return runInTransaction(() => {
    const existing = getUserById(userId);
    if (!existing) return null;
    const ts = nowIso();

    if (patch.isBlocked !== undefined) {
      db.prepare(`
        UPDATE users SET
          is_blocked = ?,
          blocked_reason = ?,
          blocked_at = ?,
          updated_at = ?
        WHERE id = ?
      `).run(
        patch.isBlocked ? 1 : 0,
        patch.isBlocked ? (patch.blockedReason ?? '').trim() : '',
        patch.isBlocked ? ts : null,
        ts,
        userId
      );
      if (patch.isBlocked) {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
      }
    }

    if (patch.role !== undefined) {
      db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(
        patch.role,
        ts,
        userId
      );
    }

    if (patch.subscriptionAction === 'revoke') {
      db.prepare(`
        UPDATE users SET
          subscription_status = 'none',
          subscription_tier = NULL,
          subscription_expires_at = NULL,
          updated_at = ?
        WHERE id = ?
      `).run(ts, userId);
    } else if (
      patch.subscriptionAction === 'grant_monthly' ||
      patch.subscriptionAction === 'grant_yearly'
    ) {
      const plan: SubscriptionPlan =
        patch.subscriptionAction === 'grant_yearly' ? 'yearly' : 'monthly';
      const days = plan === 'yearly' ? 365 : 30;
      const baseMs =
        existing.subscription_expires_at && existing.subscription_expires_at > ts
          ? new Date(existing.subscription_expires_at).getTime()
          : Date.now();
      const expiry = new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();
      db.prepare(`
        UPDATE users SET
          subscription_tier = ?,
          subscription_status = 'active',
          subscription_started_at = COALESCE(subscription_started_at, ?),
          subscription_expires_at = ?,
          updated_at = ?
        WHERE id = ?
      `).run(plan, ts, expiry, ts, userId);
    }

    const row = db
      .prepare(`
        SELECT
          u.*,
          (SELECT COUNT(*) FROM stories s WHERE s.owner_id = u.id) AS story_count,
          COALESCE((SELECT SUM(CASE WHEN sp.status = 'succeeded' THEN sp.amount_cents WHEN sp.status = 'refunded' THEN -sp.amount_cents ELSE 0 END) FROM subscription_payments sp WHERE sp.user_id = u.id), 0) AS total_paid_cents
        FROM users u
        WHERE u.id = ?
      `)
      .get(userId) as unknown as UserRow & { story_count: number; total_paid_cents: number };
    const role = normalizeUserRole(row.role);
    return {
      id: row.id,
      role,
      email: row.email,
      username: row.username,
      displayName:
        row.display_name ||
        (role === 'admin' ? 'Admin' : row.username || row.email?.split('@')[0] || 'Reader'),
      isBlocked: Boolean(row.is_blocked),
      blockedReason: row.blocked_reason ?? '',
      blockedAt: row.blocked_at ?? null,
      subscriptionTier: normalizeSubscriptionTier(row.subscription_tier),
      subscriptionStatus: normalizeSubscriptionStatus(
        row.subscription_status,
        row.subscription_expires_at
      ),
      subscriptionStartedAt: row.subscription_started_at ?? null,
      subscriptionExpiresAt: row.subscription_expires_at ?? null,
      hasActivePremium: userHasActivePremium(
        role,
        row.subscription_status,
        row.subscription_expires_at
      ),
      storyCount: Number(row.story_count ?? 0),
      totalPaidCents: Number(row.total_paid_cents ?? 0),
      createdAt: row.created_at ?? '',
      updatedAt: row.updated_at ?? '',
    };
  });
}

export function countAdmins(): number {
  const row = db
    .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_blocked = 0")
    .get() as unknown as { cnt: number };
  return Number(row?.cnt ?? 0);
}

export function listAdminStories(params: {
  search?: string;
  status?: string;
  accessTier?: string;
  page?: number;
  pageSize?: number;
}): PaginatedResult<AdminStoryRecord> {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const pageSize = Math.min(50, Math.max(5, Math.floor(params.pageSize ?? 10)));
  const conditions: string[] = [];
  const args: Array<string | number> = [];

  if (params.search?.trim()) {
    const like = `%${params.search.trim().toLowerCase()}%`;
    conditions.push(
      '(LOWER(s.title) LIKE ? OR LOWER(COALESCE(s.author_name, \'\')) LIKE ? OR LOWER(COALESCE(s.genre, \'\')) LIKE ? OR LOWER(COALESCE(u.email, \'\')) LIKE ? OR LOWER(COALESCE(u.username, \'\')) LIKE ?)'
    );
    args.push(like, like, like, like, like);
  }
  if (params.status && ['published', 'draft', 'inactive'].includes(params.status)) {
    conditions.push('s.status = ?');
    args.push(params.status);
  }
  if (params.accessTier && ['free', 'freemium', 'premium'].includes(params.accessTier)) {
    conditions.push('s.access_tier = ?');
    args.push(params.accessTier);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const total = Number(
    (
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM stories s LEFT JOIN users u ON u.id = s.owner_id ${where}`)
        .get(...args) as unknown as { cnt: number }
    ).cnt
  );
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * pageSize;

  const rows = db
    .prepare(`
      SELECT
        s.*,
        (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id) AS chapter_count,
        (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_published = 1) AS published_chapter_count,
        COALESCE((SELECT SUM(ch.word_count) FROM chapters ch WHERE ch.story_id = s.id), 0) AS total_words,
        (SELECT COUNT(*) FROM story_views sv WHERE sv.story_id = s.id) AS view_count,
        (SELECT COUNT(*) FROM story_reactions sr WHERE sr.story_id = s.id AND sr.reaction = 'like') AS like_count,
        (SELECT COUNT(*) FROM story_reactions sr WHERE sr.story_id = s.id AND sr.reaction = 'dislike') AS dislike_count,
        u.email AS owner_email,
        u.username AS owner_username,
        u.display_name AS owner_display_name
      FROM stories s
      LEFT JOIN users u ON u.id = s.owner_id
      ${where}
      ORDER BY s.updated_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(...args, pageSize, offset) as unknown as Array<
    StoryRow & {
      published_chapter_count: number;
      owner_email?: string | null;
      owner_username?: string | null;
      owner_display_name?: string | null;
    }
  >;

  return {
    items: rows.map((row) => ({
      ...mapStory(row),
      publishedChapterCount: Number(row.published_chapter_count ?? 0),
      ownerEmail: row.owner_email ?? null,
      ownerUsername: row.owner_username ?? null,
      ownerDisplayName: row.owner_display_name ?? null,
    })),
    total,
    page: safePage,
    pageSize,
    totalPages,
  };
}

export function listAdminPayments(params: {
  page?: number;
  pageSize?: number;
}): PaginatedResult<SubscriptionPayment> {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const pageSize = Math.min(50, Math.max(5, Math.floor(params.pageSize ?? 10)));
  const total = Number(
    (
      db.prepare('SELECT COUNT(*) AS cnt FROM subscription_payments').get() as unknown as {
        cnt: number;
      }
    ).cnt
  );
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * pageSize;

  const rows = db
    .prepare(`
      SELECT sp.*, u.email AS user_email, u.display_name AS user_display_name
      FROM subscription_payments sp
      LEFT JOIN users u ON u.id = sp.user_id
      ORDER BY sp.created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(pageSize, offset) as unknown as PaymentRow[];

  return {
    items: rows.map(mapPayment),
    total,
    page: safePage,
    pageSize,
    totalPages,
  };
}

// ---------- Persistent Audit Logs ----------

interface AuditLogRow {
  id: string;
  actor_user_id: string | null;
  actor_label: string | null;
  actor_role: string | null;
  category: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  summary: string;
  metadata_json: string | null;
  ip_address: string | null;
  created_at: string;
}

const VALID_AUDIT_CATEGORIES = new Set<AuditLogCategory>([
  'auth',
  'admin',
  'moderation',
  'story',
  'billing',
  'settings',
  'system',
]);

function mapAuditLog(row: AuditLogRow): AuditLogRecord {
  let metadata: Record<string, unknown> | null = null;
  if (row.metadata_json) {
    try {
      const parsed = JSON.parse(row.metadata_json);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        metadata = parsed as Record<string, unknown>;
      }
    } catch {
      metadata = null;
    }
  }
  const category = VALID_AUDIT_CATEGORIES.has(row.category as AuditLogCategory)
    ? (row.category as AuditLogCategory)
    : 'system';

  return {
    id: row.id,
    actorUserId: row.actor_user_id,
    actorLabel: row.actor_label,
    actorRole: row.actor_role,
    category,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    summary: row.summary,
    metadata,
    ipAddress: row.ip_address,
    createdAt: row.created_at,
  };
}

export function insertAuditLog(entry: {
  actorUserId?: string | null;
  actorLabel?: string | null;
  actorRole?: string | null;
  category: AuditLogCategory;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  summary: string;
  metadataJson?: string | null;
  ipAddress?: string | null;
}): AuditLogRecord {
  const id = `log_${crypto.randomUUID().slice(0, 16)}`;
  const createdAt = nowIso();
  db.prepare(`
    INSERT INTO audit_logs (
      id, actor_user_id, actor_label, actor_role, category, action,
      target_type, target_id, summary, metadata_json, ip_address, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    entry.actorUserId ?? null,
    entry.actorLabel ?? null,
    entry.actorRole ?? null,
    entry.category,
    entry.action,
    entry.targetType ?? null,
    entry.targetId ?? null,
    entry.summary,
    entry.metadataJson ?? null,
    entry.ipAddress ?? null,
    createdAt
  );
  return {
    id,
    actorUserId: entry.actorUserId ?? null,
    actorLabel: entry.actorLabel ?? null,
    actorRole: entry.actorRole ?? null,
    category: entry.category,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    summary: entry.summary,
    metadata: entry.metadataJson ? (JSON.parse(entry.metadataJson) as Record<string, unknown>) : null,
    ipAddress: entry.ipAddress ?? null,
    createdAt,
  };
}

export function listAuditLogs(params: {
  category?: string;
  search?: string;
  actor?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}): PaginatedResult<AuditLogRecord> {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const pageSize = Math.min(100, Math.max(5, Math.floor(params.pageSize ?? 20)));
  const conditions: string[] = [];
  const values: Array<string | number> = [];

  if (params.category && VALID_AUDIT_CATEGORIES.has(params.category as AuditLogCategory)) {
    conditions.push('category = ?');
    values.push(params.category);
  }
  if (params.actor && params.actor.trim()) {
    const pattern = `%${params.actor.trim()}%`;
    conditions.push('(LOWER(COALESCE(actor_label, \'\')) LIKE LOWER(?) OR COALESCE(actor_user_id, \'\') = ?)');
    values.push(pattern, params.actor.trim());
  }
  if (params.search && params.search.trim()) {
    const pattern = `%${params.search.trim()}%`;
    conditions.push(
      '(LOWER(summary) LIKE LOWER(?) OR LOWER(action) LIKE LOWER(?) OR LOWER(COALESCE(actor_label, \'\')) LIKE LOWER(?) OR LOWER(COALESCE(target_id, \'\')) LIKE LOWER(?))'
    );
    values.push(pattern, pattern, pattern, pattern);
  }
  if (params.from && params.from.trim()) {
    conditions.push('created_at >= ?');
    values.push(params.from.trim());
  }
  if (params.to && params.to.trim()) {
    const rawTo = params.to.trim();
    const upperBound = rawTo.length === 10 ? `${rawTo}T23:59:59.999Z` : rawTo;
    conditions.push('created_at <= ?');
    values.push(upperBound);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const total = Number(
    (
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${whereSql}`)
        .get(...values) as unknown as { cnt: number }
    ).cnt
  );
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * pageSize;

  const rows = db
    .prepare(`
      SELECT *
      FROM audit_logs
      ${whereSql}
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(...values, pageSize, offset) as unknown as AuditLogRow[];

  return {
    items: rows.map(mapAuditLog),
    total,
    page: safePage,
    pageSize,
    totalPages,
  };
}

// ---------- Phase 1: Content Moderation Reports ----------

interface ContentReportRow {
  id: string;
  story_id: string;
  story_title: string | null;
  chapter_id: string | null;
  chapter_title: string | null;
  reporter_user_id: string | null;
  reporter_label: string | null;
  reason: string;
  details: string;
  status: string;
  admin_notes: string;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

const VALID_REPORT_REASONS = new Set<ReportReason>([
  'spam',
  'harassment',
  'copyright',
  'formatting',
  'other',
]);

const VALID_REPORT_STATUSES = new Set<ReportStatus>([
  'open',
  'in_review',
  'resolved',
  'dismissed',
]);

function mapContentReport(row: ContentReportRow): ContentReportRecord {
  const reason = VALID_REPORT_REASONS.has(row.reason as ReportReason)
    ? (row.reason as ReportReason)
    : 'other';
  const status = VALID_REPORT_STATUSES.has(row.status as ReportStatus)
    ? (row.status as ReportStatus)
    : 'open';
  return {
    id: row.id,
    storyId: row.story_id,
    storyTitle: row.story_title ?? null,
    chapterId: row.chapter_id,
    chapterTitle: row.chapter_title ?? null,
    reporterUserId: row.reporter_user_id,
    reporterLabel: row.reporter_label,
    reason,
    details: row.details ?? '',
    status,
    adminNotes: row.admin_notes ?? '',
    resolvedBy: row.resolved_by,
    resolvedAt: row.resolved_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createContentReport(input: {
  storyId: string;
  chapterId?: string | null;
  reporterUserId?: string | null;
  reporterLabel?: string | null;
  reason: ReportReason;
  details?: string;
}): ContentReportRecord {
  const id = `rpt_${crypto.randomUUID().slice(0, 12)}`;
  const ts = nowIso();
  orm
    .insert(schema.contentReports)
    .values({
      id,
      storyId: input.storyId,
      chapterId: input.chapterId ?? null,
      reporterUserId: input.reporterUserId ?? null,
      reporterLabel: input.reporterLabel ?? null,
      reason: input.reason,
      details: (input.details ?? '').trim(),
      status: 'open',
      adminNotes: '',
      createdAt: ts,
      updatedAt: ts,
    })
    .run();

  const row = orm
    .select({
      report: schema.contentReports,
      storyTitle: schema.stories.title,
      chapterTitle: schema.chapters.title,
    })
    .from(schema.contentReports)
    .leftJoin(schema.stories, eq(schema.stories.id, schema.contentReports.storyId))
    .leftJoin(schema.chapters, eq(schema.chapters.id, schema.contentReports.chapterId))
    .where(eq(schema.contentReports.id, id))
    .get()!;

  return {
    id: row.report.id,
    storyId: row.report.storyId,
    storyTitle: row.storyTitle ?? null,
    chapterId: row.report.chapterId,
    chapterTitle: row.chapterTitle ?? null,
    reporterUserId: row.report.reporterUserId,
    reporterLabel: row.report.reporterLabel,
    reason: VALID_REPORT_REASONS.has(row.report.reason as ReportReason)
      ? (row.report.reason as ReportReason)
      : 'other',
    details: row.report.details ?? '',
    status: VALID_REPORT_STATUSES.has(row.report.status as ReportStatus)
      ? (row.report.status as ReportStatus)
      : 'open',
    adminNotes: row.report.adminNotes ?? '',
    resolvedBy: row.report.resolvedBy,
    resolvedAt: row.report.resolvedAt,
    createdAt: row.report.createdAt,
    updatedAt: row.report.updatedAt,
  };
}

export function getOpenReportsCount(): number {
  const row = orm
    .select({ cnt: count() })
    .from(schema.contentReports)
    .where(inArray(schema.contentReports.status, ['open', 'in_review']))
    .get();
  return Number(row?.cnt ?? 0);
}

export function listContentReports(params: {
  status?: string;
  reason?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): PaginatedResult<ContentReportRecord> & { openCount: number } {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const pageSize = Math.min(50, Math.max(5, Math.floor(params.pageSize ?? 15)));
  const conditions = [];

  if (params.status && VALID_REPORT_STATUSES.has(params.status as ReportStatus)) {
    conditions.push(eq(schema.contentReports.status, params.status));
  }
  if (params.reason && VALID_REPORT_REASONS.has(params.reason as ReportReason)) {
    conditions.push(eq(schema.contentReports.reason, params.reason));
  }
  if (params.search && params.search.trim()) {
    const pattern = `%${params.search.trim().toLowerCase()}%`;
    conditions.push(
      or(
        sql`LOWER(COALESCE(${schema.stories.title}, '')) LIKE ${pattern}`,
        sql`LOWER(COALESCE(${schema.chapters.title}, '')) LIKE ${pattern}`,
        sql`LOWER(${schema.contentReports.details}) LIKE ${pattern}`,
        sql`LOWER(COALESCE(${schema.contentReports.reporterLabel}, '')) LIKE ${pattern}`
      )!
    );
  }

  const whereExpr = conditions.length > 0 ? and(...conditions) : undefined;
  const totalRow = orm
    .select({ cnt: count() })
    .from(schema.contentReports)
    .leftJoin(schema.stories, eq(schema.stories.id, schema.contentReports.storyId))
    .leftJoin(schema.chapters, eq(schema.chapters.id, schema.contentReports.chapterId))
    .where(whereExpr)
    .get();
  const total = Number(totalRow?.cnt ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * pageSize;

  const rows = orm
    .select({
      report: schema.contentReports,
      storyTitle: schema.stories.title,
      chapterTitle: schema.chapters.title,
    })
    .from(schema.contentReports)
    .leftJoin(schema.stories, eq(schema.stories.id, schema.contentReports.storyId))
    .leftJoin(schema.chapters, eq(schema.chapters.id, schema.contentReports.chapterId))
    .where(whereExpr)
    .orderBy(
      sql`CASE ${schema.contentReports.status} WHEN 'open' THEN 0 WHEN 'in_review' THEN 1 ELSE 2 END`,
      desc(schema.contentReports.createdAt)
    )
    .limit(pageSize)
    .offset(offset)
    .all();

  return {
    items: rows.map((row) => ({
      id: row.report.id,
      storyId: row.report.storyId,
      storyTitle: row.storyTitle ?? null,
      chapterId: row.report.chapterId,
      chapterTitle: row.chapterTitle ?? null,
      reporterUserId: row.report.reporterUserId,
      reporterLabel: row.report.reporterLabel,
      reason: VALID_REPORT_REASONS.has(row.report.reason as ReportReason)
        ? (row.report.reason as ReportReason)
        : 'other',
      details: row.report.details ?? '',
      status: VALID_REPORT_STATUSES.has(row.report.status as ReportStatus)
        ? (row.report.status as ReportStatus)
        : 'open',
      adminNotes: row.report.adminNotes ?? '',
      resolvedBy: row.report.resolvedBy,
      resolvedAt: row.report.resolvedAt,
      createdAt: row.report.createdAt,
      updatedAt: row.report.updatedAt,
    })),
    total,
    page: safePage,
    pageSize,
    totalPages,
    openCount: getOpenReportsCount(),
  };
}

export function updateContentReport(
  reportId: string,
  patch: {
    status?: ReportStatus;
    adminNotes?: string;
    resolvedBy?: string | null;
    moderationAction?: 'none' | 'unpublish_chapter' | 'deactivate_story';
  }
): { report: ContentReportRecord; actionApplied: string } | null {
  return runInTransaction(() => {
    const current = orm
      .select()
      .from(schema.contentReports)
      .where(eq(schema.contentReports.id, reportId))
      .get();
    if (!current) return null;

    const ts = nowIso();
    let actionApplied = 'none';
    if (patch.moderationAction === 'unpublish_chapter' && current.chapterId) {
      orm
        .update(schema.chapters)
        .set({ isPublished: 0, updatedAt: ts })
        .where(eq(schema.chapters.id, current.chapterId))
        .run();
      touchStory(current.storyId);
      actionApplied = 'unpublish_chapter';
    } else if (patch.moderationAction === 'deactivate_story') {
      orm
        .update(schema.stories)
        .set({ status: 'inactive', isPublished: 0, updatedAt: ts })
        .where(eq(schema.stories.id, current.storyId))
        .run();
      actionApplied = 'deactivate_story';
    }

    const nextStatus: ReportStatus =
      patch.status ??
      (actionApplied !== 'none'
        ? 'resolved'
        : VALID_REPORT_STATUSES.has(current.status as ReportStatus)
        ? (current.status as ReportStatus)
        : 'open');
    const isTerminal = nextStatus === 'resolved' || nextStatus === 'dismissed';
    const nextNotes = patch.adminNotes !== undefined ? patch.adminNotes.trim() : current.adminNotes;

    orm
      .update(schema.contentReports)
      .set({
        status: nextStatus,
        adminNotes: nextNotes,
        resolvedBy: isTerminal ? patch.resolvedBy ?? current.resolvedBy : null,
        resolvedAt: isTerminal ? current.resolvedAt ?? ts : null,
        updatedAt: ts,
      })
      .where(eq(schema.contentReports.id, reportId))
      .run();

    const updated = orm
      .select({
        report: schema.contentReports,
        storyTitle: schema.stories.title,
        chapterTitle: schema.chapters.title,
      })
      .from(schema.contentReports)
      .leftJoin(schema.stories, eq(schema.stories.id, schema.contentReports.storyId))
      .leftJoin(schema.chapters, eq(schema.chapters.id, schema.contentReports.chapterId))
      .where(eq(schema.contentReports.id, reportId))
      .get()!;

    return {
      report: {
        id: updated.report.id,
        storyId: updated.report.storyId,
        storyTitle: updated.storyTitle ?? null,
        chapterId: updated.report.chapterId,
        chapterTitle: updated.chapterTitle ?? null,
        reporterUserId: updated.report.reporterUserId,
        reporterLabel: updated.report.reporterLabel,
        reason: VALID_REPORT_REASONS.has(updated.report.reason as ReportReason)
          ? (updated.report.reason as ReportReason)
          : 'other',
        details: updated.report.details ?? '',
        status: VALID_REPORT_STATUSES.has(updated.report.status as ReportStatus)
          ? (updated.report.status as ReportStatus)
          : 'open',
        adminNotes: updated.report.adminNotes ?? '',
        resolvedBy: updated.report.resolvedBy,
        resolvedAt: updated.report.resolvedAt,
        createdAt: updated.report.createdAt,
        updatedAt: updated.report.updatedAt,
      },
      actionApplied,
    };
  });
}

// ---------- Phase 1: Site-Wide Settings & Feature Flags ----------

const SITE_CONFIG_KEY = 'site_config';

function mergeSiteConfig(raw: Partial<SiteConfig> | null | undefined): SiteConfig {
  const banner = raw?.announcementBanner;
  const tone =
    banner?.tone === 'warning' || banner?.tone === 'success' || banner?.tone === 'info'
      ? banner.tone
      : DEFAULT_SITE_CONFIG.announcementBanner.tone;
  return {
    siteName:
      typeof raw?.siteName === 'string' && raw.siteName.trim()
        ? raw.siteName.trim().slice(0, 60)
        : DEFAULT_SITE_CONFIG.siteName,
    tagline:
      typeof raw?.tagline === 'string' && raw.tagline.trim()
        ? raw.tagline.trim().slice(0, 160)
        : DEFAULT_SITE_CONFIG.tagline,
    announcementBanner: {
      enabled: Boolean(banner?.enabled),
      text: typeof banner?.text === 'string' ? banner.text.trim().slice(0, 280) : '',
      tone,
    },
    featuredCount: Math.min(
      8,
      Math.max(1, Math.round(Number(raw?.featuredCount ?? DEFAULT_SITE_CONFIG.featuredCount)))
    ),
    rotationSeconds: Math.min(
      30,
      Math.max(5, Math.round(Number(raw?.rotationSeconds ?? DEFAULT_SITE_CONFIG.rotationSeconds)))
    ),
    allowReaderSignup:
      typeof raw?.allowReaderSignup === 'boolean'
        ? raw.allowReaderSignup
        : DEFAULT_SITE_CONFIG.allowReaderSignup,
    maintenanceMode: Boolean(raw?.maintenanceMode),
    maintenanceMessage:
      typeof raw?.maintenanceMessage === 'string' && raw.maintenanceMessage.trim()
        ? raw.maintenanceMessage.trim().slice(0, 320)
        : DEFAULT_SITE_CONFIG.maintenanceMessage,
    enableComments:
      typeof raw?.enableComments === 'boolean'
        ? raw.enableComments
        : DEFAULT_SITE_CONFIG.enableComments,
    enableTranslation:
      typeof raw?.enableTranslation === 'boolean'
        ? raw.enableTranslation
        : DEFAULT_SITE_CONFIG.enableTranslation,
    enableReports:
      typeof raw?.enableReports === 'boolean'
        ? raw.enableReports
        : DEFAULT_SITE_CONFIG.enableReports,
    enableFollows:
      typeof raw?.enableFollows === 'boolean'
        ? raw.enableFollows
        : DEFAULT_SITE_CONFIG.enableFollows,
    enableAiTools:
      typeof raw?.enableAiTools === 'boolean'
        ? raw.enableAiTools
        : DEFAULT_SITE_CONFIG.enableAiTools,
  };
}

export function getSiteConfig(): SiteConfig {
  const row = orm
    .select({
      valueJson: schema.siteSettings.valueJson,
      updatedAt: schema.siteSettings.updatedAt,
    })
    .from(schema.siteSettings)
    .where(eq(schema.siteSettings.key, SITE_CONFIG_KEY))
    .get();
  if (!row) return { ...DEFAULT_SITE_CONFIG };
  try {
    const parsed = JSON.parse(row.valueJson) as Partial<SiteConfig>;
    return { ...mergeSiteConfig(parsed), updatedAt: row.updatedAt };
  } catch {
    return { ...DEFAULT_SITE_CONFIG };
  }
}

export function updateSiteConfig(
  patch: Partial<SiteConfig>,
  updatedBy: string | null
): SiteConfig {
  const current = getSiteConfig();
  const next = mergeSiteConfig({
    ...current,
    ...patch,
    announcementBanner: {
      ...current.announcementBanner,
      ...(patch.announcementBanner ?? {}),
    },
  });
  const ts = nowIso();
  orm
    .insert(schema.siteSettings)
    .values({
      key: SITE_CONFIG_KEY,
      valueJson: JSON.stringify(next),
      updatedBy,
      updatedAt: ts,
    })
    .onConflictDoUpdate({
      target: schema.siteSettings.key,
      set: {
        valueJson: JSON.stringify(next),
        updatedBy,
        updatedAt: ts,
      },
    })
    .run();
  return { ...next, updatedAt: ts };
}

// ---------- Phase 1: Promo Codes, Trials & Gifts ----------

interface PromoCodeRow {
  id: string;
  code: string;
  discount_type: string;
  value: number;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  active: number;
  notes: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

const VALID_PROMO_TYPES = new Set<PromoDiscountType>([
  'percent',
  'fixed_cents',
  'trial_days',
  'gift_months',
]);

function mapPromoCode(row: PromoCodeRow): PromoCodeRecord {
  const discountType = VALID_PROMO_TYPES.has(row.discount_type as PromoDiscountType)
    ? (row.discount_type as PromoDiscountType)
    : 'percent';
  return {
    id: row.id,
    code: row.code,
    discountType,
    value: Number(row.value),
    maxUses: row.max_uses === null ? null : Number(row.max_uses),
    usedCount: Number(row.used_count),
    expiresAt: row.expires_at,
    active: Boolean(row.active),
    notes: row.notes ?? '',
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDrizzlePromoCode(row: typeof schema.promoCodes.$inferSelect): PromoCodeRecord {
  const discountType = VALID_PROMO_TYPES.has(row.discountType as PromoDiscountType)
    ? (row.discountType as PromoDiscountType)
    : 'percent';
  return {
    id: row.id,
    code: row.code,
    discountType,
    value: Number(row.value),
    maxUses: row.maxUses === null ? null : Number(row.maxUses),
    usedCount: Number(row.usedCount),
    expiresAt: row.expiresAt,
    active: Boolean(row.active),
    notes: row.notes ?? '',
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listPromoCodes(): PromoCodeRecord[] {
  const rows = orm
    .select()
    .from(schema.promoCodes)
    .orderBy(desc(schema.promoCodes.createdAt))
    .all();
  return rows.map(mapDrizzlePromoCode);
}

export function createPromoCode(input: {
  code: string;
  discountType: PromoDiscountType;
  value: number;
  maxUses?: number | null;
  expiresAt?: string | null;
  active?: boolean;
  notes?: string;
  createdBy?: string | null;
}): PromoCodeRecord {
  const id = `promo_${crypto.randomUUID().slice(0, 12)}`;
  const normalizedCode = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const ts = nowIso();
  orm
    .insert(schema.promoCodes)
    .values({
      id,
      code: normalizedCode,
      discountType: input.discountType,
      value: Math.max(1, Math.round(input.value)),
      maxUses: input.maxUses && input.maxUses > 0 ? Math.round(input.maxUses) : null,
      usedCount: 0,
      expiresAt: input.expiresAt?.trim() ? input.expiresAt.trim() : null,
      active: input.active === false ? 0 : 1,
      notes: (input.notes ?? '').trim(),
      createdBy: input.createdBy ?? null,
      createdAt: ts,
      updatedAt: ts,
    })
    .run();
  const row = orm
    .select()
    .from(schema.promoCodes)
    .where(eq(schema.promoCodes.id, id))
    .get()!;
  return mapDrizzlePromoCode(row);
}

export function updatePromoCode(
  promoId: string,
  patch: {
    active?: boolean;
    maxUses?: number | null;
    expiresAt?: string | null;
    notes?: string;
  }
): PromoCodeRecord | null {
  const current = orm
    .select()
    .from(schema.promoCodes)
    .where(eq(schema.promoCodes.id, promoId))
    .get();
  if (!current) return null;
  const ts = nowIso();
  orm
    .update(schema.promoCodes)
    .set({
      active: patch.active !== undefined ? (patch.active ? 1 : 0) : current.active,
      maxUses:
        patch.maxUses !== undefined
          ? patch.maxUses && patch.maxUses > 0
            ? Math.round(patch.maxUses)
            : null
          : current.maxUses,
      expiresAt:
        patch.expiresAt !== undefined
          ? patch.expiresAt && patch.expiresAt.trim()
            ? patch.expiresAt.trim()
            : null
          : current.expiresAt,
      notes: patch.notes !== undefined ? patch.notes.trim() : current.notes,
      updatedAt: ts,
    })
    .where(eq(schema.promoCodes.id, promoId))
    .run();
  const row = orm
    .select()
    .from(schema.promoCodes)
    .where(eq(schema.promoCodes.id, promoId))
    .get()!;
  return mapDrizzlePromoCode(row);
}

export function deletePromoCode(promoId: string): boolean {
  const res = orm
    .delete(schema.promoCodes)
    .where(eq(schema.promoCodes.id, promoId))
    .run();
  return Number(res.changes ?? 0) > 0;
}

function validatePromoCodeInternal(
  rawCode: string,
  plan: SubscriptionPlan,
  userId?: string | null
): {
  valid: boolean;
  error?: string;
  promoId?: string;
  result: PromoValidationResult;
} {
  const plans = getBillingPlans();
  const originalAmountCents =
    plan === 'yearly' ? plans.yearlyPriceCents : plans.monthlyPriceCents;
  const normalizedCode = rawCode.trim().toUpperCase();
  const emptyResult: PromoValidationResult = {
    valid: false,
    code: normalizedCode,
    discountType: 'percent',
    value: 0,
    originalAmountCents,
    discountCents: 0,
    finalAmountCents: originalAmountCents,
    bonusDays: 0,
    summary: '',
  };

  if (!normalizedCode) {
    return { valid: false, error: 'Enter a promo code.', result: emptyResult };
  }
  const row = orm
    .select()
    .from(schema.promoCodes)
    .where(sql`UPPER(${schema.promoCodes.code}) = ${normalizedCode}`)
    .get();
  if (!row) {
    return { valid: false, error: 'Promo code not found.', result: emptyResult };
  }
  if (!row.active) {
    return { valid: false, error: 'This promo code is no longer active.', result: emptyResult };
  }
  if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) {
    return { valid: false, error: 'This promo code has expired.', result: emptyResult };
  }
  if (row.maxUses !== null && row.usedCount >= row.maxUses) {
    return {
      valid: false,
      error: 'This promo code has reached its redemption limit.',
      result: emptyResult,
    };
  }
  if (userId) {
    const already = orm
      .select({ id: schema.promoRedemptions.id })
      .from(schema.promoRedemptions)
      .where(
        and(
          eq(schema.promoRedemptions.promoId, row.id),
          eq(schema.promoRedemptions.userId, userId)
        )
      )
      .limit(1)
      .get();
    if (already) {
      return {
        valid: false,
        error: 'You have already redeemed this promo code.',
        result: emptyResult,
      };
    }
  }

  const promo = mapDrizzlePromoCode(row);
  let discountCents = 0;
  let finalAmountCents = originalAmountCents;
  let bonusDays = 0;
  let summary = '';

  if (promo.discountType === 'percent') {
    const pct = Math.min(100, Math.max(1, promo.value));
    discountCents = Math.round((originalAmountCents * pct) / 100);
    finalAmountCents = Math.max(0, originalAmountCents - discountCents);
    summary = `${pct}% off applied`;
  } else if (promo.discountType === 'fixed_cents') {
    discountCents = Math.min(originalAmountCents, Math.max(1, promo.value));
    finalAmountCents = Math.max(0, originalAmountCents - discountCents);
    summary = `${(discountCents / 100).toFixed(2)} ${plans.currency} off applied`;
  } else if (promo.discountType === 'trial_days') {
    bonusDays = Math.max(1, promo.value);
    discountCents = originalAmountCents;
    finalAmountCents = 0;
    summary = `${bonusDays}-day free trial`;
  } else if (promo.discountType === 'gift_months') {
    bonusDays = Math.max(1, promo.value) * 30;
    discountCents = originalAmountCents;
    finalAmountCents = 0;
    summary = `${promo.value} free ${promo.value === 1 ? 'month' : 'months'} gift`;
  }

  return {
    valid: true,
    promoId: promo.id,
    result: {
      valid: true,
      code: promo.code,
      discountType: promo.discountType,
      value: promo.value,
      originalAmountCents,
      discountCents,
      finalAmountCents,
      bonusDays,
      summary,
    },
  };
}

export function validatePromoCode(
  rawCode: string,
  plan: SubscriptionPlan,
  userId?: string | null
): { valid: boolean; error?: string; result: PromoValidationResult } {
  const checked = validatePromoCodeInternal(rawCode, plan, userId);
  return { valid: checked.valid, error: checked.error, result: checked.result };
}

// ---------- Phase 2: Reader Experience & Retention (Drizzle ORM) ----------

export function getCachedChapterTranslation(
  chapterId: string,
  targetLang: string,
  contentHash: string
): { translatedTitle: string; translatedContent: string; provider: string } | null {
  const row = orm
    .select({
      translatedTitle: schema.chapterTranslations.translatedTitle,
      translatedContent: schema.chapterTranslations.translatedContent,
      provider: schema.chapterTranslations.provider,
    })
    .from(schema.chapterTranslations)
    .where(
      and(
        eq(schema.chapterTranslations.chapterId, chapterId),
        eq(schema.chapterTranslations.targetLang, targetLang),
        eq(schema.chapterTranslations.contentHash, contentHash)
      )
    )
    .limit(1)
    .get();
  return row ?? null;
}

export function saveCachedChapterTranslation(input: {
  chapterId: string;
  targetLang: string;
  contentHash: string;
  translatedTitle: string;
  translatedContent: string;
  provider?: string;
}): void {
  const id = `tr_${crypto.randomBytes(10).toString('hex')}`;
  const createdAt = nowIso();
  orm
    .insert(schema.chapterTranslations)
    .values({
      id,
      chapterId: input.chapterId,
      targetLang: input.targetLang,
      contentHash: input.contentHash,
      translatedTitle: input.translatedTitle,
      translatedContent: input.translatedContent,
      provider: input.provider ?? 'server_ai',
      createdAt,
    })
    .onConflictDoNothing()
    .run();
}

export function listUserBookshelves(userId: string): BookshelfEntry[] {
  const rows = orm
    .select({
      storyId: schema.userBookshelves.storyId,
      shelf: schema.userBookshelves.shelf,
      createdAt: schema.userBookshelves.createdAt,
      storyTitle: schema.stories.title,
      authorName: schema.stories.authorName,
      coverImage: schema.stories.coverImage,
      genre: schema.stories.genre,
      language: schema.stories.language,
      accessTier: schema.stories.accessTier,
    })
    .from(schema.userBookshelves)
    .innerJoin(schema.stories, eq(schema.userBookshelves.storyId, schema.stories.id))
    .where(eq(schema.userBookshelves.userId, userId))
    .orderBy(desc(schema.userBookshelves.createdAt))
    .all();

  return rows.map((r) => ({
    storyId: r.storyId,
    shelf: r.shelf as BookshelfType,
    storyTitle: r.storyTitle,
    authorName: r.authorName,
    coverImage: r.coverImage,
    genre: r.genre,
    language: r.language,
    accessTier: (r.accessTier as AccessTier) || 'free',
    createdAt: r.createdAt,
  }));
}

export function getUserStoryShelf(userId: string, storyId: string): BookshelfType | null {
  const row = orm
    .select({ shelf: schema.userBookshelves.shelf })
    .from(schema.userBookshelves)
    .where(
      and(
        eq(schema.userBookshelves.userId, userId),
        eq(schema.userBookshelves.storyId, storyId)
      )
    )
    .limit(1)
    .get();
  return row ? (row.shelf as BookshelfType) : null;
}

export function setUserStoryShelf(
  userId: string,
  storyId: string,
  shelf: BookshelfType | null
): BookshelfType | null {
  if (!shelf) {
    orm
      .delete(schema.userBookshelves)
      .where(
        and(
          eq(schema.userBookshelves.userId, userId),
          eq(schema.userBookshelves.storyId, storyId)
        )
      )
      .run();
    return null;
  }

  const ts = nowIso();
  orm
    .insert(schema.userBookshelves)
    .values({ userId, storyId, shelf, createdAt: ts })
    .onConflictDoUpdate({
      target: [schema.userBookshelves.userId, schema.userBookshelves.storyId],
      set: { shelf, createdAt: ts },
    })
    .run();
  return shelf;
}

export function listUserBookmarks(userId: string, chapterId?: string): UserBookmark[] {
  const whereClause = chapterId
    ? and(
        eq(schema.userBookmarks.userId, userId),
        eq(schema.userBookmarks.chapterId, chapterId)
      )
    : eq(schema.userBookmarks.userId, userId);

  const rows = orm
    .select({
      id: schema.userBookmarks.id,
      storyId: schema.userBookmarks.storyId,
      storyTitle: schema.stories.title,
      chapterId: schema.userBookmarks.chapterId,
      chapterTitle: schema.chapters.title,
      chapterOrder: schema.chapters.chapterOrder,
      paragraphIndex: schema.userBookmarks.paragraphIndex,
      snippet: schema.userBookmarks.snippet,
      note: schema.userBookmarks.note,
      createdAt: schema.userBookmarks.createdAt,
    })
    .from(schema.userBookmarks)
    .innerJoin(schema.stories, eq(schema.userBookmarks.storyId, schema.stories.id))
    .innerJoin(schema.chapters, eq(schema.userBookmarks.chapterId, schema.chapters.id))
    .where(whereClause)
    .orderBy(desc(schema.userBookmarks.createdAt))
    .all();

  return rows.map((r) => ({ ...r }));
}

export function createUserBookmark(input: {
  userId: string;
  storyId: string;
  chapterId: string;
  paragraphIndex: number;
  snippet: string;
  note: string;
}): UserBookmark {
  const id = `bm_${crypto.randomBytes(10).toString('hex')}`;
  const createdAt = nowIso();
  orm
    .insert(schema.userBookmarks)
    .values({
      id,
      userId: input.userId,
      storyId: input.storyId,
      chapterId: input.chapterId,
      paragraphIndex: input.paragraphIndex,
      snippet: input.snippet,
      note: input.note,
      createdAt,
    })
    .run();

  const row = orm
    .select({
      storyTitle: schema.stories.title,
      chapterTitle: schema.chapters.title,
      chapterOrder: schema.chapters.chapterOrder,
    })
    .from(schema.chapters)
    .innerJoin(schema.stories, eq(schema.chapters.storyId, schema.stories.id))
    .where(eq(schema.chapters.id, input.chapterId))
    .limit(1)
    .get();

  return {
    id,
    storyId: input.storyId,
    storyTitle: row?.storyTitle ?? '',
    chapterId: input.chapterId,
    chapterTitle: row?.chapterTitle ?? '',
    chapterOrder: row?.chapterOrder ?? 1,
    paragraphIndex: input.paragraphIndex,
    snippet: input.snippet,
    note: input.note,
    createdAt,
  };
}

export function deleteUserBookmark(userId: string, bookmarkId: string): boolean {
  const existing = orm
    .select({ id: schema.userBookmarks.id })
    .from(schema.userBookmarks)
    .where(
      and(
        eq(schema.userBookmarks.id, bookmarkId),
        eq(schema.userBookmarks.userId, userId)
      )
    )
    .limit(1)
    .get();
  if (!existing) return false;
  orm
    .delete(schema.userBookmarks)
    .where(
      and(
        eq(schema.userBookmarks.id, bookmarkId),
        eq(schema.userBookmarks.userId, userId)
      )
    )
    .run();
  return true;
}

export function listUserHighlights(userId: string, chapterId?: string): UserHighlight[] {
  const whereClause = chapterId
    ? and(
        eq(schema.userHighlights.userId, userId),
        eq(schema.userHighlights.chapterId, chapterId)
      )
    : eq(schema.userHighlights.userId, userId);

  const rows = orm
    .select({
      id: schema.userHighlights.id,
      storyId: schema.userHighlights.storyId,
      storyTitle: schema.stories.title,
      chapterId: schema.userHighlights.chapterId,
      chapterTitle: schema.chapters.title,
      chapterOrder: schema.chapters.chapterOrder,
      startOffset: schema.userHighlights.startOffset,
      endOffset: schema.userHighlights.endOffset,
      text: schema.userHighlights.text,
      color: schema.userHighlights.color,
      note: schema.userHighlights.note,
      createdAt: schema.userHighlights.createdAt,
    })
    .from(schema.userHighlights)
    .innerJoin(schema.stories, eq(schema.userHighlights.storyId, schema.stories.id))
    .innerJoin(schema.chapters, eq(schema.userHighlights.chapterId, schema.chapters.id))
    .where(whereClause)
    .orderBy(desc(schema.userHighlights.createdAt))
    .all();

  return rows.map((r) => ({
    ...r,
    color: (r.color as HighlightColor) || 'amber',
  }));
}

export function createUserHighlight(input: {
  userId: string;
  storyId: string;
  chapterId: string;
  startOffset: number;
  endOffset: number;
  text: string;
  color: HighlightColor;
  note: string;
}): UserHighlight {
  const id = `hl_${crypto.randomBytes(10).toString('hex')}`;
  const createdAt = nowIso();
  orm
    .insert(schema.userHighlights)
    .values({
      id,
      userId: input.userId,
      storyId: input.storyId,
      chapterId: input.chapterId,
      startOffset: input.startOffset,
      endOffset: input.endOffset,
      text: input.text,
      color: input.color,
      note: input.note,
      createdAt,
    })
    .run();

  const row = orm
    .select({
      storyTitle: schema.stories.title,
      chapterTitle: schema.chapters.title,
      chapterOrder: schema.chapters.chapterOrder,
    })
    .from(schema.chapters)
    .innerJoin(schema.stories, eq(schema.chapters.storyId, schema.stories.id))
    .where(eq(schema.chapters.id, input.chapterId))
    .limit(1)
    .get();

  return {
    id,
    storyId: input.storyId,
    storyTitle: row?.storyTitle ?? '',
    chapterId: input.chapterId,
    chapterTitle: row?.chapterTitle ?? '',
    chapterOrder: row?.chapterOrder ?? 1,
    startOffset: input.startOffset,
    endOffset: input.endOffset,
    text: input.text,
    color: input.color,
    note: input.note,
    createdAt,
  };
}

export function deleteUserHighlight(userId: string, highlightId: string): boolean {
  const existing = orm
    .select({ id: schema.userHighlights.id })
    .from(schema.userHighlights)
    .where(
      and(
        eq(schema.userHighlights.id, highlightId),
        eq(schema.userHighlights.userId, userId)
      )
    )
    .limit(1)
    .get();
  if (!existing) return false;
  orm
    .delete(schema.userHighlights)
    .where(
      and(
        eq(schema.userHighlights.id, highlightId),
        eq(schema.userHighlights.userId, userId)
      )
    )
    .run();
  return true;
}

export function listChapterComments(chapterId: string): ChapterComment[] {
  const rows = orm
    .select({
      id: schema.chapterComments.id,
      storyId: schema.chapterComments.storyId,
      chapterId: schema.chapterComments.chapterId,
      userId: schema.chapterComments.userId,
      parentId: schema.chapterComments.parentId,
      body: schema.chapterComments.body,
      status: schema.chapterComments.status,
      createdAt: schema.chapterComments.createdAt,
      updatedAt: schema.chapterComments.updatedAt,
      displayName: schema.users.displayName,
      email: schema.users.email,
      role: schema.users.role,
      storyOwnerId: schema.stories.ownerId,
    })
    .from(schema.chapterComments)
    .innerJoin(schema.users, eq(schema.chapterComments.userId, schema.users.id))
    .innerJoin(schema.stories, eq(schema.chapterComments.storyId, schema.stories.id))
    .where(
      and(
        eq(schema.chapterComments.chapterId, chapterId),
        eq(schema.chapterComments.status, 'visible')
      )
    )
    .orderBy(asc(schema.chapterComments.createdAt))
    .all();

  return rows.map((r) => {
    const fallbackName = r.email ? r.email.split('@')[0] : 'Reader';
    return {
      id: r.id,
      storyId: r.storyId,
      chapterId: r.chapterId,
      userId: r.userId,
      authorName: r.displayName?.trim() || fallbackName,
      authorRole: (r.role as UserRole) || 'reader',
      isStoryAuthor: Boolean(r.storyOwnerId && r.storyOwnerId === r.userId),
      parentId: r.parentId,
      body: r.body,
      status: r.status as CommentStatus,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  });
}

export function getChapterCommentById(commentId: string): {
  id: string;
  storyId: string;
  chapterId: string;
  userId: string;
  parentId: string | null;
  body: string;
  status: CommentStatus;
  storyOwnerId: string | null;
} | null {
  const row = orm
    .select({
      id: schema.chapterComments.id,
      storyId: schema.chapterComments.storyId,
      chapterId: schema.chapterComments.chapterId,
      userId: schema.chapterComments.userId,
      parentId: schema.chapterComments.parentId,
      body: schema.chapterComments.body,
      status: schema.chapterComments.status,
      storyOwnerId: schema.stories.ownerId,
    })
    .from(schema.chapterComments)
    .innerJoin(schema.stories, eq(schema.chapterComments.storyId, schema.stories.id))
    .where(eq(schema.chapterComments.id, commentId))
    .limit(1)
    .get();
  if (!row) return null;
  return { ...row, status: row.status as CommentStatus };
}

export function createChapterComment(input: {
  storyId: string;
  chapterId: string;
  userId: string;
  parentId?: string | null;
  body: string;
}): ChapterComment {
  const id = `cm_${crypto.randomBytes(10).toString('hex')}`;
  const ts = nowIso();
  orm
    .insert(schema.chapterComments)
    .values({
      id,
      storyId: input.storyId,
      chapterId: input.chapterId,
      userId: input.userId,
      parentId: input.parentId ?? null,
      body: input.body,
      status: 'visible',
      createdAt: ts,
      updatedAt: ts,
    })
    .run();

  const userRow = orm
    .select({
      displayName: schema.users.displayName,
      email: schema.users.email,
      role: schema.users.role,
    })
    .from(schema.users)
    .where(eq(schema.users.id, input.userId))
    .limit(1)
    .get();
  const storyRow = orm
    .select({ ownerId: schema.stories.ownerId })
    .from(schema.stories)
    .where(eq(schema.stories.id, input.storyId))
    .limit(1)
    .get();

  const fallbackName = userRow?.email ? userRow.email.split('@')[0] : 'Reader';
  return {
    id,
    storyId: input.storyId,
    chapterId: input.chapterId,
    userId: input.userId,
    authorName: userRow?.displayName?.trim() || fallbackName,
    authorRole: (userRow?.role as UserRole) || 'reader',
    isStoryAuthor: Boolean(storyRow?.ownerId && storyRow.ownerId === input.userId),
    parentId: input.parentId ?? null,
    body: input.body,
    status: 'visible',
    createdAt: ts,
    updatedAt: ts,
  };
}

export function deleteChapterComment(commentId: string): boolean {
  const existing = orm
    .select({ id: schema.chapterComments.id })
    .from(schema.chapterComments)
    .where(eq(schema.chapterComments.id, commentId))
    .limit(1)
    .get();
  if (!existing) return false;

  const hasReplies = orm
    .select({ id: schema.chapterComments.id })
    .from(schema.chapterComments)
    .where(eq(schema.chapterComments.parentId, commentId))
    .limit(1)
    .get();

  if (hasReplies) {
    orm
      .update(schema.chapterComments)
      .set({ status: 'deleted', updatedAt: nowIso() })
      .where(eq(schema.chapterComments.id, commentId))
      .run();
  } else {
    orm
      .delete(schema.chapterComments)
      .where(eq(schema.chapterComments.id, commentId))
      .run();
  }
  return true;
}

function utcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function recordReadingActivity(
  userId: string,
  wordsDelta: number,
  chaptersDelta = 1,
  dateKey?: string
): void {
  const activityDate = dateKey ?? utcDateKey();
  const safeWords = Math.max(0, Math.round(wordsDelta));
  const safeChapters = Math.max(0, Math.round(chaptersDelta));
  const safeMinutes = Math.max(0, Math.round(safeWords / 220));

  orm
    .insert(schema.readingActivityDays)
    .values({
      userId,
      activityDate,
      chaptersRead: safeChapters,
      wordsRead: safeWords,
      minutesEstimated: safeMinutes,
    })
    .onConflictDoUpdate({
      target: [schema.readingActivityDays.userId, schema.readingActivityDays.activityDate],
      set: {
        chaptersRead: sql`${schema.readingActivityDays.chaptersRead} + ${safeChapters}`,
        wordsRead: sql`${schema.readingActivityDays.wordsRead} + ${safeWords}`,
        minutesEstimated: sql`${schema.readingActivityDays.minutesEstimated} + ${safeMinutes}`,
      },
    })
    .run();
}

export function setUserMonthlyGoal(userId: string, goal: number): number {
  const safeGoal = Math.max(1, Math.min(300, Math.round(goal)));
  const key = `reading_goal:${userId}`;
  const updatedAt = nowIso();
  orm
    .insert(schema.appSettings)
    .values({ key, value: String(safeGoal), updatedAt })
    .onConflictDoUpdate({
      target: schema.appSettings.key,
      set: { value: String(safeGoal), updatedAt },
    })
    .run();
  return safeGoal;
}

function getUserMonthlyGoal(userId: string): number {
  const row = orm
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, `reading_goal:${userId}`))
    .limit(1)
    .get();
  const parsed = row ? Number.parseInt(row.value, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10;
}

export function getUserReadingStats(userId: string): ReadingStats {
  const days = orm
    .select({
      activityDate: schema.readingActivityDays.activityDate,
      chaptersRead: schema.readingActivityDays.chaptersRead,
      wordsRead: schema.readingActivityDays.wordsRead,
      minutesEstimated: schema.readingActivityDays.minutesEstimated,
    })
    .from(schema.readingActivityDays)
    .where(eq(schema.readingActivityDays.userId, userId))
    .orderBy(asc(schema.readingActivityDays.activityDate))
    .all();

  const activeDates = days.filter((d) => d.chaptersRead > 0).map((d) => d.activityDate);
  const activeSet = new Set(activeDates);

  let longestStreak = 0;
  let running = 0;
  let prevDayMs: number | null = null;
  for (const dateStr of activeDates) {
    const ms = Date.parse(`${dateStr}T00:00:00Z`);
    if (prevDayMs !== null && ms - prevDayMs === 86_400_000) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevDayMs = ms;
  }

  let currentStreak = 0;
  const today = new Date();
  const todayKey = utcDateKey(today);
  const yesterday = new Date(today.getTime() - 86_400_000);
  const yesterdayKey = utcDateKey(yesterday);

  let cursorMs: number | null = null;
  if (activeSet.has(todayKey)) {
    cursorMs = Date.parse(`${todayKey}T00:00:00Z`);
  } else if (activeSet.has(yesterdayKey)) {
    cursorMs = Date.parse(`${yesterdayKey}T00:00:00Z`);
  }
  while (cursorMs !== null) {
    const key = new Date(cursorMs).toISOString().slice(0, 10);
    if (!activeSet.has(key)) break;
    currentStreak += 1;
    cursorMs -= 86_400_000;
  }

  const currentMonthPrefix = todayKey.slice(0, 7);
  const monthlyChaptersRead = days
    .filter((d) => d.activityDate.startsWith(currentMonthPrefix))
    .reduce((sum, d) => sum + d.chaptersRead, 0);

  const totalChaptersRead = days.reduce((sum, d) => sum + d.chaptersRead, 0);
  const totalWordsRead = days.reduce((sum, d) => sum + d.wordsRead, 0);
  const totalMinutesEstimated = days.reduce((sum, d) => sum + d.minutesEstimated, 0);

  // Derive top genres/languages from stories the user has read chapters of
  const readRows = orm
    .select({
      genre: schema.stories.genre,
      language: schema.stories.language,
    })
    .from(schema.userChapterReads)
    .innerJoin(schema.stories, eq(schema.userChapterReads.storyId, schema.stories.id))
    .where(eq(schema.userChapterReads.userId, userId))
    .all();

  const genreCounts = new Map<string, number>();
  const langCounts = new Map<string, number>();
  for (const r of readRows) {
    const g = r.genre?.trim();
    if (g) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
    const l = r.language?.trim();
    if (l) langCounts.set(l, (langCounts.get(l) ?? 0) + 1);
  }

  const topGenres = Array.from(genreCounts.entries())
    .map(([label, cnt]) => ({ label, count: cnt }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  const topLanguages = Array.from(langCounts.entries())
    .map(([label, cnt]) => ({ label, count: cnt }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  const recentDays = days.slice(-14).map((d) => ({
    date: d.activityDate,
    chaptersRead: d.chaptersRead,
    wordsRead: d.wordsRead,
  }));

  return {
    currentStreak,
    longestStreak,
    monthlyChaptersRead,
    totalChaptersRead,
    totalWordsRead,
    totalMinutesEstimated,
    monthlyGoal: getUserMonthlyGoal(userId),
    topGenres,
    topLanguages,
    recentDays,
  };
}

// ---------- Phase 3: Author & Creator Tools (Drizzle ORM) ----------

export function recordChapterReadEvent(
  storyId: string,
  chapterId: string,
  userKey: string,
  scrollPct: number,
  completed = false
): void {
  const safePct = Math.max(0, Math.min(100, Math.round(scrollPct)));
  const safeCompleted = completed || safePct >= 95 ? 1 : 0;
  const ts = nowIso();
  orm
    .insert(schema.chapterReadEvents)
    .values({
      storyId,
      chapterId,
      userKey,
      maxScrollPct: safePct,
      completed: safeCompleted,
      updatedAt: ts,
    })
    .onConflictDoUpdate({
      target: [schema.chapterReadEvents.chapterId, schema.chapterReadEvents.userKey],
      set: {
        maxScrollPct: sql`MAX(${schema.chapterReadEvents.maxScrollPct}, ${safePct})`,
        completed: sql`MAX(${schema.chapterReadEvents.completed}, ${safeCompleted})`,
        updatedAt: ts,
      },
    })
    .run();
}

export function getStoryCollaboratorRole(
  storyId: string,
  userId: string
): CollaboratorRole | null {
  const row = orm
    .select({ role: schema.storyCollaborators.role })
    .from(schema.storyCollaborators)
    .where(
      and(
        eq(schema.storyCollaborators.storyId, storyId),
        eq(schema.storyCollaborators.userId, userId)
      )
    )
    .limit(1)
    .get();
  return row ? (row.role as CollaboratorRole) : null;
}

export function listCollaboratorStoryIds(userId: string): string[] {
  const rows = orm
    .select({ storyId: schema.storyCollaborators.storyId })
    .from(schema.storyCollaborators)
    .where(eq(schema.storyCollaborators.userId, userId))
    .all();
  return rows.map((r) => r.storyId);
}

export function listStoryCollaborators(storyId: string): StoryCollaboratorRecord[] {
  const rows = orm
    .select({
      storyId: schema.storyCollaborators.storyId,
      userId: schema.storyCollaborators.userId,
      role: schema.storyCollaborators.role,
      invitedBy: schema.storyCollaborators.invitedBy,
      createdAt: schema.storyCollaborators.createdAt,
      displayName: schema.users.displayName,
      email: schema.users.email,
      username: schema.users.username,
    })
    .from(schema.storyCollaborators)
    .innerJoin(schema.users, eq(schema.storyCollaborators.userId, schema.users.id))
    .where(eq(schema.storyCollaborators.storyId, storyId))
    .orderBy(asc(schema.storyCollaborators.createdAt))
    .all();

  return rows.map((r) => ({
    storyId: r.storyId,
    userId: r.userId,
    role: r.role as CollaboratorRole,
    displayName: r.displayName?.trim() || r.username || r.email?.split('@')[0] || 'Collaborator',
    email: r.email,
    username: r.username,
    invitedBy: r.invitedBy,
    createdAt: r.createdAt,
  }));
}

export function findUserByIdentifier(identifier: string): { id: string; displayName: string; email: string | null; username: string | null } | null {
  const trimmed = identifier.trim().toLowerCase();
  if (!trimmed) return null;
  const row = orm
    .select({
      id: schema.users.id,
      displayName: schema.users.displayName,
      email: schema.users.email,
      username: schema.users.username,
    })
    .from(schema.users)
    .where(
      or(
        sql`LOWER(${schema.users.email}) = ${trimmed}`,
        sql`LOWER(${schema.users.username}) = ${trimmed}`
      )
    )
    .limit(1)
    .get();
  return row ?? null;
}

export function addStoryCollaborator(input: {
  storyId: string;
  userId: string;
  role: CollaboratorRole;
  invitedBy: string;
}): StoryCollaboratorRecord | null {
  const ts = nowIso();
  orm
    .insert(schema.storyCollaborators)
    .values({
      storyId: input.storyId,
      userId: input.userId,
      role: input.role,
      invitedBy: input.invitedBy,
      createdAt: ts,
    })
    .onConflictDoUpdate({
      target: [schema.storyCollaborators.storyId, schema.storyCollaborators.userId],
      set: { role: input.role },
    })
    .run();

  return (
    listStoryCollaborators(input.storyId).find((c) => c.userId === input.userId) ?? null
  );
}

export function removeStoryCollaborator(storyId: string, userId: string): boolean {
  const existing = orm
    .select({ userId: schema.storyCollaborators.userId })
    .from(schema.storyCollaborators)
    .where(
      and(
        eq(schema.storyCollaborators.storyId, storyId),
        eq(schema.storyCollaborators.userId, userId)
      )
    )
    .limit(1)
    .get();
  if (!existing) return false;
  orm
    .delete(schema.storyCollaborators)
    .where(
      and(
        eq(schema.storyCollaborators.storyId, storyId),
        eq(schema.storyCollaborators.userId, userId)
      )
    )
    .run();
  return true;
}

export function createNotification(input: {
  userId: string;
  type: string;
  title: string;
  body: string;
  linkPath: string;
}): NotificationRecord {
  const id = `nt_${crypto.randomBytes(10).toString('hex')}`;
  const createdAt = nowIso();
  orm
    .insert(schema.notifications)
    .values({
      id,
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      linkPath: input.linkPath,
      isRead: 0,
      createdAt,
    })
    .run();

  return {
    id,
    userId: input.userId,
    type: input.type,
    title: input.title,
    body: input.body,
    linkPath: input.linkPath,
    isRead: false,
    createdAt,
  };
}

export function listUserNotifications(userId: string, limit = 30): {
  items: NotificationRecord[];
  unreadCount: number;
} {
  const rows = orm
    .select()
    .from(schema.notifications)
    .where(eq(schema.notifications.userId, userId))
    .orderBy(desc(schema.notifications.createdAt))
    .limit(Math.max(1, Math.min(100, limit)))
    .all();

  const unreadRow = orm
    .select({ cnt: count() })
    .from(schema.notifications)
    .where(
      and(eq(schema.notifications.userId, userId), eq(schema.notifications.isRead, 0))
    )
    .get();

  return {
    items: rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      type: r.type,
      title: r.title,
      body: r.body,
      linkPath: r.linkPath,
      isRead: r.isRead === 1,
      createdAt: r.createdAt,
    })),
    unreadCount: Number(unreadRow?.cnt ?? 0),
  };
}

export function markNotificationRead(userId: string, notificationId: string): boolean {
  const existing = orm
    .select({ id: schema.notifications.id })
    .from(schema.notifications)
    .where(
      and(
        eq(schema.notifications.id, notificationId),
        eq(schema.notifications.userId, userId)
      )
    )
    .limit(1)
    .get();
  if (!existing) return false;
  orm
    .update(schema.notifications)
    .set({ isRead: 1 })
    .where(
      and(
        eq(schema.notifications.id, notificationId),
        eq(schema.notifications.userId, userId)
      )
    )
    .run();
  return true;
}

export function markAllNotificationsRead(userId: string): void {
  orm
    .update(schema.notifications)
    .set({ isRead: 1 })
    .where(
      and(eq(schema.notifications.userId, userId), eq(schema.notifications.isRead, 0))
    )
    .run();
}

export function getAuthorFollowStatus(
  authorId: string,
  followerUserId?: string | null
): AuthorFollowStatus {
  const cntRow = orm
    .select({ cnt: count() })
    .from(schema.authorFollows)
    .where(eq(schema.authorFollows.authorUserId, authorId))
    .get();

  let following = false;
  if (followerUserId) {
    const existing = orm
      .select({ followerUserId: schema.authorFollows.followerUserId })
      .from(schema.authorFollows)
      .where(
        and(
          eq(schema.authorFollows.followerUserId, followerUserId),
          eq(schema.authorFollows.authorUserId, authorId)
        )
      )
      .limit(1)
      .get();
    following = Boolean(existing);
  }

  return {
    authorId,
    following,
    followerCount: Number(cntRow?.cnt ?? 0),
  };
}

export function followAuthor(followerUserId: string, authorUserId: string): AuthorFollowStatus {
  if (followerUserId !== authorUserId) {
    orm
      .insert(schema.authorFollows)
      .values({
        followerUserId,
        authorUserId,
        createdAt: nowIso(),
      })
      .onConflictDoNothing()
      .run();
  }
  return getAuthorFollowStatus(authorUserId, followerUserId);
}

export function unfollowAuthor(followerUserId: string, authorUserId: string): AuthorFollowStatus {
  orm
    .delete(schema.authorFollows)
    .where(
      and(
        eq(schema.authorFollows.followerUserId, followerUserId),
        eq(schema.authorFollows.authorUserId, authorUserId)
      )
    )
    .run();
  return getAuthorFollowStatus(authorUserId, followerUserId);
}

export function notifyAuthorFollowers(input: {
  authorUserId: string;
  title: string;
  body: string;
  linkPath: string;
  type?: string;
}): number {
  const followers = orm
    .select({ followerUserId: schema.authorFollows.followerUserId })
    .from(schema.authorFollows)
    .where(eq(schema.authorFollows.authorUserId, input.authorUserId))
    .all();

  for (const f of followers) {
    createNotification({
      userId: f.followerUserId,
      type: input.type ?? 'new_chapter',
      title: input.title,
      body: input.body,
      linkPath: input.linkPath,
    });
  }
  return followers.length;
}

export function listScheduledChapters(
  actor: { id: string; role: string }
): ScheduledChapterItem[] {
  const collabStoryIds = actor.role === 'admin' ? [] : listCollaboratorStoryIds(actor.id);

  const storyWhere =
    actor.role === 'admin'
      ? undefined
      : collabStoryIds.length > 0
      ? or(
          eq(schema.stories.ownerId, actor.id),
          inArray(schema.stories.id, collabStoryIds)
        )
      : eq(schema.stories.ownerId, actor.id);

  const rows = orm
    .select({
      chapterId: schema.chapters.id,
      storyId: schema.chapters.storyId,
      storyTitle: schema.stories.title,
      chapterOrder: schema.chapters.chapterOrder,
      title: schema.chapters.title,
      isPublished: schema.chapters.isPublished,
      scheduledPublishAt: schema.chapters.scheduledPublishAt,
      reviewStatus: schema.chapters.reviewStatus,
      reviewNotes: schema.chapters.reviewNotes,
      updatedAt: schema.chapters.updatedAt,
    })
    .from(schema.chapters)
    .innerJoin(schema.stories, eq(schema.chapters.storyId, schema.stories.id))
    .where(storyWhere)
    .orderBy(asc(schema.stories.title), asc(schema.chapters.chapterOrder))
    .all();

  return rows.map((r) => ({
    chapterId: r.chapterId,
    storyId: r.storyId,
    storyTitle: r.storyTitle,
    chapterOrder: r.chapterOrder,
    title: r.title,
    isPublished: r.isPublished === 1,
    scheduledPublishAt: r.scheduledPublishAt,
    reviewStatus: (r.reviewStatus as ChapterReviewStatus) || 'none',
    reviewNotes: r.reviewNotes ?? '',
    updatedAt: r.updatedAt,
  }));
}

export function setChapterSchedule(
  chapterId: string,
  scheduledPublishAt: string | null
): ScheduledChapterItem | null {
  const existing = orm
    .select({ id: schema.chapters.id, storyId: schema.chapters.storyId })
    .from(schema.chapters)
    .where(eq(schema.chapters.id, chapterId))
    .limit(1)
    .get();
  if (!existing) return null;

  orm
    .update(schema.chapters)
    .set({
      scheduledPublishAt,
      updatedAt: nowIso(),
    })
    .where(eq(schema.chapters.id, chapterId))
    .run();

  const row = orm
    .select({
      chapterId: schema.chapters.id,
      storyId: schema.chapters.storyId,
      storyTitle: schema.stories.title,
      chapterOrder: schema.chapters.chapterOrder,
      title: schema.chapters.title,
      isPublished: schema.chapters.isPublished,
      scheduledPublishAt: schema.chapters.scheduledPublishAt,
      reviewStatus: schema.chapters.reviewStatus,
      reviewNotes: schema.chapters.reviewNotes,
      updatedAt: schema.chapters.updatedAt,
    })
    .from(schema.chapters)
    .innerJoin(schema.stories, eq(schema.chapters.storyId, schema.stories.id))
    .where(eq(schema.chapters.id, chapterId))
    .limit(1)
    .get();

  if (!row) return null;
  return {
    ...row,
    isPublished: row.isPublished === 1,
    reviewStatus: (row.reviewStatus as ChapterReviewStatus) || 'none',
    reviewNotes: row.reviewNotes ?? '',
  };
}

export function updateChapterReview(
  chapterId: string,
  reviewStatus: ChapterReviewStatus,
  reviewNotes: string
): ScheduledChapterItem | null {
  const existing = orm
    .select({ id: schema.chapters.id })
    .from(schema.chapters)
    .where(eq(schema.chapters.id, chapterId))
    .limit(1)
    .get();
  if (!existing) return null;

  orm
    .update(schema.chapters)
    .set({
      reviewStatus,
      reviewNotes,
      updatedAt: nowIso(),
    })
    .where(eq(schema.chapters.id, chapterId))
    .run();

  const row = orm
    .select({
      chapterId: schema.chapters.id,
      storyId: schema.chapters.storyId,
      storyTitle: schema.stories.title,
      chapterOrder: schema.chapters.chapterOrder,
      title: schema.chapters.title,
      isPublished: schema.chapters.isPublished,
      scheduledPublishAt: schema.chapters.scheduledPublishAt,
      reviewStatus: schema.chapters.reviewStatus,
      reviewNotes: schema.chapters.reviewNotes,
      updatedAt: schema.chapters.updatedAt,
    })
    .from(schema.chapters)
    .innerJoin(schema.stories, eq(schema.chapters.storyId, schema.stories.id))
    .where(eq(schema.chapters.id, chapterId))
    .limit(1)
    .get();

  if (!row) return null;
  return {
    ...row,
    isPublished: row.isPublished === 1,
    reviewStatus: (row.reviewStatus as ChapterReviewStatus) || 'none',
    reviewNotes: row.reviewNotes ?? '',
  };
}

export function publishDueScheduledChapters(nowIsoStr = nowIso()): Array<{
  chapterId: string;
  storyId: string;
  storyTitle: string;
  ownerId: string | null;
  chapterTitle: string;
}> {
  const due = orm
    .select({
      chapterId: schema.chapters.id,
      storyId: schema.chapters.storyId,
      chapterTitle: schema.chapters.title,
      storyTitle: schema.stories.title,
      ownerId: schema.stories.ownerId,
      scheduledPublishAt: schema.chapters.scheduledPublishAt,
    })
    .from(schema.chapters)
    .innerJoin(schema.stories, eq(schema.chapters.storyId, schema.stories.id))
    .where(
      and(
        eq(schema.chapters.isPublished, 0),
        sql`${schema.chapters.scheduledPublishAt} IS NOT NULL`,
        sql`${schema.chapters.scheduledPublishAt} <= ${nowIsoStr}`
      )
    )
    .all();

  if (due.length === 0) return [];

  for (const item of due) {
    orm
      .update(schema.chapters)
      .set({
        isPublished: 1,
        scheduledPublishAt: null,
        updatedAt: nowIsoStr,
      })
      .where(eq(schema.chapters.id, item.chapterId))
      .run();

    // Ensure story is marked published if it was a draft
    orm
      .update(schema.stories)
      .set({
        isPublished: 1,
        status: 'published',
        updatedAt: nowIsoStr,
      })
      .where(
        and(eq(schema.stories.id, item.storyId), eq(schema.stories.status, 'draft'))
      )
      .run();

    if (item.ownerId) {
      notifyAuthorFollowers({
        authorUserId: item.ownerId,
        type: 'scheduled_publish',
        title: `New chapter in ${item.storyTitle}`,
        body: `"${item.chapterTitle}" is now live.`,
        linkPath: `/story/${item.storyId}/chapter/${item.chapterId}`,
      });
    }
  }

  return due.map((d) => ({
    chapterId: d.chapterId,
    storyId: d.storyId,
    storyTitle: d.storyTitle,
    ownerId: d.ownerId,
    chapterTitle: d.chapterTitle,
  }));
}

export function getAuthorAnalytics(
  actor: { id: string; role: string }
): AuthorAnalyticsOverview {
  const collabStoryIds = actor.role === 'admin' ? [] : listCollaboratorStoryIds(actor.id);
  const storyWhere =
    actor.role === 'admin'
      ? undefined
      : collabStoryIds.length > 0
      ? or(
          eq(schema.stories.ownerId, actor.id),
          inArray(schema.stories.id, collabStoryIds)
        )
      : eq(schema.stories.ownerId, actor.id);

  const storyRows = orm
    .select({
      id: schema.stories.id,
      title: schema.stories.title,
      status: schema.stories.status,
      ownerId: schema.stories.ownerId,
    })
    .from(schema.stories)
    .where(storyWhere)
    .orderBy(desc(schema.stories.updatedAt))
    .all();

  if (storyRows.length === 0) {
    return {
      totalStories: 0,
      totalViews: 0,
      totalLikes: 0,
      totalDislikes: 0,
      followersCount: 0,
      overallCompletionRatePct: 0,
      stories: [],
    };
  }

  const storyIds = storyRows.map((s) => s.id);
  const chapterRows = orm
    .select({
      id: schema.chapters.id,
      storyId: schema.chapters.storyId,
      chapterOrder: schema.chapters.chapterOrder,
      title: schema.chapters.title,
      isPublished: schema.chapters.isPublished,
    })
    .from(schema.chapters)
    .where(inArray(schema.chapters.storyId, storyIds))
    .orderBy(asc(schema.chapters.chapterOrder))
    .all();

  const chViewsRows = orm
    .select({
      chapterId: schema.chapterViews.chapterId,
      cnt: count(),
    })
    .from(schema.chapterViews)
    .where(inArray(schema.chapterViews.storyId, storyIds))
    .groupBy(schema.chapterViews.chapterId)
    .all();
  const chViewsMap = new Map(chViewsRows.map((r) => [r.chapterId, Number(r.cnt)]));

  const chReactsRows = orm
    .select({
      chapterId: schema.chapterReactions.chapterId,
      reaction: schema.chapterReactions.reaction,
      cnt: count(),
    })
    .from(schema.chapterReactions)
    .where(inArray(schema.chapterReactions.storyId, storyIds))
    .groupBy(schema.chapterReactions.chapterId, schema.chapterReactions.reaction)
    .all();
  const chLikesMap = new Map<string, number>();
  const chDislikesMap = new Map<string, number>();
  for (const r of chReactsRows) {
    if (r.reaction === 'like') chLikesMap.set(r.chapterId, Number(r.cnt));
    else if (r.reaction === 'dislike') chDislikesMap.set(r.chapterId, Number(r.cnt));
  }

  const readEventRows = orm
    .select({
      chapterId: schema.chapterReadEvents.chapterId,
      maxScrollPct: schema.chapterReadEvents.maxScrollPct,
      completed: schema.chapterReadEvents.completed,
    })
    .from(schema.chapterReadEvents)
    .where(inArray(schema.chapterReadEvents.storyId, storyIds))
    .all();
  const readEventMap = new Map<string, { total: number; completed: number; scrollSum: number }>();
  for (const ev of readEventRows) {
    const prev = readEventMap.get(ev.chapterId) ?? { total: 0, completed: 0, scrollSum: 0 };
    prev.total += 1;
    if (ev.completed === 1) prev.completed += 1;
    prev.scrollSum += ev.maxScrollPct;
    readEventMap.set(ev.chapterId, prev);
  }

  const stViewsRows = orm
    .select({ storyId: schema.storyViews.storyId, cnt: count() })
    .from(schema.storyViews)
    .where(inArray(schema.storyViews.storyId, storyIds))
    .groupBy(schema.storyViews.storyId)
    .all();
  const stViewsMap = new Map(stViewsRows.map((r) => [r.storyId, Number(r.cnt)]));

  const stReactsRows = orm
    .select({
      storyId: schema.storyReactions.storyId,
      reaction: schema.storyReactions.reaction,
      cnt: count(),
    })
    .from(schema.storyReactions)
    .where(inArray(schema.storyReactions.storyId, storyIds))
    .groupBy(schema.storyReactions.storyId, schema.storyReactions.reaction)
    .all();
  const stLikesMap = new Map<string, number>();
  const stDislikesMap = new Map<string, number>();
  for (const r of stReactsRows) {
    if (r.reaction === 'like') stLikesMap.set(r.storyId, Number(r.cnt));
    else if (r.reaction === 'dislike') stDislikesMap.set(r.storyId, Number(r.cnt));
  }

  const myFollowersRow = orm
    .select({ cnt: count() })
    .from(schema.authorFollows)
    .where(eq(schema.authorFollows.authorUserId, actor.id))
    .get();
  const followersCount = Number(myFollowersRow?.cnt ?? 0);

  const chaptersByStory = new Map<string, typeof chapterRows>();
  for (const ch of chapterRows) {
    const list = chaptersByStory.get(ch.storyId) ?? [];
    list.push(ch);
    chaptersByStory.set(ch.storyId, list);
  }

  let totalViews = 0;
  let totalLikes = 0;
  let totalDislikes = 0;
  let allReached = 0;
  let allCompleted = 0;

  const storiesSummary: StoryAnalyticsSummary[] = storyRows.map((st) => {
    const stChapters = chaptersByStory.get(st.id) ?? [];
    let stReached = 0;
    let stCompleted = 0;

    const chapterSummaries: ChapterAnalyticsRow[] = stChapters.map((ch) => {
      const ev = readEventMap.get(ch.id) ?? { total: 0, completed: 0, scrollSum: 0 };
      const completionRatePct = ev.total > 0 ? Math.round((ev.completed / ev.total) * 100) : 0;
      const avgScrollPct = ev.total > 0 ? Math.round(ev.scrollSum / ev.total) : 0;
      stReached += ev.total;
      stCompleted += ev.completed;
      return {
        chapterId: ch.id,
        chapterOrder: ch.chapterOrder,
        title: ch.title,
        isPublished: ch.isPublished === 1,
        views: chViewsMap.get(ch.id) ?? 0,
        likes: chLikesMap.get(ch.id) ?? 0,
        dislikes: chDislikesMap.get(ch.id) ?? 0,
        readersReached: ev.total,
        readersCompleted: ev.completed,
        completionRatePct,
        avgScrollPct,
      };
    });

    const views = stViewsMap.get(st.id) ?? 0;
    const likes = stLikesMap.get(st.id) ?? 0;
    const dislikes = stDislikesMap.get(st.id) ?? 0;
    totalViews += views;
    totalLikes += likes;
    totalDislikes += dislikes;
    allReached += stReached;
    allCompleted += stCompleted;

    return {
      storyId: st.id,
      title: st.title,
      status: st.status as StoryStatus,
      totalViews: views,
      totalLikes: likes,
      totalDislikes: dislikes,
      followersCount,
      avgCompletionRatePct: stReached > 0 ? Math.round((stCompleted / stReached) * 100) : 0,
      chapters: chapterSummaries,
    };
  });

  return {
    totalStories: storyRows.length,
    totalViews,
    totalLikes,
    totalDislikes,
    followersCount,
    overallCompletionRatePct: allReached > 0 ? Math.round((allCompleted / allReached) * 100) : 0,
    stories: storiesSummary,
  };
}


