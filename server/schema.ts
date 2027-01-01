import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

// Single-source-of-truth Drizzle ORM schema for KathaaKaar.
// All 23 tables mirror data/kathaakaar.sqlite 1-to-1 so future migrations
// (e.g. SQLite -> PostgreSQL via drizzle-orm/pg-core) only require swapping
// table builders and the database driver.

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  role: text('role').notNull(),
  email: text('email').unique(),
  username: text('username').unique(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull().default(''),
  bio: text('bio').notNull().default(''),
  isBlocked: integer('is_blocked').notNull().default(0),
  blockedReason: text('blocked_reason').notNull().default(''),
  blockedAt: text('blocked_at'),
  subscriptionTier: text('subscription_tier'),
  subscriptionStatus: text('subscription_status').notNull().default('none'),
  subscriptionStartedAt: text('subscription_started_at'),
  subscriptionExpiresAt: text('subscription_expires_at'),
  stripeCustomerId: text('stripe_customer_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const sessions = sqliteTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_sessions_expires').on(table.expiresAt)]
);

export const emailLoginCodes = sqliteTable(
  'email_login_codes',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    code: text('code').notNull(),
    expiresAt: text('expires_at').notNull(),
    consumed: integer('consumed').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_email_codes_email').on(table.email, table.createdAt)]
);

export const stories = sqliteTable('stories', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  synopsis: text('synopsis').notNull().default(''),
  coverImage: text('cover_image').notNull().default(''),
  characterDetails: text('character_details').notNull().default(''),
  settingAtmosphere: text('setting_atmosphere').notNull().default(''),
  targetAudience: text('target_audience').notNull().default('General'),
  writingStyle: text('writing_style').notNull().default('Descriptive'),
  storyLength: text('story_length').notNull().default('Too Long (1200 - 1500 words)'),
  language: text('language').notNull().default('English'),
  aiModel: text('ai_model').notNull().default('gemini-helium'),
  accessTier: text('access_tier').notNull().default('free'),
  genre: text('genre').notNull().default(''),
  authorName: text('author_name').notNull().default(''),
  authorBio: text('author_bio').notNull().default(''),
  coverCrop: text('cover_crop').notNull().default(''),
  ownerId: text('owner_id'),
  isPublished: integer('is_published').notNull().default(1),
  status: text('status').notNull().default('published'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const chapters = sqliteTable(
  'chapters',
  {
    id: text('id').primaryKey(),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    chapterOrder: integer('chapter_order').notNull(),
    title: text('title').notNull(),
    content: text('content').notNull().default(''),
    kind: text('kind').notNull().default('chapter'),
    wordCount: integer('word_count').notNull().default(0),
    isPublished: integer('is_published').notNull().default(1),
    draftTitle: text('draft_title'),
    draftContent: text('draft_content'),
    draftUpdatedAt: text('draft_updated_at'),
    isFree: integer('is_free'),
    scheduledPublishAt: text('scheduled_publish_at'),
    reviewStatus: text('review_status').notNull().default('none'),
    reviewNotes: text('review_notes').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_chapters_story_order').on(table.storyId, table.chapterOrder)]
);

export const chapterRevisions = sqliteTable(
  'chapter_revisions',
  {
    id: text('id').primaryKey(),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    content: text('content').notNull(),
    note: text('note').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_revisions_chapter_created').on(table.chapterId, table.createdAt)]
);

export const prompts = sqliteTable('prompts', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  promptText: text('prompt_text').notNull(),
  mode: text('mode').notNull().default('chapter'),
  lastUsedAt: text('last_used_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const storyOutlines = sqliteTable(
  'story_outlines',
  {
    id: text('id').primaryKey(),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    chapterOrder: integer('chapter_order').notNull(),
    title: text('title').notNull(),
    arcStage: text('arc_stage').notNull().default('Developing'),
    summary: text('summary').notNull().default(''),
    draftedChapterId: text('drafted_chapter_id').references(() => chapters.id, {
      onDelete: 'set null',
    }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_outlines_story_order').on(table.storyId, table.chapterOrder)]
);

export const providerSettings = sqliteTable('provider_settings', {
  provider: text('provider').primaryKey(),
  apiKey: text('api_key').notNull().default(''),
  selectedModelsJson: text('selected_models_json').notNull().default('[]'),
  lastSyncedAt: text('last_synced_at'),
  updatedAt: text('updated_at').notNull(),
});

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const userStoryReads = sqliteTable(
  'user_story_reads',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    lastChapterId: text('last_chapter_id'),
    scrollPct: real('scroll_pct').notNull().default(0),
    manuallyRead: integer('manually_read').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.storyId] })]
);

export const userChapterReads = sqliteTable(
  'user_chapter_reads',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    readAt: text('read_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.chapterId] }),
    index('idx_user_chapter_reads_user_story').on(table.userId, table.storyId),
  ]
);

export const storyViews = sqliteTable(
  'story_views',
  {
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    actorKey: text('actor_key').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.storyId, table.actorKey] })]
);

