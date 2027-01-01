export type TargetAudience =
  | 'Children'
  | 'Young Adult'
  | 'Adult'
  | 'Academic'
  | 'General';

export type WritingStyle =
  | 'Formal'
  | 'Conversational'
  | 'Narrative'
  | 'Descriptive'
  | 'Persuasive';

export type StoryLength =
  | 'Too Short (150 - 300 words)'
  | 'Short (300 - 600 words)'
  | 'Medium (600 - 900 words)'
  | 'Long (900 - 1200 words)'
  | 'Too Long (1200 - 1500 words)';

export type ChapterKind = 'chapter' | 'plot_twist' | 'character_arc';

export type GenerationAction = 'chapter' | 'plot_twist' | 'character_arc';

export type ParagraphToolMode = 'generator' | 'expander';

export type ExpansionDepth = 'gentle' | 'rich' | 'immersive';

export type AccessTier = 'free' | 'freemium' | 'premium';

export type UserRole = 'admin' | 'writer' | 'reader';

export type ReactionType = 'like' | 'dislike';

export interface EngagementStats {
  views: number;
  likes: number;
  dislikes: number;
  userReaction: ReactionType | null;
}

export type SubscriptionPlan = 'monthly' | 'yearly';

export type SubscriptionStatus = 'none' | 'active' | 'cancelled' | 'expired';

export type ChapterLockReason = 'sign_in' | 'subscription';

export interface AuthUser {
  id: string;
  role: UserRole;
  email: string | null;
  username: string | null;
  displayName?: string | null;
  bio?: string | null;
  isBlocked?: boolean;
  blockedReason?: string;
  subscriptionTier?: SubscriptionPlan | null;
  subscriptionStatus?: SubscriptionStatus;
  subscriptionStartedAt?: string | null;
  subscriptionExpiresAt?: string | null;
  hasActivePremium?: boolean;
  expiresAt: string;
}

export interface BillingPlans {
  monthlyPriceCents: number;
  yearlyPriceCents: number;
  currency: string;
  billingEnabled: boolean;
  mode: 'stripe_test';
}

export interface SubscriptionPayment {
  id: string;
  userId: string;
  userEmail?: string | null;
  userDisplayName?: string | null;
  plan: SubscriptionPlan;
  amountCents: number;
  currency: string;
  status: 'succeeded' | 'failed' | 'refunded';
  paymentProvider: string;
  providerSessionId: string;
  cardBrand: string;
  cardLast4: string;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
}

export interface CancellationQuote {
  plan: SubscriptionPlan;
  currency: string;
  paidAmountCents: number;
  grossRefundCents: number;
  cancellationFeeCents: number;
  refundAmountCents: number;
  feePercent: number;
  totalMonths: number;
  elapsedMonths: number;
  remainingMonths: number;
  policy: 'monthly_50' | 'yearly_prorated_10' | 'no_payment';
  cardBrand: string;
  cardLast4: string;
  explanation: string;
}

export interface AdminUserRecord {
  id: string;
  role: UserRole;
  email: string | null;
  username: string | null;
  displayName: string;
  isBlocked: boolean;
  blockedReason: string;
  blockedAt: string | null;
  subscriptionTier: SubscriptionPlan | null;
  subscriptionStatus: SubscriptionStatus;
  subscriptionStartedAt: string | null;
  subscriptionExpiresAt: string | null;
  hasActivePremium: boolean;
  storyCount: number;
  totalPaidCents: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminStoryRecord extends Story {
  publishedChapterCount: number;
  ownerEmail?: string | null;
  ownerUsername?: string | null;
  ownerDisplayName?: string | null;
}

export interface AdminOverview {
  totalUsers: number;
  blockedUsers: number;
  activeSubscribers: number;
  totalRevenueCents: number;
  succeededPayments: number;
  totalStories: number;
  publishedStories: number;
  draftStories: number;
  inactiveStories: number;
  premiumStories: number;
  freemiumStories: number;
  freeStories: number;
  totalChapters: number;
  plans: BillingPlans;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function formatPrice(cents: number, currency = 'USD'): string {
  const amount = (Number.isFinite(cents) ? cents : 0) / 100;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

export interface ReadingProgress {
  storyId: string;
  chapterId: string | null;
  scrollPct: number;
  updatedAt: string;
}

export const ACCESS_TIERS: Array<{ id: AccessTier; label: string; description: string }> = [
  { id: 'free', label: 'Free', description: 'All chapters open to everyone.' },
  {
    id: 'freemium',
    label: 'Freemium',
    description: 'Choose preview chapters (min 20%); signed-in readers unlock all chapters.',
  },
  { id: 'premium', label: 'Premium', description: 'Requires an active Premium subscription to read.' },
];

export interface CoverCrop {
  zoom: number; // 1 to 2.5
  x: number; // 0 to 100 (object-position X %)
  y: number; // 0 to 100 (object-position Y %)
}

export const DEFAULT_COVER_CROP: CoverCrop = { zoom: 1, x: 50, y: 50 };

export const GENRES: string[] = [
  'Mystery',
  'Literary Fiction',
  'Sci-Fi',
  'Fantasy',
  'Historical',
  'Thriller',
  'Romance',
  'Horror',
  'Adventure',
  'Drama',
];

export type StoryStatus = 'draft' | 'published' | 'inactive';

export interface Story {
  id: string;
  ownerId: string | null;
  status: StoryStatus;
  isPublished: boolean;
  title: string;
  synopsis: string;
  coverImage: string;
  coverCrop?: CoverCrop;
  genre: string;
  authorName: string;
  authorBio: string;
  characterDetails: string;
  settingAtmosphere: string;
  targetAudience: TargetAudience;
  writingStyle: WritingStyle;
  storyLength: StoryLength;
  language: string;
  aiModel: string;
  accessTier: AccessTier;
  freeChapterCount?: number;
  chapterCount: number;
  totalWords: number;
  viewCount?: number;
  likeCount?: number;
  dislikeCount?: number;
  userReaction?: ReactionType | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccountSummary {
  user: AuthUser;
  stats: {
    storyCount: number;
    publishedCount: number;
    totalViews: number;
    totalLikes: number;
    totalDislikes: number;
    likedStoriesCount: number;
  };
  stories: Story[];
}

export interface Chapter {
  id: string;
  storyId: string;
  chapterOrder: number;
  title: string;
  content: string;
  kind: ChapterKind;
  wordCount: number;
  isPublished?: boolean;
  draftTitle?: string | null;
  draftContent?: string | null;
  draftUpdatedAt?: string | null;
  hasUnpublishedDraft?: boolean;
  isFree?: boolean | null;
  isLocked?: boolean;
  lockReason?: ChapterLockReason | null;
  viewCount?: number;
  likeCount?: number;
  dislikeCount?: number;
  userReaction?: ReactionType | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChapterRevision {
  id: string;
  chapterId: string;
  title: string;
  content: string;
  note: string;
  createdAt: string;
}

export interface SavedPrompt {
  id: string;
  label: string;
  promptText: string;
  mode: GenerationAction;
  lastUsedAt: string;
  createdAt: string;
}

export interface StoryDetail extends Story {
  chapters: Chapter[];
  hasPremiumAccess?: boolean;
}

export type ContinueDestination = 'append' | 'new_chapter';

export interface OutlineItem {
  id: string;
  storyId: string;
  chapterOrder: number;
  title: string;
  arcStage: string;
  summary: string;
  draftedChapterId: string | null;
  chapterIsPublished?: boolean | null;
  chapterHasUnpublishedDraft?: boolean | null;
  createdAt: string;
  updatedAt: string;
}

export interface BrainstormPath {
  title: string;
  summary: string;
  tone: string;
  prompt: string;
}

export interface AIModelOption {
  id: string;
  label: string;
  note: string;
}

export const AI_MODELS: AIModelOption[] = [
  { id: 'gemini-helium', label: 'Gemini Helium (Free)', note: 'Default · Balanced creative prose' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Free)', note: 'Ultra-fast drafts & expansions' },
];

export const AUTO_MODEL_ID = 'auto';
export const AI_AUTO_MODEL: AIModelOption = {
  id: AUTO_MODEL_ID,
  label: 'Auto (recommended)',
  note: 'Automatically use the healthiest rated free model',
};

export const OPENROUTER_PREFIX = 'openrouter:';

export function isOpenRouterModelId(modelId: string): boolean {
  return modelId.startsWith(OPENROUTER_PREFIX);
}

export interface OpenRouterModelOption {
  id: string; // Prefixed with "openrouter:"
  rawId: string; // Original OpenRouter model ID (e.g., "deepseek/deepseek-chat-v3.1:free")
  label: string;
  contextLength?: number;
  isFree: boolean;
}

export interface OpenRouterConfigState {
  connected: boolean;
  source: 'db' | 'none';
  maskedKey: string | null;
  selectedModels: OpenRouterModelOption[];
  lastSyncedAt: string | null;
}

export interface GeminiConfigState {
  connected: boolean;
  source: 'db' | 'env' | 'none';
  maskedKey: string | null;
}

export const LANGUAGES: string[] = [
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Bengali',
  'Marathi',
  'Tamil',
  'Japanese',
  'Portuguese',
  'Italian',
  'Arabic',
];

export const TARGET_AUDIENCES: TargetAudience[] = [
  'Children',
  'Young Adult',
  'Adult',
  'Academic',
  'General',
];

export const WRITING_STYLES: WritingStyle[] = [
  'Formal',
  'Conversational',
  'Narrative',
  'Descriptive',
  'Persuasive',
];

export const STORY_LENGTHS: StoryLength[] = [
  'Too Short (150 - 300 words)',
  'Short (300 - 600 words)',
  'Medium (600 - 900 words)',
  'Long (900 - 1200 words)',
  'Too Long (1200 - 1500 words)',
];

export interface CoverOption {
  label: string;
  path: string;
}

export const COVER_OPTIONS: CoverOption[] = [
  {
    label: 'Monsoon Viaduct',
    path: '/src/assets/images/cover_clockwork_monsoon_1797835569623.jpg',
  },
  {
    label: 'Glass Observatory',
    path: '/src/assets/images/cover_glass_observatory_1797835567501.jpg',
  },
  {
    label: 'Writer Desk',
    path: '/src/assets/images/studio_writing_desk_1797835569486.jpg',
  },
  {
    label: 'Typographic Cloth',
    path: '',
  },
];

export const DEFAULT_STORY_CONFIG = {
  language: 'English',
  aiModel: 'gemini-helium',
  targetAudience: 'General' as TargetAudience,
  writingStyle: 'Descriptive' as WritingStyle,
  storyLength: 'Too Long (1200 - 1500 words)' as StoryLength,
  accessTier: 'free' as AccessTier,
  genre: 'Literary Fiction',
};

export function normalizeCoverCrop(raw?: Partial<CoverCrop> | null): CoverCrop {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const zoom = typeof raw?.zoom === 'number' && Number.isFinite(raw.zoom) ? clamp(raw.zoom, 1, 2.5) : 1;
  const x = typeof raw?.x === 'number' && Number.isFinite(raw.x) ? clamp(raw.x, 0, 100) : 50;
  const y = typeof raw?.y === 'number' && Number.isFinite(raw.y) ? clamp(raw.y, 0, 100) : 50;
  return {
    zoom: Math.round(zoom * 100) / 100,
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
  };
}

export function getFreeChapterCount(accessTier: AccessTier, totalChapters: number): number {
  if (accessTier === 'free') return totalChapters;
  if (accessTier === 'premium') return 0;
  if (totalChapters <= 1) return totalChapters;
  return Math.floor(totalChapters / 2);
}

export function hasCustomFreemiumSelection(chapters: Array<Pick<Chapter, 'isFree'>>): boolean {
  return chapters.some((ch) => ch.isFree === true || ch.isFree === false);
}

export function getDefaultFreeChapterIds(chapters: Array<Pick<Chapter, 'id'>>): Set<string> {
  const count = getFreeChapterCount('freemium', chapters.length);
  return new Set(chapters.slice(0, count).map((ch) => ch.id));
}

export function getMinFreeChapterCount(totalChapters: number): number {
  if (totalChapters <= 0) return 0;
  if (totalChapters === 1) return 1;
  return Math.max(1, Math.ceil(totalChapters * 0.2));
}

export function getEffectiveFreeChapterIds(
  chapters: Array<Pick<Chapter, 'id' | 'isFree' | 'isPublished'>>
): Set<string> {
  const freeIds = new Set<string>();
  const hasCustom = hasCustomFreemiumSelection(chapters);
  const defaultCount = getFreeChapterCount('freemium', chapters.length);
  chapters.forEach((ch, index) => {
    if (hasCustom ? ch.isFree === true : index < defaultCount) {
      freeIds.add(ch.id);
    }
  });
  const published = chapters.filter((ch) => ch.isPublished !== false);
  if (published.length === 1) {
    freeIds.add(published[0].id);
  } else if (chapters.length === 1) {
    freeIds.add(chapters[0].id);
  }
  return freeIds;
}

export function getFreemiumSequenceWarning(
  chapters: Array<Pick<Chapter, 'id'>>,
  freeIds: Set<string>
): string | null {
  if (chapters.length <= 1 || freeIds.size === 0 || freeIds.size >= chapters.length) {
    return null;
  }
  const freeIndices = chapters
    .map((ch, idx) => (freeIds.has(ch.id) ? idx : -1))
    .filter((idx) => idx >= 0);
  if (freeIndices.length === 0) return null;

  const isContiguousFromStart = freeIndices.every((idx, pos) => idx === pos);
  if (isContiguousFromStart) return null;

  const skippedStart = freeIndices[0] > 0;
  const hasGap = freeIndices.some((idx, pos) => pos > 0 && idx !== freeIndices[pos - 1] + 1);
  if (skippedStart && hasGap) {
    return 'Selected free chapters do not start from the first chapter and have gaps. Readers will hit a sign-in lock before reaching later free chapters — you can still keep this selection.';
  }
  if (skippedStart) {
    return 'Selected free chapters do not start from the first chapter. Readers will see a sign-in lock on the opening chapter — you can still keep this selection.';
  }
  return 'Selected free chapters are not in sequence. Readers will hit a sign-in lock between free chapters — you can still keep this selection.';
}

export function isChapterFreeInFreemium(
  chapter: Pick<Chapter, 'id' | 'isFree' | 'isPublished'>,
  index: number,
  allChapters: Array<Pick<Chapter, 'id' | 'isFree' | 'isPublished'>>
): boolean {
  const published = allChapters.filter((ch) => ch.isPublished !== false);
  if (published.length === 1 && chapter.id === published[0].id) return true;
  if (allChapters.length <= 1) return true;
  if (hasCustomFreemiumSelection(allChapters)) {
    return chapter.isFree === true;
  }
  return index < getFreeChapterCount('freemium', allChapters.length);
}

export function countWords(text: string): number {
  const cleaned = text
    .replace(/```svg[\s\S]*?```/gi, ' ')
    .replace(/\[\[SVG_PLATE:[^\]]*\]\]/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`>~-]/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export type AdminTab =
  | 'overview'
  | 'stories'
  | 'users'
  | 'pricing'
  | 'payments'
  | 'moderation'
  | 'settings'
  | 'logs'
  | 'promos';
export type AuthorTab = 'dashboard' | 'stories' | 'analytics' | 'schedule' | 'notifications';

export type AuditLogCategory =
  | 'auth'
  | 'admin'
  | 'moderation'
  | 'story'
  | 'billing'
  | 'settings'
  | 'system';

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorLabel: string | null;
  actorRole: string | null;
  category: AuditLogCategory;
  action: string;
  targetType: string | null;
  targetId: string | null;
  summary: string;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

export type ReportReason = 'spam' | 'harassment' | 'copyright' | 'formatting' | 'other';
export type ReportStatus = 'open' | 'in_review' | 'resolved' | 'dismissed';

export interface ContentReportRecord {
  id: string;
  storyId: string;
  storyTitle: string | null;
  chapterId: string | null;
  chapterTitle: string | null;
  reporterUserId: string | null;
  reporterLabel: string | null;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  adminNotes: string;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AnnouncementTone = 'info' | 'warning' | 'success';

export interface SiteConfig {
  siteName: string;
  tagline: string;
  announcementBanner: {
    enabled: boolean;
    text: string;
    tone: AnnouncementTone;
  };
  featuredCount: number;
  rotationSeconds: number;
  allowReaderSignup: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  enableComments: boolean;
  enableTranslation: boolean;
  enableReports: boolean;
  enableFollows: boolean;
  enableAiTools: boolean;
  updatedAt?: string;
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  siteName: 'KathaaKaar',
  tagline: 'Read full novels, with twists, and living chapters.',
  announcementBanner: {
    enabled: false,
    text: '',
    tone: 'info',
  },
  featuredCount: 5,
  rotationSeconds: 12,
  allowReaderSignup: true,
  maintenanceMode: false,
  maintenanceMessage: 'KathaaKaar is undergoing brief scheduled maintenance. Please check back shortly.',
  enableComments: true,
  enableTranslation: true,
  enableReports: true,
  enableFollows: true,
  enableAiTools: true,
};

export type PromoDiscountType = 'percent' | 'fixed_cents' | 'trial_days' | 'gift_months';

export interface PromoCodeRecord {
  id: string;
  code: string;
  discountType: PromoDiscountType;
  value: number;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  active: boolean;
  notes: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PromoValidationResult {
  valid: boolean;
  code: string;
  discountType: PromoDiscountType;
  value: number;
  originalAmountCents: number;
  discountCents: number;
  finalAmountCents: number;
  bonusDays: number;
  summary: string;
}

// ---------- Phase 2: Reader Experience & Retention ----------

export type BookshelfType = 'want_to_read' | 'reading' | 'favorites';

export interface BookshelfEntry {
  storyId: string;
  shelf: BookshelfType;
  storyTitle: string;
  authorName: string;
  coverImage: string;
  genre: string;
  language: string;
  accessTier: AccessTier;
  createdAt: string;
}

export interface UserBookmark {
  id: string;
  storyId: string;
  storyTitle: string;
  chapterId: string;
  chapterTitle: string;
  chapterOrder: number;
  paragraphIndex: number;
  snippet: string;
  note: string;
  createdAt: string;
}

export type HighlightColor = 'amber' | 'teal' | 'rose' | 'sky';

export interface UserHighlight {
  id: string;
  storyId: string;
  storyTitle: string;
  chapterId: string;
  chapterTitle: string;
  chapterOrder: number;
  startOffset: number;
  endOffset: number;
  text: string;
  color: HighlightColor;
  note: string;
  createdAt: string;
}

export type CommentStatus = 'visible' | 'hidden' | 'deleted';

export interface ChapterComment {
  id: string;
  storyId: string;
  chapterId: string;
  userId: string;
  authorName: string;
  authorRole: UserRole;
  isStoryAuthor: boolean;
  parentId: string | null;
  body: string;
  status: CommentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ReadingStats {
  currentStreak: number;
  longestStreak: number;
  monthlyChaptersRead: number;
  totalChaptersRead: number;
  totalWordsRead: number;
  totalMinutesEstimated: number;
  monthlyGoal: number;
  topGenres: Array<{ label: string; count: number }>;
  topLanguages: Array<{ label: string; count: number }>;
  recentDays: Array<{ date: string; chaptersRead: number; wordsRead: number }>;
}

export interface TranslationResult {
  chapterId: string;
  targetLang: string;
  title: string;
  content: string;
  cached: boolean;
  provider: 'browser' | 'server_ai' | 'cache';
}

// ---------- Phase 3: Author & Creator Tools ----------

export type ChapterReviewStatus = 'none' | 'in_review' | 'changes_requested' | 'approved';
export type CollaboratorRole = 'co_author' | 'editor';

export interface ChapterAnalyticsRow {
  chapterId: string;
  chapterOrder: number;
  title: string;
  isPublished: boolean;
  views: number;
  likes: number;
  dislikes: number;
  readersReached: number;
  readersCompleted: number;
  completionRatePct: number;
  avgScrollPct: number;
}

export interface StoryAnalyticsSummary {
  storyId: string;
  title: string;
  status: StoryStatus;
  totalViews: number;
  totalLikes: number;
  totalDislikes: number;
  followersCount: number;
  avgCompletionRatePct: number;
  chapters: ChapterAnalyticsRow[];
}

export interface AuthorAnalyticsOverview {
  totalStories: number;
  totalViews: number;
  totalLikes: number;
  totalDislikes: number;
  followersCount: number;
  overallCompletionRatePct: number;
  stories: StoryAnalyticsSummary[];
}

export interface ScheduledChapterItem {
  chapterId: string;
  storyId: string;
  storyTitle: string;
  chapterOrder: number;
  title: string;
  isPublished: boolean;
  scheduledPublishAt: string | null;
  reviewStatus: ChapterReviewStatus;
  reviewNotes: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  linkPath: string;
  isRead: boolean;
  createdAt: string;
}

export interface StoryCollaboratorRecord {
  storyId: string;
  userId: string;
  role: CollaboratorRole;
  displayName: string;
  email: string | null;
  username: string | null;
  invitedBy: string | null;
  createdAt: string;
}

export interface AuthorFollowStatus {
  authorId: string;
  following: boolean;
  followerCount: number;
}