export const chapterViews = sqliteTable(
  'chapter_views',
  {
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    actorKey: text('actor_key').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.chapterId, table.actorKey] }),
    index('idx_chapter_views_story').on(table.storyId),
  ]
);

export const storyReactions = sqliteTable(
  'story_reactions',
  {
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    actorKey: text('actor_key').notNull(),
    reaction: text('reaction').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.storyId, table.actorKey] })]
);

export const chapterReactions = sqliteTable(
  'chapter_reactions',
  {
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    actorKey: text('actor_key').notNull(),
    reaction: text('reaction').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.chapterId, table.actorKey] }),
    index('idx_chapter_reactions_story').on(table.storyId),
  ]
);

export const generationRatings = sqliteTable(
  'generation_ratings',
  {
    id: text('id').primaryKey(),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    modelId: text('model_id').notNull(),
    rating: text('rating').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_generation_ratings_chapter_user').on(table.chapterId, table.userId),
    index('idx_generation_ratings_model').on(table.modelId, table.createdAt),
  ]
);

export const subscriptionPayments = sqliteTable(
  'subscription_payments',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    plan: text('plan').notNull(),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('USD'),
    status: text('status').notNull(),
    paymentProvider: text('payment_provider').notNull().default('stripe_test'),
    providerSessionId: text('provider_session_id').notNull(),
    cardBrand: text('card_brand').notNull().default('Visa'),
    cardLast4: text('card_last4').notNull().default('4242'),
    periodStart: text('period_start').notNull(),
    periodEnd: text('period_end').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_sub_payments_user_created').on(table.userId, table.createdAt)]
);

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    actorUserId: text('actor_user_id'),
    actorLabel: text('actor_label'),
    actorRole: text('actor_role'),
    category: text('category').notNull(),
    action: text('action').notNull(),
    targetType: text('target_type'),
    targetId: text('target_id'),
    summary: text('summary').notNull(),
    metadataJson: text('metadata_json'),
    ipAddress: text('ip_address'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_audit_logs_created_at').on(table.createdAt),
    index('idx_audit_logs_category_created').on(table.category, table.createdAt),
    index('idx_audit_logs_actor_created').on(table.actorUserId, table.createdAt),
  ]
);

export const contentReports = sqliteTable(
  'content_reports',
  {
    id: text('id').primaryKey(),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id'),
    reporterUserId: text('reporter_user_id'),
    reporterLabel: text('reporter_label'),
    reason: text('reason').notNull(),
    details: text('details').notNull().default(''),
    status: text('status').notNull().default('open'),
    adminNotes: text('admin_notes').notNull().default(''),
    resolvedBy: text('resolved_by'),
    resolvedAt: text('resolved_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_content_reports_status_created').on(table.status, table.createdAt),
    index('idx_content_reports_story').on(table.storyId),
  ]
);

export const siteSettings = sqliteTable('site_settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
  updatedBy: text('updated_by'),
  updatedAt: text('updated_at').notNull(),
});

export const promoCodes = sqliteTable('promo_codes', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  discountType: text('discount_type').notNull(),
  value: integer('value').notNull(),
  maxUses: integer('max_uses'),
  usedCount: integer('used_count').notNull().default(0),
  expiresAt: text('expires_at'),
  active: integer('active').notNull().default(1),
  notes: text('notes').notNull().default(''),
  createdBy: text('created_by'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const promoRedemptions = sqliteTable(
  'promo_redemptions',
  {
    id: text('id').primaryKey(),
    promoId: text('promo_id')
      .notNull()
      .references(() => promoCodes.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    plan: text('plan').notNull(),
    discountCents: integer('discount_cents').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_promo_redemptions_promo').on(table.promoId, table.createdAt),
    index('idx_promo_redemptions_user').on(table.userId, table.createdAt),
  ]
);

// ---------- Phase 2: Reader Experience & Retention ----------

export const chapterTranslations = sqliteTable(
  'chapter_translations',
  {
    id: text('id').primaryKey(),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    targetLang: text('target_lang').notNull(),
    contentHash: text('content_hash').notNull(),
    translatedTitle: text('translated_title').notNull(),
    translatedContent: text('translated_content').notNull(),
    provider: text('provider').notNull().default('gemini'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_chapter_translations_unique').on(
      table.chapterId,
      table.targetLang,
      table.contentHash
    ),
  ]
);

export const userBookshelves = sqliteTable(
  'user_bookshelves',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    shelf: text('shelf').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.storyId] }),
    index('idx_user_bookshelves_user').on(table.userId, table.shelf),
  ]
);

export const userBookmarks = sqliteTable(
  'user_bookmarks',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    paragraphIndex: integer('paragraph_index').notNull().default(0),
    snippet: text('snippet').notNull().default(''),
    note: text('note').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_user_bookmarks_user_created').on(table.userId, table.createdAt),
    index('idx_user_bookmarks_user_chapter').on(table.userId, table.chapterId),
  ]
);

export const userHighlights = sqliteTable(
  'user_highlights',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    startOffset: integer('start_offset').notNull().default(0),
    endOffset: integer('end_offset').notNull().default(0),
    text: text('text').notNull(),
    color: text('color').notNull().default('amber'),
    note: text('note').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_user_highlights_user_created').on(table.userId, table.createdAt),
    index('idx_user_highlights_user_chapter').on(table.userId, table.chapterId),
  ]
);

export const chapterComments = sqliteTable(
  'chapter_comments',
  {
    id: text('id').primaryKey(),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    parentId: text('parent_id'),
    body: text('body').notNull(),
    status: text('status').notNull().default('visible'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_chapter_comments_chapter_created').on(table.chapterId, table.createdAt),
    index('idx_chapter_comments_story').on(table.storyId),
  ]
);

export const readingActivityDays = sqliteTable(
  'reading_activity_days',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    activityDate: text('activity_date').notNull(),
    chaptersRead: integer('chapters_read').notNull().default(0),
    wordsRead: integer('words_read').notNull().default(0),
    minutesEstimated: integer('minutes_estimated').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.userId, table.activityDate] })]
);

// ---------- Phase 3: Author & Creator Tools ----------

export const chapterReadEvents = sqliteTable(
  'chapter_read_events',
  {
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    userKey: text('user_key').notNull(),
    maxScrollPct: integer('max_scroll_pct').notNull().default(0),
    completed: integer('completed').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.chapterId, table.userKey] }),
    index('idx_chapter_read_events_story').on(table.storyId),
  ]
);

export const authorFollows = sqliteTable(
  'author_follows',
  {
    followerUserId: text('follower_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    authorUserId: text('author_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.followerUserId, table.authorUserId] }),
    index('idx_author_follows_author').on(table.authorUserId),
  ]
);

export const notifications = sqliteTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    linkPath: text('link_path').notNull().default('/'),
    isRead: integer('is_read').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_notifications_user_read_created').on(
      table.userId,
      table.isRead,
      table.createdAt
    ),
  ]
);

export const storyCollaborators = sqliteTable(
  'story_collaborators',
  {
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('co_author'),
    invitedBy: text('invited_by'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.storyId, table.userId] }),
    index('idx_story_collaborators_user').on(table.userId),
  ]
);

export const schema = {
  users,
  sessions,
  emailLoginCodes,
  stories,
  chapters,
  chapterRevisions,
  prompts,
  storyOutlines,
  providerSettings,
  appSettings,
  userStoryReads,
  userChapterReads,
  storyViews,
  chapterViews,
  storyReactions,
  chapterReactions,
  generationRatings,
  subscriptionPayments,
  auditLogs,
  contentReports,
  siteSettings,
  promoCodes,
  promoRedemptions,
  chapterTranslations,
  userBookshelves,
  userBookmarks,
  userHighlights,
  chapterComments,
  readingActivityDays,
  chapterReadEvents,
  authorFollows,
  notifications,
  storyCollaborators,
};

