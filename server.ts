import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  addOutlineItem,
  appendToChapterWithRevision,
  authenticateStaff,
  commitOutlineDraft,
  createChapter,
  createEmailLoginCode,
  createSession,
  createStory,
  deleteChapter,
  deleteOutlineItem,
  deleteSession,
  deleteStory,
  disconnectOpenRouter,
  disconnectGemini,
  ensureFreemiumMinimumAfterChange,
  findExistingChapterForOutlineItem,
  getAccountSummary,
  getChapterById,
  getOpenRouterSettingsRow,
  getGeminiSettingsRow,
  getOutlineItem,
  getSessionUser,
  getStoryDetail,
  getUserReadingProgress,
  getUserReadingState,
  listChapterRevisions,
  listOutline,
  listPrompts,
  listStories,
  mergeChapterIntoTarget,
  parseSelectedModelsJson,
  publishAllDraftChaptersForStory,
  recordChapterView,
  recordStoryView,
  replaceOutline,
  reorderOutline,
  resequenceChapters,
  resetStoryFreeChapterSelection,
  restoreChapterRevision,
  saveOpenRouterConnection,
  splitChapterAtLine,
  cancelUserSubscription,
  countAdmins,
  getAdminOverview,
  getBillingPlans,
  getCancellationQuote,
  getUserByEmail,
  getUserById,
  listAdminPayments,
  listAdminStories,
  listAdminUsers,
  listUserPayments,
  recordTestSubscriptionCheckout,
  syncOutlineWithChapters,
  saveGeminiApiKey,
  saveGenerationRating,
  savePrompt,
  setStoryFreeChapterIds,
  toggleChapterFreeForFreemium,
  toggleChapterReaction,
  toggleStoryReaction,
  touchPrompt,
  setUserChapterRead,
  setUserStoryRead,
  updateAdminUser,
  updateBillingPlans,
  updateChapter,
  updateOpenRouterSelectedModels,
  updateOutlineItem,
  updateStory,
  updateUserProfile,
  listAuditLogs,
  createContentReport,
  getOpenReportsCount,
  listContentReports,
  updateContentReport,
  getSiteConfig,
  updateSiteConfig,
  listPromoCodes,
  createPromoCode,
  updatePromoCode,
  deletePromoCode,
  validatePromoCode,
  upsertUserReadingPosition,
  verifyEmailLoginCode,
  getCachedChapterTranslation,
  saveCachedChapterTranslation,
  listUserBookshelves,
  setUserStoryShelf,
  listUserBookmarks,
  createUserBookmark,
  deleteUserBookmark,
  listUserHighlights,
  createUserHighlight,
  deleteUserHighlight,
  listChapterComments,
  getChapterCommentById,
  createChapterComment,
  deleteChapterComment,
  getUserReadingStats,
  setUserMonthlyGoal,
  getAuthorAnalytics,
  listScheduledChapters,
  setChapterSchedule,
  updateChapterReview,
  getAuthorFollowStatus,
  followAuthor,
  unfollowAuthor,
  notifyAuthorFollowers,
  listUserNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getStoryCollaboratorRole,
  listStoryCollaborators,
  findUserByIdentifier,
  addStoryCollaborator,
  removeStoryCollaborator,
} from './server/db.ts';
import { startScheduledPublishLoop } from './server/scheduler.ts';
import { createRequestLoggerMiddleware, recordAudit } from './server/logger.ts';
import {
  AIError,
  brainstormNextPaths,
  continueStoryContent,
  generateBookOutline,
  generateStoryContent,
  generateSvgPlate,
  runParagraphTool,
  translateChapterText,
} from './server/gemini.ts';
import {
  OpenRouterError,
  fetchOpenRouterFreeModels,
} from './server/openrouter.ts';
import {
  COVER_OPTIONS,
  OPENROUTER_PREFIX,
  getDefaultFreeChapterIds,
  getEffectiveFreeChapterIds,
  getFreeChapterCount,
  getFreemiumSequenceWarning,
  getMinFreeChapterCount,
  hasCustomFreemiumSelection,
  isChapterFreeInFreemium,
  isOpenRouterModelId,
} from './src/types.ts';
import type {
  AuthUser,
  OpenRouterConfigState,
  OpenRouterModelOption,
} from './src/types.ts';

const SESSION_COOKIE = 'kk_session';
const SESSION_COOKIE_MAX_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours

function parseCookies(header?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function getCookieOptions(req: express.Request, maxAge: number): express.CookieOptions {
  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] ?? '').includes('https');
  return {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
    maxAge,
  };
}

function getAuthUserFromReq(req: express.Request): AuthUser | null {
  return (req as express.Request & { user?: AuthUser | null }).user ?? null;
}

function getClientIpHash(req: express.Request): string {
  const rawForwarded = req.headers['x-forwarded-for'];
  const firstForwarded =
    typeof rawForwarded === 'string'
      ? rawForwarded.split(',')[0]?.trim()
      : Array.isArray(rawForwarded)
      ? rawForwarded[0]?.trim()
      : '';
  const rawIp = (firstForwarded || req.ip || req.socket.remoteAddress || 'unknown')
    .replace(/^::ffff:/, '')
    .trim();
  return crypto.createHash('sha256').update(`kk-ip-salt-v1:${rawIp}`).digest('hex').slice(0, 24);
}

function getActorKey(req: express.Request): string {
  const ipHash = getClientIpHash(req);
  const user = getAuthUserFromReq(req);
  if (user) {
    // Logged-in user: credentials (user ID) + hashed IP
    return `user:${user.id}:${ipHash}`;
  }
  // Anonymous visitor: hashed IP only
  return `anon:${ipHash}`;
}

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const user = getAuthUserFromReq(req);
  if (!user) {
    res.status(401).json({
      error: 'Please sign in to continue.',
      code: 'AUTH_REQUIRED',
      retryable: false,
    });
    return;
  }
  next();
}

function requireAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const user = getAuthUserFromReq(req);
  if (!user) {
    res.status(401).json({
      error: 'Please sign in as admin to edit stories or manage settings.',
      code: 'AUTH_REQUIRED',
      retryable: false,
    });
    return;
  }
  if (user.role !== 'admin') {
    res.status(403).json({
      error: 'Admin access is required to edit stories or manage settings.',
      code: 'ADMIN_REQUIRED',
      retryable: false,
    });
    return;
  }
  next();
}

function requireWriterOrAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const user = getAuthUserFromReq(req);
  if (!user) {
    res.status(401).json({
      error: 'Please sign in as a writer or admin to create or edit stories.',
      code: 'AUTH_REQUIRED',
      retryable: false,
    });
    return;
  }
  if (user.role !== 'admin' && user.role !== 'writer') {
    res.status(403).json({
      error: 'Writer or admin access is required for this action.',
      code: 'WRITER_REQUIRED',
      retryable: false,
    });
    return;
  }
  next();
}

function ensureCanManageStory(
  req: express.Request,
  res: express.Response,
  storyId: string
): ReturnType<typeof getStoryDetail> {
  const user = getAuthUserFromReq(req);
  if (!user) {
    res.status(401).json({
      error: 'Please sign in as a writer or admin to manage this story.',
      code: 'AUTH_REQUIRED',
      retryable: false,
    });
    return null;
  }
  const story = getStoryDetail(storyId);
  if (!story) {
    res.status(404).json({
      error: 'Story not found.',
      code: 'NOT_FOUND',
      retryable: false,
    });
    return null;
  }
  const isOwner = user.role === 'writer' && Boolean(story.ownerId) && story.ownerId === user.id;
  const collabRole = getStoryCollaboratorRole(storyId, user.id);
  const isCoAuthor = collabRole === 'co_author';
  if (user.role !== 'admin' && !isOwner && !isCoAuthor) {
    res.status(403).json({
      error: 'You can only edit or delete stories you created or co-author.',
      code: 'NOT_OWNER',
      retryable: false,
    });
    return null;
  }
  return story;
}

function ensureCanManageChapter(
  req: express.Request,
  res: express.Response,
  chapterId: string
): ReturnType<typeof getChapterById> {
  const chapter = getChapterById(chapterId);
  if (!chapter) {
    res.status(404).json({
      error: 'Chapter not found.',
      code: 'NOT_FOUND',
      retryable: false,
    });
    return null;
  }
  const allowedStory = ensureCanManageStory(req, res, chapter.storyId);
  if (!allowedStory) return null;
  return chapter;
}

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const MAX_COVER_BYTES = 3 * 1024 * 1024; // 3 MB
const SAFE_UPLOAD_FILENAME = /^cover_[a-zA-Z0-9-]+\.(png|jpg|webp|gif)$/;
const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

function detectImageExtension(buf: Buffer): 'png' | 'jpg' | 'webp' | 'gif' | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }
  if (
    buf.length >= 4 &&
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38
  ) {
    return 'gif';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

const safeCoverImageSchema = z
  .string()
  .max(500)
  .refine(
    (val) => {
      if (!val) return true;
      if (val.startsWith('/src/assets/images/')) return !val.includes('..');
      if (val.startsWith('/api/uploads/')) {
        return SAFE_UPLOAD_FILENAME.test(val.slice('/api/uploads/'.length));
      }
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'Cover image must be a built-in cover, an uploaded image, or an HTTP(S) image URL.' }
  );

const coverUploadSchema = z.object({
  dataUrl: z.string().min(20, 'No image data received.').max(5_000_000, 'Image file is too large.'),
});

const BUILT_IN_COVERS_PATH = path.resolve(process.cwd(), 'data', 'built-in-covers.json');

function readBuiltInCovers(): { label: string; path: string }[] {
  try {
    if (fs.existsSync(BUILT_IN_COVERS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(BUILT_IN_COVERS_PATH, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Fall back to the shipped editions if the settings file is unreadable.
  }
  return COVER_OPTIONS.map((cover) => ({ ...cover }));
}

function writeBuiltInCovers(covers: { label: string; path: string }[]): void {
  fs.mkdirSync(path.dirname(BUILT_IN_COVERS_PATH), { recursive: true });
  fs.writeFileSync(BUILT_IN_COVERS_PATH, JSON.stringify(covers, null, 2), 'utf8');
}

const builtInCoverSchema = z.object({
  label: z.string().trim().min(1).max(80),
  path: z.string().trim().max(500),
});
const builtInCoversSchema = z.array(builtInCoverSchema).max(100);

const audienceEnum = z.enum(['Children', 'Young Adult', 'Adult', 'Academic', 'General']);
const styleEnum = z.enum(['Formal', 'Conversational', 'Narrative', 'Descriptive', 'Persuasive']);
const lengthEnum = z.enum([
  'Too Short (150 - 300 words)',
  'Short (300 - 600 words)',
  'Medium (600 - 900 words)',
  'Long (900 - 1200 words)',
  'Too Long (1200 - 1500 words)',
]);
const chapterKindEnum = z.enum(['chapter', 'plot_twist', 'character_arc']);

const accessTierEnum = z.enum(['free', 'freemium', 'premium']);
const storyStatusEnum = z.enum(['draft', 'published', 'inactive']);

const coverCropSchema = z.object({
  zoom: z.number().min(1).max(2.5),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
});

const createStorySchema = z.object({
  title: z.string().trim().min(1, 'Story title is required.').max(180),
  synopsis: z.string().max(1500).optional(),
  coverImage: safeCoverImageSchema.optional(),
  coverCrop: coverCropSchema.optional(),
  genre: z.string().trim().max(80).optional(),
  authorName: z.string().trim().max(120).optional(),
  authorBio: z.string().max(800).optional(),
  characterDetails: z.string().max(4000).default(''),
  settingAtmosphere: z.string().max(3000).optional(),
  targetAudience: audienceEnum.default('General'),
  writingStyle: styleEnum.default('Descriptive'),
  storyLength: lengthEnum.default('Too Long (1200 - 1500 words)'),
  language: z.string().trim().min(1).max(60).default('English'),
  aiModel: z.string().trim().min(1).max(80).default('gemini-helium'),
  accessTier: accessTierEnum.default('free'),
  status: storyStatusEnum.optional(),
  isPublished: z.boolean().optional(),
});

const adminLoginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required.').max(100),
  password: z.string().min(1, 'Password is required.').max(200),
});

const requestCodeSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(180),
});

const verifyCodeSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(180),
  code: z.string().trim().regex(/^\d{4}$/, 'Enter the 4-digit code.'),
});

const readingProgressSchema = z.object({
  chapterId: z.string().trim().min(1).max(120).nullable().optional(),
  scrollPct: z.number().min(0).max(100),
});

const reactionSchema = z.object({
  reaction: z.enum(['like', 'dislike']),
});

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1, 'Display name cannot be empty.').max(120).optional(),
  bio: z.string().max(800).optional(),
});

const updateStorySchema = z.object({
  title: z.string().trim().min(1, 'Story title is required.').max(180).optional(),
  synopsis: z.string().max(1500).optional(),
  coverImage: safeCoverImageSchema.optional(),
  coverCrop: coverCropSchema.optional(),
  genre: z.string().trim().max(80).optional(),
  authorName: z.string().trim().max(120).optional(),
  authorBio: z.string().max(800).optional(),
  characterDetails: z.string().max(4000).optional(),
  settingAtmosphere: z.string().max(3000).optional(),
  targetAudience: audienceEnum.optional(),
  writingStyle: styleEnum.optional(),
  storyLength: lengthEnum.optional(),
  language: z.string().trim().min(1).max(60).optional(),
  aiModel: z.string().trim().min(1).max(80).optional(),
  accessTier: accessTierEnum.optional(),
  freeChapterIds: z.array(z.string().min(1)).optional(),
  resetFreeChapters: z.boolean().optional(),
  status: storyStatusEnum.optional(),
  isPublished: z.boolean().optional(),
  publishDraftChapters: z.boolean().optional(),
});

const toggleChapterFreeSchema = z.object({
  isFree: z.boolean(),
});

const createChapterSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().max(250_000).default(''),
  kind: chapterKindEnum.default('chapter'),
  isPublished: z.boolean().optional(),
});

const updateChapterSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content: z.string().max(250_000).optional(),
  kind: chapterKindEnum.optional(),
  isPublished: z.boolean().optional(),
  unpublishStory: z.boolean().optional(),
  saveAsDraft: z.boolean().optional(),
  discardDraft: z.boolean().optional(),
  saveRevisionNote: z.string().max(200).optional(),
});

const mergeSchema = z.object({
  targetChapterId: z.string().trim().min(1),
  deleteSource: z.boolean().default(true),
});

const splitSchema = z.object({
  title: z.string().trim().min(1).max(200),
  startLineNumber: z.number().int().min(2).max(250_000),
  content: z.string().max(250_000),
});

const reorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(1),
});

const promptSchema = z.object({
  promptText: z.string().trim().min(3).max(4000),
  mode: chapterKindEnum.default('chapter'),
  label: z.string().trim().max(120).optional(),
});

const generateStorySchema = z.object({
  storyId: z.string().trim().min(1),
  prompt: z.string().trim().min(3, 'Please enter a writing prompt.').max(4000),
  action: chapterKindEnum.default('chapter'),
  language: z.string().trim().min(1).max(60).default('English'),
  model: z.string().trim().min(1).max(80).default('gemini-helium'),
  savePromptToLibrary: z.boolean().default(true),
});

const paragraphToolSchema = z.object({
  storyId: z.string().trim().min(1),
  mode: z.enum(['generator', 'expander']),
  selectedText: z.string().trim().min(1, 'Select a passage or paragraph first.').max(15_000),
  surroundingContext: z.string().max(10_000).default(''),
  instruction: z.string().max(1000).default(''),
  expansionDepth: z.enum(['gentle', 'rich', 'immersive']).default('rich'),
  language: z.string().trim().min(1).max(60).default('English'),
  model: z.string().trim().min(1).max(80).default('gemini-helium'),
});

const svgPlateSchema = z.object({
  storyId: z.string().trim().min(1),
  scenePrompt: z.string().trim().min(3).max(1000),
  model: z.string().trim().min(1).max(80).default('gemini-helium'),
});

const continueStorySchema = z.object({
  storyId: z.string().trim().min(1),
  chapterId: z.string().trim().min(1).optional(),
  destination: z.enum(['append', 'new_chapter']).default('append'),
  direction: z.string().trim().min(3, 'Enter a continuation prompt before continuing.').max(4000),
  language: z.string().trim().min(1).max(60).default('English'),
  model: z.string().trim().min(1).max(80).default('gemini-helium'),
  savePromptToLibrary: z.boolean().default(true),
});

const brainstormSchema = z.object({
  storyId: z.string().trim().min(1),
  chapterId: z.string().trim().min(1).optional(),
  language: z.string().trim().min(1).max(60).default('English'),
  model: z.string().trim().min(1).max(80).default('gemini-helium'),
});

const generateOutlineSchema = z.object({
  storyId: z.string().trim().min(1),
  chapterCount: z.number().int().min(3).max(16).default(8),
  language: z.string().trim().min(1).max(60).default('English'),
  model: z.string().trim().min(1).max(80).default('gemini-helium'),
  prompt: z.string().trim().max(4000).optional(),
});

const reorderOutlineSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(1),
});

const populateOutlineSchema = z.object({
  chapterCount: z.number().int().min(3).max(16),
});

const outlineItemCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  arcStage: z.string().trim().max(80).optional(),
  summary: z.string().max(2000).optional(),
});

const outlineItemUpdateSchema = outlineItemCreateSchema.partial();

const draftOutlineSchema = z.object({
  language: z.string().trim().min(1).max(60).default('English'),
  model: z.string().trim().min(1).max(80).default('gemini-helium'),
  mode: z.enum(['create', 'replace', 'append']).optional(),
  targetChapterId: z.string().trim().min(1).optional(),
});

const openRouterConnectSchema = z.object({
  apiKey: z.string().trim().min(8, 'Please enter a valid OpenRouter API key.').max(300),
});

const openRouterModelSchema = z.object({
  id: z.string().trim().min(1).max(200),
  rawId: z.string().trim().min(1).max(200),
  label: z.string().trim().min(1).max(200),
  contextLength: z.number().int().positive().optional(),
  isFree: z.literal(true).default(true),
});

const openRouterSelectionSchema = z.object({
  selectedModels: z.array(openRouterModelSchema).max(500, 'Too many OpenRouter models were selected.'),
});

function getEffectiveOpenRouterAuth(): {
  apiKey: string;
  source: 'db' | 'none';
  selectedModels: OpenRouterModelOption[];
  lastSyncedAt: string | null;
} {
  const row = getOpenRouterSettingsRow();
  const dbKey = row?.api_key?.trim() ?? '';
  const selectedModels = row ? parseSelectedModelsJson(row.selected_models_json) : [];
  const lastSyncedAt = row?.last_synced_at ?? null;

  if (dbKey) {
    return { apiKey: dbKey, source: 'db', selectedModels, lastSyncedAt };
  }
  return { apiKey: '', source: 'none', selectedModels: [], lastSyncedAt: null };
}

function buildOpenRouterConfigState(): OpenRouterConfigState {
  const auth = getEffectiveOpenRouterAuth();
  return {
    connected: Boolean(auth.apiKey),
    source: auth.source,
    maskedKey: null,
    selectedModels: auth.selectedModels,
    lastSyncedAt: auth.lastSyncedAt,
  };
}

function buildGeminiConfigState(): {
  connected: boolean;
  source: 'db' | 'env' | 'none';
  maskedKey: string | null;
} {
  const dbKey = getGeminiSettingsRow()?.api_key?.trim() ?? '';
  if (dbKey) {
    return { connected: true, source: 'db', maskedKey: null };
  }
  const envKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (envKey && envKey !== 'MY_GEMINI_API_KEY') {
    return { connected: true, source: 'env', maskedKey: null };
  }
  return {
    connected: false,
    source: 'none',
    maskedKey: null,
  };
}

function resolveSupportedModel(requested: string): string {
  if (isOpenRouterModelId(requested)) {
    return requested;
  }
  const retired = new Set(['gemini-2.5-flash', 'gemini-2.5-pro']);
  return retired.has(requested) ? 'gemini-helium' : requested;
}

function handleRouteError(res: express.Response, err: unknown): void {
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: err.issues[0]?.message ?? 'Invalid request input.',
      code: 'VALIDATION_ERROR',
      retryable: false,
    });
    return;
  }
  if (err instanceof OpenRouterError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      retryable: err.retryable,
    });
    return;
  }
  if (err instanceof AIError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      retryable: err.retryable,
    });
    return;
  }
  console.error('Server error:', err);
  res.status(500).json({
    error: 'An unexpected server error occurred. Please try again.',
    code: 'INTERNAL_ERROR',
    retryable: true,
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('etag');
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '6mb' }));

  // Attach authenticated user (if valid 6-hour SQLite session cookie exists)
  app.use((req, _res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const user = getSessionUser(cookies[SESSION_COOKIE]);
    (req as express.Request & { user?: AuthUser | null }).user = user;
    next();
  });
  app.use(createRequestLoggerMiddleware());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', database: 'sqlite' });
  });

  // Authentication Routes (6-hour SQLite sessions)
  app.get('/api/auth/me', (req, res) => {
    res.json({ user: getAuthUserFromReq(req) });
  });

  const handleStaffLogin = (req: express.Request, res: express.Response) => {
    try {
      const parsed = adminLoginSchema.parse(req.body);
      const staff = authenticateStaff(parsed.username, parsed.password);
      if (!staff) {
        recordAudit(req, {
          actor: null,
          actorLabel: parsed.username,
          actorRole: null,
          category: 'auth',
          action: 'auth.staff_login_failed',
          targetType: 'user',
          targetId: parsed.username,
          summary: `Failed staff sign-in attempt for "${parsed.username}"`,
        });
        res.status(401).json({
          error: 'Invalid username or password.',
          code: 'INVALID_CREDENTIALS',
          retryable: false,
        });
        return;
      }
      if (staff.isBlocked) {
        recordAudit(req, {
          actor: staff,
          category: 'auth',
          action: 'auth.staff_login_blocked',
          targetType: 'user',
          targetId: staff.id,
          summary: `Blocked account "${staff.username ?? staff.id}" attempted sign-in`,
        });
        res.status(403).json({
          error: staff.blockedReason
            ? `Your account has been blocked: ${staff.blockedReason}`
            : 'Your account has been blocked by an administrator.',
          code: 'ACCOUNT_BLOCKED',
          retryable: false,
        });
        return;
      }
      const { token, expiresAt } = createSession(staff.id);
      res.cookie(SESSION_COOKIE, token, getCookieOptions(req, SESSION_COOKIE_MAX_AGE_MS));
      recordAudit(req, {
        actor: staff,
        category: 'auth',
        action: 'auth.staff_login_success',
        targetType: 'user',
        targetId: staff.id,
        summary: `${staff.role === 'admin' ? 'Admin' : 'Writer'} "${staff.username ?? staff.id}" signed in`,
      });
      res.json({ user: { ...staff, expiresAt } });
    } catch (err) {
      handleRouteError(res, err);
    }
  };

  app.post('/api/auth/writer-login', handleStaffLogin);

  app.post('/api/auth/request-code', (req, res) => {
    try {
      const parsed = requestCodeSchema.parse(req.body);
      const existing = getUserByEmail(parsed.email);
      if (existing && existing.is_blocked) {
        recordAudit(req, {
          actor: null,
          actorLabel: parsed.email.toLowerCase(),
          actorRole: 'reader',
          category: 'auth',
          action: 'auth.otp_request_blocked',
          targetType: 'user',
          targetId: existing.id,
          summary: `Blocked reader "${parsed.email.toLowerCase()}" requested sign-in code`,
        });
        res.status(403).json({
          error: existing.blocked_reason
            ? `Your account has been blocked: ${existing.blocked_reason}`
            : 'Your account has been blocked by an administrator.',
          code: 'ACCOUNT_BLOCKED',
          retryable: false,
        });
        return;
      }
      if (!existing && !getSiteConfig().allowReaderSignup) {
        res.status(403).json({
          error: 'New reader signups are currently paused by the administrator.',
          code: 'SIGNUP_DISABLED',
          retryable: false,
        });
        return;
      }
      const { expiresAt } = createEmailLoginCode(parsed.email);
      recordAudit(req, {
        actor: null,
        actorLabel: parsed.email.toLowerCase(),
        actorRole: 'reader',
        category: 'auth',
        action: 'auth.otp_requested',
        targetType: 'email',
        targetId: parsed.email.toLowerCase(),
        summary: `Reader OTP requested for ${parsed.email.toLowerCase()}`,
      });
      res.json({
        sent: true,
        email: parsed.email.toLowerCase(),
        expiresAt,
        mvpBypassHint: true,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/verify-code', (req, res) => {
    try {
      const parsed = verifyCodeSchema.parse(req.body);
      const user = verifyEmailLoginCode(parsed.email, parsed.code);
      if (!user) {
        recordAudit(req, {
          actor: null,
          actorLabel: parsed.email.toLowerCase(),
          actorRole: 'reader',
          category: 'auth',
          action: 'auth.otp_verify_failed',
          targetType: 'email',
          targetId: parsed.email.toLowerCase(),
          summary: `Invalid or expired OTP code for ${parsed.email.toLowerCase()}`,
        });
        res.status(401).json({
          error: 'Invalid or expired 4-digit code. Request a new code.',
          code: 'INVALID_CODE',
          retryable: false,
        });
        return;
      }
      if (user.isBlocked) {
        res.status(403).json({
          error: user.blockedReason
            ? `Your account has been blocked: ${user.blockedReason}`
            : 'Your account has been blocked by an administrator.',
          code: 'ACCOUNT_BLOCKED',
          retryable: false,
        });
        return;
      }
      const { token, expiresAt } = createSession(user.id);
      res.cookie(SESSION_COOKIE, token, getCookieOptions(req, SESSION_COOKIE_MAX_AGE_MS));
      recordAudit(req, {
        actor: user,
        category: 'auth',
        action: 'auth.otp_verify_success',
        targetType: 'user',
        targetId: user.id,
        summary: `Reader "${user.email ?? user.id}" signed in via email OTP`,
      });
      res.json({ user: { ...user, expiresAt } });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const user = getAuthUserFromReq(req);
    const cookies = parseCookies(req.headers.cookie);
    deleteSession(cookies[SESSION_COOKIE]);
    res.clearCookie(SESSION_COOKIE, getCookieOptions(req, 0));
    if (user) {
      recordAudit(req, {
        actor: user,
        category: 'auth',
        action: 'auth.logout',
        targetType: 'user',
        targetId: user.id,
        summary: `Signed out`,
      });
    }
    res.json({ ok: true });
  });

  // SQLite-backed per-user reading progress (strictly for signed-in users)
  app.get('/api/reading-progress/:storyId', (req, res) => {
    try {
      const user = getAuthUserFromReq(req);
      if (!user) {
        res.json({ progress: null });
        return;
      }
      const progress = getUserReadingProgress(user.id, req.params.storyId);
      res.json({ progress });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/reading-progress/:storyId', (req, res) => {
    try {
      const user = getAuthUserFromReq(req);
      if (!user) {
        res.status(401).json({
          error: 'Sign in to save reading progress.',
          code: 'AUTH_REQUIRED',
          retryable: false,
        });
        return;
      }
      const parsed = readingProgressSchema.parse(req.body);
      const story = getStoryDetail(req.params.storyId);
      if (!story) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const chapterId = parsed.chapterId ?? null;
      const progress = upsertUserReadingPosition(
        user.id,
        req.params.storyId,
        chapterId,
        parsed.scrollPct
      );
      res.json({ progress });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/account/reading-state', (req, res) => {
    try {
      const user = getAuthUserFromReq(req);
      if (!user) {
        res.status(401).json({
          error: 'Please sign in to view reading progress.',
          code: 'AUTH_REQUIRED',
          retryable: false,
        });
        return;
      }
      res.json(getUserReadingState(user.id));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  const storyReadBodySchema = z.object({ isRead: z.boolean() });
  app.post('/api/account/reading-state/story/:storyId', (req, res) => {
    try {
      const user = getAuthUserFromReq(req);
      if (!user) {
        res.status(401).json({
          error: 'Please sign in to update reading progress.',
          code: 'AUTH_REQUIRED',
          retryable: false,
        });
        return;
      }
      const story = getStoryDetail(req.params.storyId);
      if (!story) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const parsed = storyReadBodySchema.parse(req.body);
      res.json(setUserStoryRead(user.id, req.params.storyId, parsed.isRead));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  const chapterReadBodySchema = z.object({ storyId: z.string().min(1), isRead: z.boolean() });
  app.post('/api/account/reading-state/chapter/:chapterId', (req, res) => {
    try {
      const user = getAuthUserFromReq(req);
      if (!user) {
        res.status(401).json({
          error: 'Please sign in to update reading progress.',
          code: 'AUTH_REQUIRED',
          retryable: false,
        });
        return;
      }
      const parsed = chapterReadBodySchema.parse(req.body);
      const chapter = getChapterById(req.params.chapterId);
      if (!chapter || chapter.storyId !== parsed.storyId) {
        res.status(404).json({ error: 'Chapter not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      res.json(setUserChapterRead(user.id, parsed.storyId, req.params.chapterId, parsed.isRead));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Account Profile, Published Stories & Engagement Summary
  app.get('/api/account/summary', (req, res) => {
    try {
      const user = getAuthUserFromReq(req);
      if (!user) {
        res.status(401).json({
          error: 'Please sign in to view your account.',
          code: 'AUTH_REQUIRED',
          retryable: false,
        });
        return;
      }
      res.json(getAccountSummary(user, getActorKey(req)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/account/profile', (req, res) => {
    try {
      const user = getAuthUserFromReq(req);
      if (!user) {
        res.status(401).json({
          error: 'Please sign in to update your profile.',
          code: 'AUTH_REQUIRED',
          retryable: false,
        });
        return;
      }
      const parsed = updateProfileSchema.parse(req.body);
      const updated = updateUserProfile(user.id, parsed, user.expiresAt);
      if (!updated) {
        res.status(404).json({ error: 'Account not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      res.json({ user: updated });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Unique Views & Likes / Dislikes (deduped by credentials+IP when logged in, IP when anonymous)
  app.post('/api/stories/:id/view', (req, res) => {
    try {
      const story = getStoryDetail(req.params.id);
      if (!story) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      res.json(recordStoryView(req.params.id, getActorKey(req)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/stories/:id/reaction', (req, res) => {
    try {
      const story = getStoryDetail(req.params.id);
      if (!story) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      if (story.accessTier !== 'free' && !getAuthUserFromReq(req)) {
        res.status(401).json({
          error: 'Please sign in to react to Freemium or Premium stories.',
          code: 'AUTH_REQUIRED',
          retryable: false,
        });
        return;
      }
      const parsed = reactionSchema.parse(req.body);
      const stats = toggleStoryReaction(req.params.id, getActorKey(req), parsed.reaction);
      res.json({ stats });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/chapters/:id/view', (req, res) => {
    try {
      const chapter = getChapterById(req.params.id);
      if (!chapter) {
        res.status(404).json({ error: 'Chapter not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      res.json(recordChapterView(chapter.id, chapter.storyId, getActorKey(req)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/chapters/:id/reaction', (req, res) => {
    try {
      const chapter = getChapterById(req.params.id);
      if (!chapter) {
        res.status(404).json({ error: 'Chapter not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const story = getStoryDetail(chapter.storyId);
      if (story?.accessTier !== 'free' && !getAuthUserFromReq(req)) {
        res.status(401).json({
          error: 'Please sign in to react to Freemium or Premium stories.',
          code: 'AUTH_REQUIRED',
          retryable: false,
        });
        return;
      }
      const parsed = reactionSchema.parse(req.body);
      const stats = toggleChapterReaction(chapter.id, chapter.storyId, getActorKey(req), parsed.reaction);
      res.json({ stats });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/covers', (_req, res) => {
    res.json({ covers: readBuiltInCovers() });
  });

  app.put('/api/covers', requireAdmin, (req, res) => {
    try {
      const parsed = builtInCoversSchema.parse(req.body?.covers);
      writeBuiltInCovers(parsed);
      res.json({ covers: parsed });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Cover Image Uploads (stored locally in data/uploads alongside SQLite — Writer or Admin)
  app.post('/api/uploads/cover', requireWriterOrAdmin, (req, res) => {
    try {
      const parsed = coverUploadSchema.parse(req.body);
      const match = parsed.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({
          error: 'Only PNG, JPG, WebP, or GIF image files are supported.',
          code: 'INVALID_IMAGE_FORMAT',
          retryable: false,
        });
        return;
      }

      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length === 0 || buffer.length > MAX_COVER_BYTES) {
        res.status(400).json({
          error: 'Cover image must be 3 MB or smaller.',
          code: 'IMAGE_TOO_LARGE',
          retryable: false,
        });
        return;
      }

      const detectedExt = detectImageExtension(buffer);
      if (!detectedExt) {
        res.status(400).json({
          error: 'The uploaded file does not appear to be a valid PNG, JPG, WebP, or GIF image.',
          code: 'INVALID_IMAGE_BYTES',
          retryable: false,
        });
        return;
      }

      const filename = `cover_${crypto.randomUUID()}.${detectedExt}`;
      const targetPath = path.resolve(UPLOADS_DIR, filename);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.', code: 'BAD_PATH', retryable: false });
        return;
      }

      fs.writeFileSync(targetPath, buffer);
      res.status(201).json({
        url: `/api/uploads/${filename}`,
        filename,
        sizeBytes: buffer.length,
        storage: 'data/uploads',
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/uploads/cover', requireAdmin, (req, res) => {
    try {
      const url = typeof req.body?.url === 'string' ? req.body.url : '';
      let filePath: string;
      if (url.startsWith('/api/uploads/')) {
        const rawName = url.slice('/api/uploads/'.length);
        if (!SAFE_UPLOAD_FILENAME.test(rawName)) {
          res.status(400).json({ error: 'Invalid uploaded cover filename.', code: 'INVALID_DELETE', retryable: false });
          return;
        }
        filePath = path.resolve(UPLOADS_DIR, rawName);
        if (!filePath.startsWith(UPLOADS_DIR + path.sep)) {
          res.status(400).json({ error: 'Invalid upload path.', code: 'BAD_PATH', retryable: false });
          return;
        }
      } else if (url.startsWith('/src/assets/images/')) {
        const rawName = url.slice('/src/assets/images/'.length);
        if (!rawName || rawName.includes('/') || rawName.includes('\\') || rawName.includes('..')) {
          res.status(400).json({ error: 'Invalid built-in cover filename.', code: 'INVALID_DELETE', retryable: false });
          return;
        }
        filePath = path.resolve(process.cwd(), 'src', 'assets', 'images', rawName);
        const assetsDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
        if (!filePath.startsWith(assetsDir + path.sep)) {
          res.status(400).json({ error: 'Invalid built-in cover path.', code: 'BAD_PATH', retryable: false });
          return;
        }
      } else {
        res.status(400).json({ error: 'Only managed cover files can be deleted.', code: 'INVALID_DELETE', retryable: false });
        return;
      }
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      res.json({ deleted: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/uploads/:filename', (req, res) => {
    const rawName = String(req.params.filename ?? '');
    if (!SAFE_UPLOAD_FILENAME.test(rawName)) {
      res.status(404).json({ error: 'Image not found.', code: 'NOT_FOUND', retryable: false });
      return;
    }

    const filePath = path.resolve(UPLOADS_DIR, rawName);
    if (!filePath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Image not found.', code: 'NOT_FOUND', retryable: false });
      return;
    }

    const ext = rawName.split('.').pop()?.toLowerCase() ?? '';
    const mime = EXT_TO_MIME[ext] ?? 'application/octet-stream';
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  });

  // OpenRouter Provider Configuration (API key kept strictly server-side — Admin only)
  app.get('/api/providers/openrouter', requireWriterOrAdmin, (_req, res) => {
    try {
      res.json({ config: buildOpenRouterConfigState() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/providers/openrouter/connect', requireAdmin, async (req, res) => {
    try {
      const parsed = openRouterConnectSchema.parse(req.body);
      const availableModels = await fetchOpenRouterFreeModels(parsed.apiKey);

      const previous = getEffectiveOpenRouterAuth().selectedModels;
      const availableByRawId = new Map(availableModels.map((m) => [m.rawId, m]));
      const preserved = previous
        .map((m) => availableByRawId.get(m.rawId))
        .filter((m): m is OpenRouterModelOption => Boolean(m));

      const nextSelected = preserved.length > 0 ? preserved : availableModels;
      saveOpenRouterConnection(parsed.apiKey, nextSelected);

      res.json({
        config: buildOpenRouterConfigState(),
        availableModels,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/providers/openrouter/models', requireAdmin, async (_req, res) => {
    try {
      const auth = getEffectiveOpenRouterAuth();
      if (!auth.apiKey) {
        res.status(400).json({
          error: 'Connect your OpenRouter API key first to browse free models.',
          code: 'OPENROUTER_KEY_MISSING',
          retryable: false,
        });
        return;
      }
      const availableModels = await fetchOpenRouterFreeModels(auth.apiKey, {
        skipValidation: true,
      });
      res.json({
        availableModels,
        config: buildOpenRouterConfigState(),
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/providers/openrouter/catalog', requireWriterOrAdmin, async (_req, res) => {
    try {
      const auth = getEffectiveOpenRouterAuth();
      if (!auth.apiKey) {
        res.status(400).json({
          error: 'Connect your OpenRouter API key first to browse free models.',
          code: 'OPENROUTER_KEY_MISSING',
          retryable: false,
        });
        return;
      }
      const availableModels = await fetchOpenRouterFreeModels(auth.apiKey, {
        skipValidation: true,
      });
      res.json({ availableModels, config: buildOpenRouterConfigState() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/providers/openrouter/models', requireAdmin, (req, res) => {
    try {
      const auth = getEffectiveOpenRouterAuth();
      if (!auth.apiKey) {
        res.status(400).json({
          error: 'Connect your OpenRouter API key before selecting models.',
          code: 'OPENROUTER_KEY_MISSING',
          retryable: false,
        });
        return;
      }
      const parsed = openRouterSelectionSchema.parse(req.body);
      const normalized: OpenRouterModelOption[] = parsed.selectedModels.map((m) => {
        const rawId = m.rawId.trim();
        return {
          id: `${OPENROUTER_PREFIX}${rawId}`,
          rawId,
          label: m.label.trim(),
          contextLength: m.contextLength,
          isFree: true,
        };
      });
      updateOpenRouterSelectedModels(normalized);
      res.json({ config: buildOpenRouterConfigState() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/providers/openrouter', requireAdmin, (_req, res) => {
    try {
      disconnectOpenRouter();
      res.json({ config: buildOpenRouterConfigState() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/providers/gemini', requireAdmin, (_req, res) => {
    try {
      res.json({ config: buildGeminiConfigState() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/providers/gemini', requireAdmin, (req, res) => {
    try {
      const parsed = z.object({ apiKey: z.string().trim().min(8).max(300) }).parse(req.body);
      saveGeminiApiKey(parsed.apiKey);
      res.json({ config: buildGeminiConfigState() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/providers/gemini', requireAdmin, (_req, res) => {
    try {
      disconnectGemini();
      res.json({ config: buildGeminiConfigState() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/ai/rating', requireWriterOrAdmin, (req, res) => {
    try {
      const parsed = z.object({
        chapterId: z.string().trim().min(1),
        model: z.string().trim().min(1).max(120),
        rating: z.enum(['good', 'bad']),
      }).parse(req.body);
      const chapter = getChapterById(parsed.chapterId);
      if (!chapter) {
        res.status(404).json({ error: 'Chapter not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      if (!ensureCanManageStory(req, res, chapter.storyId)) return;
      const user = getAuthUserFromReq(req);
      if (!user) {
        res.status(401).json({ error: 'Please sign in.', code: 'AUTH_REQUIRED', retryable: false });
        return;
      }
      saveGenerationRating({
        chapterId: chapter.id,
        userId: user.id,
        modelId: parsed.model,
        rating: parsed.rating,
      });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Billing & Subscriptions (Stripe Test Mode Simulator + configurable admin pricing)
  const checkoutSchema = z.object({
    plan: z.enum(['monthly', 'yearly']),
    cardholderName: z.string().trim().max(120).optional().default(''),
    cardNumber: z.string().trim().max(24).optional().default(''),
    cardExpiry: z.string().trim().max(7).optional().default(''),
    cardCvc: z.string().trim().max(4).optional().default(''),
    promoCode: z.string().trim().max(40).optional(),
  });

  const validatePromoSchema = z.object({
    code: z.string().trim().min(1).max(40),
    plan: z.enum(['monthly', 'yearly']),
  });

  const updatePricingSchema = z.object({
    monthlyPriceCents: z.number().int().min(0).max(10_000_000).optional(),
    yearlyPriceCents: z.number().int().min(0).max(100_000_000).optional(),
    currency: z.enum(['USD', 'INR', 'EUR', 'GBP']).optional(),
    billingEnabled: z.boolean().optional(),
  });

  const createReportSchema = z.object({
    storyId: z.string().trim().min(1).max(120),
    chapterId: z.string().trim().max(120).optional().nullable(),
    reason: z.enum(['spam', 'harassment', 'copyright', 'formatting', 'other']),
    details: z.string().trim().max(1000).optional().default(''),
  });

  const updateReportSchema = z.object({
    status: z.enum(['open', 'in_review', 'resolved', 'dismissed']).optional(),
    adminNotes: z.string().trim().max(1000).optional(),
    moderationAction: z
      .enum(['none', 'unpublish_chapter', 'deactivate_story'])
      .optional()
      .default('none'),
  });

  const updateSiteConfigSchema = z.object({
    siteName: z.string().trim().min(1).max(60).optional(),
    tagline: z.string().trim().min(1).max(160).optional(),
    announcementBanner: z
      .object({
        enabled: z.boolean(),
        text: z.string().trim().max(280),
        tone: z.enum(['info', 'warning', 'success']),
      })
      .optional(),
    featuredCount: z.number().int().min(1).max(8).optional(),
    rotationSeconds: z.number().int().min(5).max(30).optional(),
    allowReaderSignup: z.boolean().optional(),
    maintenanceMode: z.boolean().optional(),
    maintenanceMessage: z.string().trim().max(320).optional(),
    enableComments: z.boolean().optional(),
    enableTranslation: z.boolean().optional(),
    enableReports: z.boolean().optional(),
    enableFollows: z.boolean().optional(),
    enableAiTools: z.boolean().optional(),
  });

  const createPromoSchema = z.object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(32)
      .regex(/^[A-Za-z0-9_-]+$/, 'Promo code can only contain letters, numbers, dashes, or underscores.'),
    discountType: z.enum(['percent', 'fixed_cents', 'trial_days', 'gift_months']),
    value: z.number().int().min(1).max(100_000),
    maxUses: z.number().int().min(1).max(1_000_000).nullable().optional(),
    expiresAt: z.string().trim().max(40).nullable().optional(),
    active: z.boolean().optional(),
    notes: z.string().trim().max(240).optional(),
  });

  const updatePromoSchema = z.object({
    active: z.boolean().optional(),
    maxUses: z.number().int().min(1).max(1_000_000).nullable().optional(),
    expiresAt: z.string().trim().max(40).nullable().optional(),
    notes: z.string().trim().max(240).optional(),
  });

  // Simple in-memory rate limiter for public report submissions (10 reports / 10 min per IP)
  const reportRateMap = new Map<string, number[]>();

  const updateAdminUserSchema = z.object({
    isBlocked: z.boolean().optional(),
    blockedReason: z.string().trim().max(300).optional(),
    role: z.enum(['admin', 'writer', 'reader']).optional(),
    subscriptionAction: z.enum(['grant_monthly', 'grant_yearly', 'revoke']).optional(),
  });

  const detectCardBrand = (digits: string): string => {
    if (digits.startsWith('4')) return 'Visa';
    if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'Mastercard';
    if (/^3[47]/.test(digits)) return 'Amex';
    if (/^6(?:011|5)/.test(digits)) return 'Discover';
    return 'Card';
  };

  app.get('/api/billing/plans', (_req, res) => {
    try {
      res.json({ plans: getBillingPlans() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/billing/subscription', (req, res) => {
    const user = getAuthUserFromReq(req);
    if (!user) {
      res.status(401).json({
        error: 'Sign in to view your subscription.',
        code: 'AUTH_REQUIRED',
        retryable: false,
      });
      return;
    }
    try {
      res.json({
        user,
        plans: getBillingPlans(),
        payments: listUserPayments(user.id, 10),
        cancellationQuote: getCancellationQuote(user.id),
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/billing/cancel-preview', (req, res) => {
    const user = getAuthUserFromReq(req);
    if (!user) {
      res.status(401).json({
        error: 'Sign in to preview cancellation details.',
        code: 'AUTH_REQUIRED',
        retryable: false,
      });
      return;
    }
    try {
      res.json({ quote: getCancellationQuote(user.id) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/billing/validate-promo', (req, res) => {
    const user = getAuthUserFromReq(req);
    if (!user) {
      res.status(401).json({
        error: 'Sign in to apply a promo code.',
        code: 'AUTH_REQUIRED',
        retryable: false,
      });
      return;
    }
    try {
      const parsed = validatePromoSchema.parse(req.body);
      const checked = validatePromoCode(parsed.code, parsed.plan, user.id);
      if (!checked.valid) {
        res.status(400).json({
          error: checked.error ?? 'Invalid promo code.',
          code: 'INVALID_PROMO',
          retryable: false,
        });
        return;
      }
      res.json({ promo: checked.result });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/billing/checkout', (req, res) => {
    const user = getAuthUserFromReq(req);
    if (!user) {
      res.status(401).json({
        error: 'Please sign in before subscribing.',
        code: 'AUTH_REQUIRED',
        retryable: false,
      });
      return;
    }
    try {
      const plans = getBillingPlans();
      if (!plans.billingEnabled) {
        res.status(400).json({
          error: 'Premium subscriptions are currently paused by the administrator.',
          code: 'BILLING_DISABLED',
          retryable: false,
        });
        return;
      }
      const parsed = checkoutSchema.parse(req.body);

      let promoIsFree = false;
      let normalizedPromoCode: string | undefined;
      if (parsed.promoCode && parsed.promoCode.trim()) {
        const promoCheck = validatePromoCode(parsed.promoCode, parsed.plan, user.id);
        if (!promoCheck.valid) {
          res.status(400).json({
            error: promoCheck.error ?? 'Invalid promo code.',
            code: 'INVALID_PROMO',
            retryable: false,
          });
          return;
        }
        normalizedPromoCode = promoCheck.result.code;
        promoIsFree = promoCheck.result.finalAmountCents === 0;
      }

      let digits = '';
      let cardBrand = 'Promo';
      let cardLast4 = '0000';
      let isDeclinedTestCard = false;

      if (!promoIsFree) {
        if (!parsed.cardholderName || parsed.cardholderName.trim().length < 2) {
          res.status(400).json({
            error: 'Enter the cardholder name.',
            code: 'INVALID_CARDHOLDER',
            retryable: false,
          });
          return;
        }
        digits = parsed.cardNumber.replace(/\D/g, '');
        if (digits.length < 13 || digits.length > 19) {
          res.status(400).json({
            error: 'Enter a valid card number.',
            code: 'INVALID_CARD',
            retryable: false,
          });
          return;
        }
        const expiryMatch = parsed.cardExpiry
          .replace(/\s+/g, '')
          .match(/^(\d{2})\/?(\d{2}|\d{4})$/);
        if (!expiryMatch) {
          res.status(400).json({
            error: 'Enter expiry as MM/YY.',
            code: 'INVALID_EXPIRY',
            retryable: false,
          });
          return;
        }
        const expMonth = Number(expiryMatch[1]);
        const rawYear = Number(expiryMatch[2]);
        const expYear = rawYear < 100 ? 2000 + rawYear : rawYear;
        const now = new Date();
        if (
          expMonth < 1 ||
          expMonth > 12 ||
          expYear < now.getUTCFullYear() ||
          (expYear === now.getUTCFullYear() && expMonth < now.getUTCMonth() + 1)
        ) {
          res.status(400).json({
            error: 'Card expiry date is in the past.',
            code: 'CARD_EXPIRED',
            retryable: false,
          });
          return;
        }
        if (!/^\d{3,4}$/.test(parsed.cardCvc)) {
          res.status(400).json({
            error: 'Enter a valid 3 or 4 digit CVC.',
            code: 'INVALID_CVC',
            retryable: false,
          });
          return;
        }

        isDeclinedTestCard = digits === '4000000000000002' || digits.endsWith('0002');
        cardBrand = detectCardBrand(digits);
        cardLast4 = digits.slice(-4);
      }

      // Never store raw card number or CVV — only brand + last 4 digits
      const result = recordTestSubscriptionCheckout({
        userId: user.id,
        plan: parsed.plan,
        cardBrand,
        cardLast4,
        succeed: !isDeclinedTestCard,
        sessionExpiresAt: user.expiresAt,
        promoCode: normalizedPromoCode,
      });
      if (!result) {
        res.status(404).json({ error: 'Account not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }

      if (isDeclinedTestCard) {
        res.status(402).json({
          error: 'Your card was declined. Please check your details or try another card.',
          code: 'CARD_DECLINED',
          retryable: false,
          payment: result.payment,
        });
        return;
      }

      if (result.appliedPromo) {
        recordAudit(req, {
          actor: user,
          category: 'billing',
          action: 'billing.promo_redeemed',
          targetType: 'promo_code',
          targetId: result.appliedPromo.code,
          summary: `Redeemed promo "${result.appliedPromo.code}" on ${parsed.plan} plan`,
          metadata: {
            plan: parsed.plan,
            discountCents: result.appliedPromo.discountCents,
            finalAmountCents: result.appliedPromo.finalAmountCents,
            bonusDays: result.appliedPromo.bonusDays,
          },
        });
      }

      res.status(201).json({
        user: result.user,
        payment: result.payment,
        appliedPromo: result.appliedPromo,
        plans,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/billing/cancel', (req, res) => {
    const user = getAuthUserFromReq(req);
    if (!user) {
      res.status(401).json({
        error: 'Sign in to manage your subscription.',
        code: 'AUTH_REQUIRED',
        retryable: false,
      });
      return;
    }
    try {
      const result = cancelUserSubscription(user.id, user.expiresAt);
      if (!result) {
        res.status(404).json({ error: 'Account not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Admin Dashboard Routes
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    try {
      res.json({ overview: getAdminOverview() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/admin/users', requireAdmin, (req, res) => {
    try {
      res.json(
        listAdminUsers({
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
          role: typeof req.query.role === 'string' ? req.query.role : undefined,
          status: typeof req.query.status === 'string' ? req.query.status : undefined,
          page: Number(req.query.page ?? 1),
          pageSize: Number(req.query.pageSize ?? 10),
        })
      );
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/admin/users/:id', requireAdmin, (req, res) => {
    try {
      const actor = getAuthUserFromReq(req)!;
      const target = getUserById(req.params.id);
      if (!target) {
        res.status(404).json({ error: 'User not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const parsed = updateAdminUserSchema.parse(req.body);
      if (target.id === actor.id && parsed.isBlocked === true) {
        res.status(400).json({
          error: 'You cannot block your own admin account.',
          code: 'SELF_BLOCK_FORBIDDEN',
          retryable: false,
        });
        return;
      }
      if (target.id === actor.id && parsed.role && parsed.role !== 'admin') {
        res.status(400).json({
          error: 'You cannot remove admin privileges from your own account.',
          code: 'SELF_DEMOTE_FORBIDDEN',
          retryable: false,
        });
        return;
      }
      if (
        target.role === 'admin' &&
        (parsed.isBlocked === true || (parsed.role && parsed.role !== 'admin')) &&
        countAdmins() <= 1
      ) {
        res.status(400).json({
          error: 'At least one active admin account must remain.',
          code: 'LAST_ADMIN',
          retryable: false,
        });
        return;
      }

      const updated = updateAdminUser(target.id, parsed);
      recordAudit(req, {
        actor,
        category: 'admin',
        action: 'admin.user_updated',
        targetType: 'user',
        targetId: target.id,
        summary: `Updated user "${target.display_name || target.username || target.email || target.id}"`,
        metadata: parsed as Record<string, unknown>,
      });
      res.json({ user: updated });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/admin/stories', requireAdmin, (req, res) => {
    try {
      res.json(
        listAdminStories({
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
          status: typeof req.query.status === 'string' ? req.query.status : undefined,
          accessTier: typeof req.query.accessTier === 'string' ? req.query.accessTier : undefined,
          page: Number(req.query.page ?? 1),
          pageSize: Number(req.query.pageSize ?? 10),
        })
      );
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/admin/pricing', requireAdmin, (_req, res) => {
    try {
      res.json({ plans: getBillingPlans() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/admin/pricing', requireAdmin, (req, res) => {
    try {
      const parsed = updatePricingSchema.parse(req.body);
      if (
        parsed.monthlyPriceCents !== undefined &&
        parsed.yearlyPriceCents !== undefined &&
        parsed.yearlyPriceCents < parsed.monthlyPriceCents
      ) {
        res.status(400).json({
          error: 'Yearly price should be greater than or equal to the monthly price.',
          code: 'INVALID_PRICING',
          retryable: false,
        });
        return;
      }
      const plans = updateBillingPlans(parsed);
      recordAudit(req, {
        category: 'billing',
        action: 'admin.pricing_updated',
        targetType: 'billing_plans',
        targetId: 'default',
        summary: 'Updated platform subscription pricing',
        metadata: parsed as Record<string, unknown>,
      });
      res.json({ plans });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/admin/payments', requireAdmin, (req, res) => {
    try {
      res.json(
        listAdminPayments({
          page: Number(req.query.page ?? 1),
          pageSize: Number(req.query.pageSize ?? 10),
        })
      );
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/admin/logs', requireAdmin, (req, res) => {
    try {
      res.json(
        listAuditLogs({
          category: typeof req.query.category === 'string' ? req.query.category : undefined,
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
          actor: typeof req.query.actor === 'string' ? req.query.actor : undefined,
          from: typeof req.query.from === 'string' ? req.query.from : undefined,
          to: typeof req.query.to === 'string' ? req.query.to : undefined,
          page: Number(req.query.page ?? 1),
          pageSize: Number(req.query.pageSize ?? 20),
        })
      );
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Public site configuration & feature flags (safe public fields only)
  app.get('/api/site-config', (_req, res) => {
    try {
      res.json({ config: getSiteConfig() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Reader content reporting endpoint (rate-limited for public callers)
  app.post('/api/reports', (req, res) => {
    try {
      if (!getSiteConfig().enableReports) {
        res.status(403).json({
          error: 'Content reporting is currently disabled.',
          code: 'REPORTS_DISABLED',
          retryable: false,
        });
        return;
      }
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const now = Date.now();
      const windowMs = 10 * 60 * 1000;
      const recent = (reportRateMap.get(ip) ?? []).filter((ts) => now - ts < windowMs);
      if (recent.length >= 10) {
        res.status(429).json({
          error: 'Too many reports submitted recently. Please try again later.',
          code: 'RATE_LIMITED',
          retryable: true,
        });
        return;
      }
      recent.push(now);
      reportRateMap.set(ip, recent);

      const parsed = createReportSchema.parse(req.body);
      const story = getStoryDetail(parsed.storyId);
      if (!story) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const actor = getAuthUserFromReq(req);
      const report = createContentReport({
        storyId: parsed.storyId,
        chapterId: parsed.chapterId ?? null,
        reporterUserId: actor?.id ?? null,
        reporterLabel:
          actor?.displayName || actor?.username || actor?.email || 'Anonymous reader',
        reason: parsed.reason,
        details: parsed.details,
      });
      recordAudit(req, {
        actor,
        category: 'moderation',
        action: 'report.created',
        targetType: parsed.chapterId ? 'chapter' : 'story',
        targetId: parsed.chapterId ?? parsed.storyId,
        summary: `Reported "${story.title}" (${parsed.reason})`,
        metadata: { reportId: report.id, reason: parsed.reason },
      });
      res.status(201).json({ report });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Admin Content Moderation Queue
  app.get('/api/admin/reports', requireAdmin, (req, res) => {
    try {
      res.json(
        listContentReports({
          status: typeof req.query.status === 'string' ? req.query.status : undefined,
          reason: typeof req.query.reason === 'string' ? req.query.reason : undefined,
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
          page: Number(req.query.page ?? 1),
          pageSize: Number(req.query.pageSize ?? 15),
        })
      );
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/admin/reports/open-count', requireAdmin, (_req, res) => {
    try {
      res.json({ openCount: getOpenReportsCount() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/admin/reports/:id', requireAdmin, (req, res) => {
    try {
      const actor = getAuthUserFromReq(req)!;
      const parsed = updateReportSchema.parse(req.body);
      const result = updateContentReport(req.params.id, {
        status: parsed.status,
        adminNotes: parsed.adminNotes,
        resolvedBy: actor.displayName || actor.username || actor.email || actor.id,
        moderationAction: parsed.moderationAction,
      });
      if (!result) {
        res.status(404).json({ error: 'Report not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      recordAudit(req, {
        actor,
        category: 'moderation',
        action:
          result.actionApplied !== 'none'
            ? `moderation.${result.actionApplied}`
            : 'moderation.report_updated',
        targetType: 'report',
        targetId: result.report.id,
        summary: `Updated report for "${result.report.storyTitle || result.report.storyId}" → ${result.report.status}${result.actionApplied !== 'none' ? ` (${result.actionApplied})` : ''}`,
        metadata: {
          status: result.report.status,
          moderationAction: result.actionApplied,
          storyId: result.report.storyId,
          chapterId: result.report.chapterId,
        },
      });
      res.json({
        report: result.report,
        actionApplied: result.actionApplied,
        openCount: getOpenReportsCount(),
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Admin Site-Wide Settings & Feature Flags
  app.get('/api/admin/settings', requireAdmin, (_req, res) => {
    try {
      res.json({ config: getSiteConfig() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/admin/settings', requireAdmin, (req, res) => {
    try {
      const actor = getAuthUserFromReq(req)!;
      const parsed = updateSiteConfigSchema.parse(req.body);
      const config = updateSiteConfig(
        parsed,
        actor.displayName || actor.username || actor.email || actor.id
      );
      recordAudit(req, {
        actor,
        category: 'settings',
        action: 'admin.settings_updated',
        targetType: 'site_settings',
        targetId: 'site_config',
        summary: 'Updated site-wide configuration & feature flags',
        metadata: parsed as Record<string, unknown>,
      });
      res.json({ config });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Admin Promo Codes & Gifts
  app.get('/api/admin/promos', requireAdmin, (_req, res) => {
    try {
      res.json({ promos: listPromoCodes() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/admin/promos', requireAdmin, (req, res) => {
    try {
      const actor = getAuthUserFromReq(req)!;
      const parsed = createPromoSchema.parse(req.body);
      if (parsed.discountType === 'percent' && parsed.value > 100) {
        res.status(400).json({
          error: 'Percentage discount cannot exceed 100%.',
          code: 'INVALID_PROMO_VALUE',
          retryable: false,
        });
        return;
      }
      const promo = createPromoCode({
        ...parsed,
        createdBy: actor.displayName || actor.username || actor.email || actor.id,
      });
      recordAudit(req, {
        actor,
        category: 'billing',
        action: 'admin.promo_created',
        targetType: 'promo_code',
        targetId: promo.id,
        summary: `Created promo code "${promo.code}" (${promo.discountType}: ${promo.value})`,
        metadata: { code: promo.code, discountType: promo.discountType, value: promo.value },
      });
      res.status(201).json({ promo });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE constraint failed')) {
        res.status(409).json({
          error: 'A promo code with that name already exists.',
          code: 'DUPLICATE_PROMO',
          retryable: false,
        });
        return;
      }
      handleRouteError(res, err);
    }
  });

  app.patch('/api/admin/promos/:id', requireAdmin, (req, res) => {
    try {
      const actor = getAuthUserFromReq(req)!;
      const parsed = updatePromoSchema.parse(req.body);
      const promo = updatePromoCode(req.params.id, parsed);
      if (!promo) {
        res.status(404).json({ error: 'Promo code not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      recordAudit(req, {
        actor,
        category: 'billing',
        action: 'admin.promo_updated',
        targetType: 'promo_code',
        targetId: promo.id,
        summary: `Updated promo code "${promo.code}" (${promo.active ? 'active' : 'paused'})`,
        metadata: parsed as Record<string, unknown>,
      });
      res.json({ promo });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/admin/promos/:id', requireAdmin, (req, res) => {
    try {
      const actor = getAuthUserFromReq(req)!;
      const deleted = deletePromoCode(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Promo code not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      recordAudit(req, {
        actor,
        category: 'billing',
        action: 'admin.promo_deleted',
        targetType: 'promo_code',
        targetId: req.params.id,
        summary: `Deleted promo code "${req.params.id}"`,
      });
      res.json({ deleted: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ---------- Phase 2: Reader Experience & Retention Routes ----------

  const translateChapterSchema = z.object({
    targetLang: z.string().trim().min(2).max(40),
  });

  const shelfSchema = z.object({
    shelf: z.enum(['want_to_read', 'reading', 'favorites']),
  });

  const createBookmarkSchema = z.object({
    storyId: z.string().min(1),
    chapterId: z.string().min(1),
    paragraphIndex: z.number().int().min(0).max(5000).default(0),
    snippet: z.string().max(400).default(''),
    note: z.string().max(400).default(''),
  });

  const createHighlightSchema = z.object({
    storyId: z.string().min(1),
    chapterId: z.string().min(1),
    startOffset: z.number().int().min(0).default(0),
    endOffset: z.number().int().min(0).default(0),
    text: z.string().trim().min(1).max(2000),
    color: z.enum(['amber', 'teal', 'rose', 'sky']).default('amber'),
    note: z.string().max(400).default(''),
  });

  const createCommentSchema = z.object({
    body: z.string().trim().min(1).max(2000),
    parentId: z.string().min(1).nullable().optional(),
  });

  const reportCommentSchema = z.object({
    reason: z.enum(['spam', 'harassment', 'copyright', 'formatting', 'other']).default('harassment'),
    details: z.string().max(600).default(''),
  });

  const readingGoalSchema = z.object({
    monthlyGoal: z.number().int().min(1).max(300),
  });

  app.post('/api/chapters/:id/translate', async (req, res) => {
    try {
      if (!getSiteConfig().enableTranslation) {
        res.status(403).json({
          error: 'Chapter translation is currently disabled.',
          code: 'TRANSLATION_DISABLED',
          retryable: false,
        });
        return;
      }
      const { targetLang } = translateChapterSchema.parse(req.body);
      const chapter = getChapterById(req.params.id);
      if (!chapter) {
        res.status(404).json({ error: 'Chapter not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const contentHash = crypto
        .createHash('sha256')
        .update(`${chapter.title}\n---\n${chapter.content}`)
        .digest('hex')
        .slice(0, 24);

      const cached = getCachedChapterTranslation(chapter.id, targetLang, contentHash);
      if (cached) {
        res.json({
          translation: {
            chapterId: chapter.id,
            targetLang,
            title: cached.translatedTitle,
            content: cached.translatedContent,
            cached: true,
            provider: 'cache',
          },
        });
        return;
      }

      const geminiState = buildGeminiConfigState();
      const openRouterAuth = getEffectiveOpenRouterAuth();
      let model = resolveSupportedModel('gemini-helium');
      let openRouterApiKey: string | undefined;

      if (!geminiState.connected && openRouterAuth.apiKey && openRouterAuth.selectedModels.length > 0) {
        model = openRouterAuth.selectedModels[0].id;
        openRouterApiKey = openRouterAuth.apiKey;
      } else if (!geminiState.connected && !openRouterAuth.apiKey) {
        res.status(503).json({
          error: 'Server translation is unavailable right now. Please configure an AI provider or use a browser with on-device translation.',
          code: 'TRANSLATION_UNAVAILABLE',
          retryable: false,
        });
        return;
      }

      const result = await translateChapterText({
        title: chapter.title,
        content: chapter.content,
        targetLang,
        model,
        openRouterApiKey,
      });

      saveCachedChapterTranslation({
        chapterId: chapter.id,
        targetLang,
        contentHash,
        translatedTitle: result.translatedTitle,
        translatedContent: result.translatedContent,
        provider: 'server_ai',
      });

      res.json({
        translation: {
          chapterId: chapter.id,
          targetLang,
          title: result.translatedTitle,
          content: result.translatedContent,
          cached: false,
          provider: 'server_ai',
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Bookshelves
  app.get('/api/account/bookshelf', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      res.json({ entries: listUserBookshelves(user.id) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/account/bookshelf/:storyId', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const story = getStoryDetail(req.params.storyId);
      if (!story) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const { shelf } = shelfSchema.parse(req.body);
      setUserStoryShelf(user.id, story.id, shelf);
      res.json({ storyId: story.id, shelf });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/account/bookshelf/:storyId', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      setUserStoryShelf(user.id, req.params.storyId, null);
      res.json({ storyId: req.params.storyId, shelf: null });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Bookmarks
  app.get('/api/account/bookmarks', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const chapterId = typeof req.query.chapterId === 'string' ? req.query.chapterId : undefined;
      res.json({ bookmarks: listUserBookmarks(user.id, chapterId) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/account/bookmarks', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const parsed = createBookmarkSchema.parse(req.body);
      const chapter = getChapterById(parsed.chapterId);
      if (!chapter || chapter.storyId !== parsed.storyId) {
        res.status(404).json({ error: 'Chapter not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const bookmark = createUserBookmark({
        userId: user.id,
        ...parsed,
      });
      res.status(201).json({ bookmark });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/account/bookmarks/:id', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const ok = deleteUserBookmark(user.id, req.params.id);
      if (!ok) {
        res.status(404).json({ error: 'Bookmark not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Highlights
  app.get('/api/account/highlights', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const chapterId = typeof req.query.chapterId === 'string' ? req.query.chapterId : undefined;
      res.json({ highlights: listUserHighlights(user.id, chapterId) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/account/highlights', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const parsed = createHighlightSchema.parse(req.body);
      const chapter = getChapterById(parsed.chapterId);
      if (!chapter || chapter.storyId !== parsed.storyId) {
        res.status(404).json({ error: 'Chapter not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const highlight = createUserHighlight({
        userId: user.id,
        ...parsed,
      });
      res.status(201).json({ highlight });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/account/highlights/:id', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const ok = deleteUserHighlight(user.id, req.params.id);
      if (!ok) {
        res.status(404).json({ error: 'Highlight not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Reading stats & monthly goal
  app.get('/api/account/reading-stats', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      res.json({ stats: getUserReadingStats(user.id) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/account/reading-goal', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const { monthlyGoal } = readingGoalSchema.parse(req.body);
      const savedGoal = setUserMonthlyGoal(user.id, monthlyGoal);
      res.json({ monthlyGoal: savedGoal, stats: getUserReadingStats(user.id) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Chapter comments & discussions
  app.get('/api/chapters/:id/comments', (req, res) => {
    try {
      if (!getSiteConfig().enableComments) {
        res.json({ comments: [], enabled: false });
        return;
      }
      const chapter = getChapterById(req.params.id);
      if (!chapter) {
        res.status(404).json({ error: 'Chapter not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      res.json({ comments: listChapterComments(chapter.id), enabled: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/chapters/:id/comments', requireAuth, (req, res) => {
    try {
      if (!getSiteConfig().enableComments) {
        res.status(403).json({
          error: 'Chapter comments are currently disabled.',
          code: 'COMMENTS_DISABLED',
          retryable: false,
        });
        return;
      }
      const user = getAuthUserFromReq(req)!;
      const chapter = getChapterById(req.params.id);
      if (!chapter) {
        res.status(404).json({ error: 'Chapter not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const parsed = createCommentSchema.parse(req.body);
      let parentId: string | null = null;
      if (parsed.parentId) {
        const parent = getChapterCommentById(parsed.parentId);
        if (!parent || parent.chapterId !== chapter.id) {
          res.status(404).json({ error: 'Parent comment not found.', code: 'NOT_FOUND', retryable: false });
          return;
        }
        // Keep threads strictly one level deep
        parentId = parent.parentId ? parent.parentId : parent.id;
      }
      const comment = createChapterComment({
        storyId: chapter.storyId,
        chapterId: chapter.id,
        userId: user.id,
        parentId,
        body: parsed.body,
      });
      recordAudit(req, {
        actor: user,
        category: 'moderation',
        action: 'comment.created',
        targetType: 'comment',
        targetId: comment.id,
        summary: `Commented on chapter "${chapter.title}"`,
        metadata: { storyId: chapter.storyId, chapterId: chapter.id, parentId },
      });
      res.status(201).json({ comment });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/comments/:id', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const comment = getChapterCommentById(req.params.id);
      if (!comment) {
        res.status(404).json({ error: 'Comment not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const canDelete =
        user.role === 'admin' ||
        comment.userId === user.id ||
        Boolean(comment.storyOwnerId && comment.storyOwnerId === user.id);
      if (!canDelete) {
        res.status(403).json({ error: 'You cannot delete this comment.', code: 'FORBIDDEN', retryable: false });
        return;
      }
      deleteChapterComment(comment.id);
      recordAudit(req, {
        actor: user,
        category: 'moderation',
        action: 'comment.deleted',
        targetType: 'comment',
        targetId: comment.id,
        summary: `Deleted comment "${comment.id}"`,
        metadata: { storyId: comment.storyId, chapterId: comment.chapterId },
      });
      res.json({ deleted: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/comments/:id/report', requireAuth, (req, res) => {
    try {
      if (!getSiteConfig().enableReports) {
        res.status(403).json({
          error: 'Reporting is currently disabled.',
          code: 'REPORTS_DISABLED',
          retryable: false,
        });
        return;
      }
      const user = getAuthUserFromReq(req)!;
      const comment = getChapterCommentById(req.params.id);
      if (!comment) {
        res.status(404).json({ error: 'Comment not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const parsed = reportCommentSchema.parse(req.body ?? {});
      const snippet = comment.body.slice(0, 140);
      const report = createContentReport({
        storyId: comment.storyId,
        chapterId: comment.chapterId,
        reporterUserId: user.id,
        reporterLabel: user.displayName || user.username || user.email || 'Reader',
        reason: parsed.reason,
        details: `[Comment ${comment.id}] ${snippet}${parsed.details ? ` — ${parsed.details}` : ''}`,
      });
      recordAudit(req, {
        actor: user,
        category: 'moderation',
        action: 'comment.reported',
        targetType: 'comment',
        targetId: comment.id,
        summary: `Reported comment in moderation queue (${parsed.reason})`,
        metadata: { reportId: report.id, reason: parsed.reason },
      });
      res.status(201).json({ report });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ---------- Phase 3: Author & Creator Tools Routes ----------

  const scheduleChapterSchema = z.object({
    scheduledPublishAt: z.string().datetime({ offset: true }).or(z.string().min(10)).nullable(),
  });

  const reviewChapterSchema = z.object({
    reviewStatus: z.enum(['none', 'in_review', 'changes_requested', 'approved']),
    reviewNotes: z.string().max(1000).default(''),
  });

  const addCollaboratorSchema = z.object({
    identifier: z.string().trim().min(2).max(160),
    role: z.enum(['co_author', 'editor']).default('co_author'),
  });

  app.get('/api/author/analytics', requireWriterOrAdmin, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      res.json({ analytics: getAuthorAnalytics({ id: user.id, role: user.role }) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/author/schedule', requireWriterOrAdmin, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      res.json({ items: listScheduledChapters({ id: user.id, role: user.role }) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/chapters/:id/schedule', requireWriterOrAdmin, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const chapter = getChapterById(req.params.id);
      if (!chapter) {
        res.status(404).json({ error: 'Chapter not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      if (!ensureCanManageStory(req, res, chapter.storyId)) return;
      const parsed = scheduleChapterSchema.parse(req.body);
      let normalizedIso: string | null = null;
      if (parsed.scheduledPublishAt) {
        const dt = new Date(parsed.scheduledPublishAt);
        if (Number.isNaN(dt.getTime())) {
          res.status(400).json({ error: 'Invalid schedule date/time.', code: 'INVALID_DATE', retryable: false });
          return;
        }
        normalizedIso = dt.toISOString();
      }
      const item = setChapterSchedule(chapter.id, normalizedIso);
      recordAudit(req, {
        actor: user,
        category: 'story',
        action: normalizedIso ? 'chapter.scheduled' : 'chapter.schedule_cleared',
        targetType: 'chapter',
        targetId: chapter.id,
        summary: normalizedIso
          ? `Scheduled "${chapter.title}" for ${normalizedIso}`
          : `Cleared schedule for "${chapter.title}"`,
        metadata: { storyId: chapter.storyId, scheduledPublishAt: normalizedIso },
      });
      res.json({ item });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/chapters/:id/review', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const chapter = getChapterById(req.params.id);
      if (!chapter) {
        res.status(404).json({ error: 'Chapter not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const story = getStoryDetail(chapter.storyId);
      if (!story) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const isOwner = Boolean(story.ownerId) && story.ownerId === user.id;
      const collabRole = getStoryCollaboratorRole(story.id, user.id);
      const canReview = user.role === 'admin' || isOwner || collabRole === 'co_author' || collabRole === 'editor';
      if (!canReview) {
        res.status(403).json({ error: 'Not authorized to review this chapter.', code: 'FORBIDDEN', retryable: false });
        return;
      }
      const parsed = reviewChapterSchema.parse(req.body);
      const item = updateChapterReview(chapter.id, parsed.reviewStatus, parsed.reviewNotes);
      recordAudit(req, {
        actor: user,
        category: 'story',
        action: 'chapter.review_updated',
        targetType: 'chapter',
        targetId: chapter.id,
        summary: `Set review status of "${chapter.title}" to ${parsed.reviewStatus}`,
        metadata: { storyId: story.id, reviewStatus: parsed.reviewStatus },
      });
      res.json({ item });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Author follows
  app.get('/api/authors/:authorId/follow-status', (req, res) => {
    try {
      const user = getAuthUserFromReq(req);
      res.json({ status: getAuthorFollowStatus(req.params.authorId, user?.id ?? null) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/authors/:authorId/follow', requireAuth, (req, res) => {
    try {
      if (!getSiteConfig().enableFollows) {
        res.status(403).json({ error: 'Author follows are currently disabled.', code: 'FOLLOWS_DISABLED', retryable: false });
        return;
      }
      const user = getAuthUserFromReq(req)!;
      const status = followAuthor(user.id, req.params.authorId);
      res.json({ status });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/authors/:authorId/follow', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const status = unfollowAuthor(user.id, req.params.authorId);
      res.json({ status });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Notifications
  app.get('/api/notifications', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      res.json(listUserNotifications(user.id, 30));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      markNotificationRead(user.id, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/notifications/read-all', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      markAllNotificationsRead(user.id);
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Story Collaborators
  app.get('/api/stories/:id/collaborators', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const story = getStoryDetail(req.params.id);
      if (!story) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const isOwner = Boolean(story.ownerId) && story.ownerId === user.id;
      const collabRole = getStoryCollaboratorRole(story.id, user.id);
      if (user.role !== 'admin' && !isOwner && !collabRole) {
        res.status(403).json({ error: 'Forbidden.', code: 'FORBIDDEN', retryable: false });
        return;
      }
      res.json({ collaborators: listStoryCollaborators(story.id) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/stories/:id/collaborators', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const story = getStoryDetail(req.params.id);
      if (!story) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const isOwner = Boolean(story.ownerId) && story.ownerId === user.id;
      if (user.role !== 'admin' && !isOwner) {
        res.status(403).json({ error: 'Only the story owner or admin can invite collaborators.', code: 'FORBIDDEN', retryable: false });
        return;
      }
      const parsed = addCollaboratorSchema.parse(req.body);
      const targetUser = findUserByIdentifier(parsed.identifier);
      if (!targetUser) {
        res.status(404).json({ error: 'No user found with that username or email.', code: 'USER_NOT_FOUND', retryable: false });
        return;
      }
      if (story.ownerId && targetUser.id === story.ownerId) {
        res.status(400).json({ error: 'The story owner already has full access.', code: 'IS_OWNER', retryable: false });
        return;
      }
      const collaborator = addStoryCollaborator({
        storyId: story.id,
        userId: targetUser.id,
        role: parsed.role,
        invitedBy: user.id,
      });
      recordAudit(req, {
        actor: user,
        category: 'story',
        action: 'story.collaborator_added',
        targetType: 'story',
        targetId: story.id,
        summary: `Added ${targetUser.displayName || targetUser.email || targetUser.username} as ${parsed.role} on "${story.title}"`,
        metadata: { collaboratorUserId: targetUser.id, role: parsed.role },
      });
      res.status(201).json({ collaborator });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/stories/:id/collaborators/:userId', requireAuth, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const story = getStoryDetail(req.params.id);
      if (!story) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const isOwner = Boolean(story.ownerId) && story.ownerId === user.id;
      if (user.role !== 'admin' && !isOwner) {
        res.status(403).json({ error: 'Only the story owner or admin can remove collaborators.', code: 'FORBIDDEN', retryable: false });
        return;
      }
      removeStoryCollaborator(story.id, req.params.userId);
      recordAudit(req, {
        actor: user,
        category: 'story',
        action: 'story.collaborator_removed',
        targetType: 'story',
        targetId: story.id,
        summary: `Removed collaborator "${req.params.userId}" from "${story.title}"`,
      });
      res.json({ deleted: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Stories
  app.get('/api/stories', (req, res) => {
    try {
      const user = getAuthUserFromReq(req);
      res.json({
        stories: listStories(
          getActorKey(req),
          user ? { id: user.id, role: user.role } : null
        ),
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/stories', requireWriterOrAdmin, (req, res) => {
    try {
      const user = getAuthUserFromReq(req)!;
      const parsed = createStorySchema.parse(req.body);
      const requestedStatus =
        parsed.status ?? (parsed.isPublished === true ? 'published' : 'draft');
      if (user.role !== 'admin' && requestedStatus === 'inactive') {
        res.status(403).json({
          error: 'Only an admin can mark a story inactive.',
          code: 'ADMIN_ONLY_STATUS',
          retryable: false,
        });
        return;
      }
      if (requestedStatus === 'published') {
        res.status(400).json({
          error: 'Add at least one chapter before publishing this story.',
          code: 'NO_CHAPTERS',
          retryable: false,
        });
        return;
      }
      const story = createStory({
        ...parsed,
        ownerId: user.id,
        authorName: parsed.authorName?.trim() || (user.role === 'writer' ? user.displayName || user.username || '' : ''),
        status: requestedStatus,
        isPublished: false,
      });
      recordAudit(req, {
        actor: user,
        category: 'story',
        action: 'story.created',
        targetType: 'story',
        targetId: story.id,
        summary: `Created story "${story.title}"`,
        metadata: { status: story.status, accessTier: story.accessTier, language: story.language },
      });
      res.status(201).json({ story });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/stories/:id', (req, res) => {
    try {
      const story = getStoryDetail(req.params.id, getActorKey(req));
      if (!story) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }

      const user = getAuthUserFromReq(req);
      const canManage = Boolean(
        user &&
          (user.role === 'admin' ||
            (user.role === 'writer' && Boolean(story.ownerId) && story.ownerId === user.id))
      );
      if (!canManage && story.status !== 'published') {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const visibleChapters = canManage
        ? story.chapters
        : story.chapters.filter((ch) => ch.isPublished !== false);
      const publishedVisibleChapters = visibleChapters.filter((ch) => ch.isPublished !== false);
      const scopedForCount = publishedVisibleChapters.length > 0 ? publishedVisibleChapters : visibleChapters;
      const customFreeActive = hasCustomFreemiumSelection(visibleChapters);
      const freeCount =
        story.accessTier === 'free'
          ? visibleChapters.length
          : story.accessTier === 'premium'
          ? 0
          : publishedVisibleChapters.length <= 1
          ? publishedVisibleChapters.length || visibleChapters.length
          : customFreeActive
          ? scopedForCount.filter((ch) => ch.isFree === true).length
          : getFreeChapterCount('freemium', scopedForCount.length);
      const totalWords = visibleChapters.reduce((sum, ch) => sum + ch.wordCount, 0);

      const hasPremiumAccess = Boolean(canManage || user?.hasActivePremium);

      const chapters = visibleChapters.map((chapter, index) => {
        const sanitized = canManage
          ? chapter
          : {
              ...chapter,
              draftTitle: null,
              draftContent: null,
              draftUpdatedAt: null,
              hasUnpublishedDraft: false,
            };
        let isLocked = false;
        let lockReason: 'sign_in' | 'subscription' | null = null;

        if (story.accessTier === 'premium') {
          if (!hasPremiumAccess) {
            isLocked = true;
            lockReason = 'subscription';
          }
        } else if (story.accessTier === 'freemium') {
          if (!user && !isChapterFreeInFreemium(chapter, index, visibleChapters)) {
            isLocked = true;
            lockReason = 'sign_in';
          }
        }

        if (isLocked) {
          return {
            ...sanitized,
            content: '',
            isLocked: true,
            lockReason,
          };
        }
        return {
          ...sanitized,
          isLocked: false,
          lockReason: null,
        };
      });

      res.json({
        story: {
          ...story,
          chapterCount: visibleChapters.length,
          totalWords,
          freeChapterCount: freeCount,
          hasPremiumAccess,
          chapters,
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/stories/:id', requireWriterOrAdmin, (req, res) => {
    try {
      const existing = ensureCanManageStory(req, res, req.params.id);
      if (!existing) return;

      const user = getAuthUserFromReq(req)!;
      const parsed = updateStorySchema.parse(req.body);

      const requestedStatus =
        parsed.status !== undefined
          ? parsed.status
          : parsed.isPublished !== undefined
          ? parsed.isPublished
            ? 'published'
            : existing.status === 'inactive'
            ? 'inactive'
            : 'draft'
          : undefined;

      // Role-based story lifecycle checks
      if (user.role !== 'admin') {
        if (requestedStatus === 'inactive') {
          res.status(403).json({
            error: 'Only an admin can mark a story inactive.',
            code: 'ADMIN_ONLY_STATUS',
            retryable: false,
          });
          return;
        }
        if (existing.status === 'inactive') {
          if (requestedStatus !== undefined) {
            res.status(403).json({
              error: 'This story is inactive and can only be reactivated by an admin.',
              code: 'STORY_INACTIVE_LOCKED',
              retryable: false,
            });
            return;
          }
          if (parsed.accessTier !== undefined && parsed.accessTier !== existing.accessTier) {
            res.status(403).json({
              error: 'Only an admin can change the access tier of an inactive story.',
              code: 'ACCESS_TIER_LOCKED',
              retryable: false,
            });
            return;
          }
        }
        if (existing.status === 'published') {
          if (parsed.accessTier !== undefined && parsed.accessTier !== existing.accessTier) {
            res.status(403).json({
              error: 'Only an admin can change the access tier of a published story.',
              code: 'ACCESS_TIER_LOCKED',
              retryable: false,
            });
            return;
          }
          // Authors and admins can unpublish a published story back to draft;
          // only admin can mark a story inactive (already checked above).
        }
      }

      // Publishing validation: require at least one chapter WITH content (and published).
      let publishedDraftChapters = 0;
      if (requestedStatus === 'published' && existing.status !== 'published') {
        const detail = getStoryDetail(req.params.id);
        const chapters = detail?.chapters ?? [];
        if (chapters.length === 0) {
          res.status(400).json({
            error: 'Add at least one chapter with content before publishing this story.',
            code: 'NO_CHAPTERS',
            retryable: false,
          });
          return;
        }
        const nonEmptyPublished = chapters.filter(
          (ch) => ch.isPublished !== false && ch.content.trim().length > 0
        );
        const nonEmptyDrafts = chapters.filter(
          (ch) => ch.isPublished === false && (ch.draftContent ?? ch.content).trim().length > 0
        );
        const blankChapters = chapters.filter(
          (ch) => (ch.draftContent ?? ch.content).trim().length === 0
        );

        if (nonEmptyPublished.length === 0) {
          if (nonEmptyDrafts.length === 0) {
            res.status(400).json({
              error: 'All chapters in this story are blank. Add content to at least one chapter before publishing.',
              code: 'EMPTY_CHAPTERS',
              retryable: false,
            });
            return;
          }
          if (parsed.publishDraftChapters) {
            publishedDraftChapters = publishAllDraftChaptersForStory(req.params.id);
          } else {
            const blankNote =
              blankChapters.length > 0
                ? ` (${blankChapters.length} blank chapter${blankChapters.length === 1 ? '' : 's'} will stay in Draft.)`
                : '';
            res.status(409).json({
              error: `${nonEmptyDrafts.length} chapter${nonEmptyDrafts.length === 1 ? ' with content is' : 's with content are'} still in Draft. Publish ${nonEmptyDrafts.length === 1 ? 'it' : 'them'} along with the story so readers have content to read.${blankNote}`,
              code: 'ONLY_DRAFT_CHAPTERS',
              draftChapterCount: nonEmptyDrafts.length,
              blankChapterCount: blankChapters.length,
              retryable: false,
            });
            return;
          }
        }
      }

      const targetAccessTier = parsed.accessTier ?? existing.accessTier;
      let normalizedFreeIds: string[] | null = null;
      let sequenceWarning: string | null = null;

      if (parsed.freeChapterIds !== undefined || parsed.resetFreeChapters) {
        if (user.role !== 'admin' && existing.status === 'inactive') {
          res.status(403).json({
            error: 'This story is inactive and can only be modified by an admin.',
            code: 'STORY_INACTIVE_LOCKED',
            retryable: false,
          });
          return;
        }
        if (targetAccessTier !== 'freemium') {
          res.status(400).json({
            error: 'Free chapter selection only applies when the story is in Freemium mode.',
            code: 'NOT_FREEMIUM',
            retryable: false,
          });
          return;
        }
        if (parsed.freeChapterIds !== undefined) {
          const detail = getStoryDetail(req.params.id);
          const allChapters = detail?.chapters ?? [];
          const validIds = new Set(allChapters.map((ch) => ch.id));
          const chosenSet = new Set(parsed.freeChapterIds.filter((id) => validIds.has(id)));
          const publishedChapters = allChapters.filter((ch) => ch.isPublished !== false);
          if (publishedChapters.length === 1) {
            chosenSet.add(publishedChapters[0].id);
          } else if (allChapters.length === 1) {
            chosenSet.add(allChapters[0].id);
          }
          const scoped = publishedChapters.length > 0 ? publishedChapters : allChapters;
          const minFree = getMinFreeChapterCount(scoped.length);
          const selectedScopedCount = scoped.filter((ch) => chosenSet.has(ch.id)).length;
          if (scoped.length > 0 && selectedScopedCount < minFree) {
            res.status(400).json({
              error: `Select at least ${minFree} of ${scoped.length} ${publishedChapters.length > 0 ? 'published ' : ''}chapter${scoped.length === 1 ? '' : 's'} (20% minimum) to keep free in Freemium mode.`,
              code: 'MIN_FREE_CHAPTERS',
              minFreeCount: minFree,
              retryable: false,
            });
            return;
          }
          normalizedFreeIds = Array.from(chosenSet);
          sequenceWarning = getFreemiumSequenceWarning(scoped, chosenSet);
        }
      }

      const {
        publishDraftChapters: _ignoreFlag,
        freeChapterIds: _ignoreFreeIds,
        resetFreeChapters: _ignoreResetFree,
        ...storyPatch
      } = parsed;

      updateStory(req.params.id, {
        ...storyPatch,
        ...(requestedStatus !== undefined
          ? { status: requestedStatus, isPublished: requestedStatus === 'published' }
          : {}),
      });

      if (parsed.resetFreeChapters) {
        resetStoryFreeChapterSelection(req.params.id);
      } else if (normalizedFreeIds !== null) {
        setStoryFreeChapterIds(req.params.id, normalizedFreeIds);
      } else if (
        targetAccessTier === 'freemium' &&
        existing.accessTier !== 'freemium'
      ) {
        const detail = getStoryDetail(req.params.id);
        const allChapters = detail?.chapters ?? [];
        if (hasCustomFreemiumSelection(allChapters)) {
          const pub = allChapters.filter((c) => c.isPublished !== false);
          const scoped = pub.length > 0 ? pub : allChapters;
          const minFree = getMinFreeChapterCount(scoped.length);
          const count = scoped.filter((c) => c.isFree === true).length;
          if (count < minFree) {
            resetStoryFreeChapterSelection(req.params.id);
          }
        }
      }

      const story = getStoryDetail(req.params.id, getActorKey(req));
      if (story && (parsed.status !== undefined || parsed.accessTier !== undefined)) {
        const changedFields: Record<string, unknown> = {};
        if (parsed.status !== undefined && parsed.status !== existing.status) {
          changedFields.status = { from: existing.status, to: story.status };
        }
        if (parsed.accessTier !== undefined && parsed.accessTier !== existing.accessTier) {
          changedFields.accessTier = { from: existing.accessTier, to: story.accessTier };
        }
        if (Object.keys(changedFields).length > 0) {
          recordAudit(req, {
            category: user.role === 'admin' && existing.ownerId !== user.id ? 'admin' : 'story',
            action: 'story.updated',
            targetType: 'story',
            targetId: story.id,
            summary: `Updated "${story.title}" (${Object.keys(changedFields).join(', ')})`,
            metadata: changedFields,
          });
        }
      }
      res.json({ story, publishedDraftChapters, sequenceWarning });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/stories/:id', requireWriterOrAdmin, (req, res) => {
    try {
      const existing = ensureCanManageStory(req, res, req.params.id);
      if (!existing) return;
      deleteStory(req.params.id);
      recordAudit(req, {
        category: 'story',
        action: 'story.deleted',
        targetType: 'story',
        targetId: req.params.id,
        summary: `Deleted story "${existing.title}"`,
        metadata: { previousStatus: existing.status, accessTier: existing.accessTier },
      });
      res.json({ deleted: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Chapters (Story owner or Admin)
  app.post('/api/stories/:id/chapters', requireWriterOrAdmin, (req, res) => {
    try {
      const story = ensureCanManageStory(req, res, req.params.id);
      if (!story) return;
      const parsed = createChapterSchema.parse(req.body);
      const wantPublished = parsed.isPublished ?? true;
      if (wantPublished && parsed.content.trim().length === 0) {
        res.status(400).json({
          error: 'Add content to this chapter before publishing it.',
          code: 'EMPTY_CHAPTER',
          retryable: false,
        });
        return;
      }
      const chapter = createChapter(
        req.params.id,
        parsed.title,
        parsed.content,
        parsed.kind,
        wantPublished
      );
      res.status(201).json({ chapter });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/chapters/:id', requireWriterOrAdmin, (req, res) => {
    try {
      const existing = ensureCanManageChapter(req, res, req.params.id);
      if (!existing) return;
      const parsed = updateChapterSchema.parse(req.body);
      if (parsed.isPublished === true) {
        const nextContent = parsed.content ?? existing.draftContent ?? existing.content;
        if (nextContent.trim().length === 0) {
          res.status(400).json({
            error: 'Add content to this chapter before publishing it.',
            code: 'EMPTY_CHAPTER',
            retryable: false,
          });
          return;
        }
      }
      let storyMovedToDraft = false;
      if (parsed.isPublished === false && existing.isPublished !== false) {
        const storyBefore = getStoryDetail(existing.storyId);
        if (storyBefore?.status === 'published') {
          const remainingPublished = storyBefore.chapters.filter(
            (ch) => ch.id !== existing.id && ch.isPublished !== false && ch.content.trim().length > 0
          );
          if (remainingPublished.length === 0) {
            if (!parsed.unpublishStory) {
              res.status(409).json({
                error:
                  'This is the last published chapter in this published story. Moving it to Draft will leave no published chapters for readers. Move the story to Draft as well?',
                code: 'LAST_PUBLISHED_CHAPTER',
                retryable: false,
              });
              return;
            }
            storyMovedToDraft = true;
          }
        }
      }

      const { unpublishStory: _ignoreUnpublishStory, ...chapterPatch } = parsed;
      const chapter = updateChapter(req.params.id, chapterPatch);
      if (chapter && parsed.isPublished === true && existing.isPublished === false) {
        const storyForNotify = getStoryDetail(existing.storyId);
        if (storyForNotify?.ownerId) {
          notifyAuthorFollowers({
            authorUserId: storyForNotify.ownerId,
            title: `New chapter in ${storyForNotify.title}`,
            body: `“${chapter.title}” is now live to read.`,
            linkPath: `/story/${storyForNotify.id}/chapter/${chapter.id}`,
            type: 'new_chapter',
          });
        }
      }
      if (storyMovedToDraft) {
        updateStory(existing.storyId, { status: 'draft', isPublished: false });
      }
      const freemiumAdjusted =
        parsed.isPublished !== undefined
          ? ensureFreemiumMinimumAfterChange(existing.storyId)
          : false;
      const story =
        storyMovedToDraft || freemiumAdjusted || parsed.isPublished !== undefined
          ? getStoryDetail(existing.storyId, getActorKey(req))
          : null;
      res.json({ chapter, story, storyMovedToDraft, freemiumAdjusted });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/chapters/:id/free', requireWriterOrAdmin, (req, res) => {
    try {
      const existing = ensureCanManageChapter(req, res, req.params.id);
      if (!existing) return;
      const user = getAuthUserFromReq(req)!;
      const storyBefore = getStoryDetail(existing.storyId);
      if (!storyBefore) {
        res.status(404).json({ error: 'Story not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      if (user.role !== 'admin' && storyBefore.status === 'inactive') {
        res.status(403).json({
          error: 'This story is inactive and can only be modified by an admin.',
          code: 'STORY_INACTIVE_LOCKED',
          retryable: false,
        });
        return;
      }
      if (storyBefore.accessTier !== 'freemium') {
        res.status(400).json({
          error: 'Free chapter selection only applies when the story is in Freemium mode.',
          code: 'NOT_FREEMIUM',
          retryable: false,
        });
        return;
      }

      const parsed = toggleChapterFreeSchema.parse(req.body);
      const allChapters = storyBefore.chapters;
      const publishedChapters = allChapters.filter((ch) => ch.isPublished !== false);
      const scoped = publishedChapters.length > 0 ? publishedChapters : allChapters;

      const currentFreeIds = hasCustomFreemiumSelection(allChapters)
        ? new Set(allChapters.filter((ch) => ch.isFree === true).map((ch) => ch.id))
        : getDefaultFreeChapterIds(allChapters);

      const nextFreeIds = new Set(currentFreeIds);
      if (parsed.isFree) {
        nextFreeIds.add(existing.id);
      } else {
        if (publishedChapters.length === 1 && existing.id === publishedChapters[0].id) {
          res.status(400).json({
            error: 'A single published chapter cannot be locked in Freemium mode.',
            code: 'SINGLE_CHAPTER_LOCKED',
            retryable: false,
          });
          return;
        }
        if (allChapters.length === 1) {
          res.status(400).json({
            error: 'A single chapter cannot be locked in Freemium mode.',
            code: 'SINGLE_CHAPTER_LOCKED',
            retryable: false,
          });
          return;
        }
        nextFreeIds.delete(existing.id);
        const minFree = getMinFreeChapterCount(scoped.length);
        const nextScopedCount = scoped.filter((ch) => nextFreeIds.has(ch.id)).length;
        const chapterInScope = scoped.some((ch) => ch.id === existing.id);
        if (chapterInScope && nextScopedCount < minFree) {
          res.status(400).json({
            error: `At least ${minFree} of ${scoped.length} ${publishedChapters.length > 0 ? 'published ' : ''}chapter${scoped.length === 1 ? '' : 's'} (20% minimum) must stay free in Freemium mode.`,
            code: 'MIN_FREE_CHAPTERS',
            minFreeCount: minFree,
            retryable: false,
          });
          return;
        }
      }

      const chapter = toggleChapterFreeForFreemium(storyBefore.id, existing.id, parsed.isFree);
      const updatedStory = getStoryDetail(storyBefore.id, getActorKey(req));
      const updatedEffectiveIds = updatedStory
        ? getEffectiveFreeChapterIds(updatedStory.chapters)
        : nextFreeIds;
      const updatedScoped = updatedStory
        ? (() => {
            const pub = updatedStory.chapters.filter((ch) => ch.isPublished !== false);
            return pub.length > 0 ? pub : updatedStory.chapters;
          })()
        : scoped;
      const sequenceWarning = getFreemiumSequenceWarning(updatedScoped, updatedEffectiveIds);

      res.json({ chapter, story: updatedStory, sequenceWarning });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/chapters/:id', requireWriterOrAdmin, (req, res) => {
    try {
      const existing = ensureCanManageChapter(req, res, req.params.id);
      if (!existing) return;
      const unpublishStory = req.query.unpublishStory === 'true';
      let storyMovedToDraft = false;

      if (existing.isPublished !== false) {
        const storyBefore = getStoryDetail(existing.storyId);
        if (storyBefore?.status === 'published') {
          const remainingPublished = storyBefore.chapters.filter(
            (ch) => ch.id !== existing.id && ch.isPublished !== false && ch.content.trim().length > 0
          );
          if (remainingPublished.length === 0) {
            if (!unpublishStory) {
              res.status(409).json({
                error:
                  'This is the last published chapter in this published story. Deleting it will leave no published chapters for readers. Delete it and move the story to Draft?',
                code: 'LAST_PUBLISHED_CHAPTER',
                retryable: false,
              });
              return;
            }
            storyMovedToDraft = true;
          }
        }
      }

      deleteChapter(req.params.id);
      if (storyMovedToDraft) {
        updateStory(existing.storyId, { status: 'draft', isPublished: false });
      }
      const freemiumAdjusted = ensureFreemiumMinimumAfterChange(existing.storyId);
      const story = getStoryDetail(existing.storyId, getActorKey(req));
      recordAudit(req, {
        category: 'story',
        action: 'chapter.deleted',
        targetType: 'chapter',
        targetId: existing.id,
        summary: `Deleted chapter "${existing.title}"`,
        metadata: { storyId: existing.storyId, storyMovedToDraft },
      });
      res.json({ deleted: true, storyMovedToDraft, freemiumAdjusted, story });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/chapters/:sourceId/merge', requireWriterOrAdmin, (req, res) => {
    try {
      const source = ensureCanManageChapter(req, res, req.params.sourceId);
      if (!source) return;
      const parsed = mergeSchema.parse(req.body);
      const result = mergeChapterIntoTarget(req.params.sourceId, parsed.targetChapterId, parsed.deleteSource);
      if (!result) {
        res.status(400).json({
          error: 'Could not merge chapters. Choose a different chapter in the same story.',
          code: 'MERGE_INVALID',
          retryable: false,
        });
        return;
      }
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/chapters/:sourceId/split', requireWriterOrAdmin, (req, res) => {
    try {
      const source = ensureCanManageChapter(req, res, req.params.sourceId);
      if (!source) return;
      const parsed = splitSchema.parse(req.body);
      const result = splitChapterAtLine(
        req.params.sourceId,
        parsed.title,
        parsed.startLineNumber,
        parsed.content
      );
      if (!result) {
        res.status(400).json({
          error: 'Could not split chapter. The starting line must be in the second half of the chapter.',
          code: 'SPLIT_INVALID',
          retryable: false,
        });
        return;
      }
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/stories/:id/reorder-chapters', requireWriterOrAdmin, (req, res) => {
    try {
      const story = ensureCanManageStory(req, res, req.params.id);
      if (!story) return;
      const parsed = reorderSchema.parse(req.body);
      const chapters = resequenceChapters(req.params.id, parsed.orderedIds);
      res.json({ chapters });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/chapters/:id/revisions', requireWriterOrAdmin, (req, res) => {
    try {
      const existing = ensureCanManageChapter(req, res, req.params.id);
      if (!existing) return;
      res.json({ revisions: listChapterRevisions(req.params.id) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/chapters/:id/restore/:revisionId', requireWriterOrAdmin, (req, res) => {
    try {
      const existing = ensureCanManageChapter(req, res, req.params.id);
      if (!existing) return;
      const restored = restoreChapterRevision(req.params.id, req.params.revisionId);
      if (!restored) {
        res.status(404).json({ error: 'Revision not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      res.json({ chapter: restored });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Saved Prompts (Writers & Admin)
  app.get('/api/prompts', requireWriterOrAdmin, (_req, res) => {
    try {
      res.json({ prompts: listPrompts(30) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/prompts', requireWriterOrAdmin, (req, res) => {
    try {
      const parsed = promptSchema.parse(req.body);
      const prompt = savePrompt(parsed.promptText, parsed.mode, parsed.label);
      res.status(201).json({ prompt });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/prompts/:id/touch', requireWriterOrAdmin, (req, res) => {
    try {
      const prompt = touchPrompt(req.params.id);
      if (!prompt) {
        res.status(404).json({ error: 'Prompt not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      res.json({ prompt });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // AI Endpoints (Story owner or Admin)
  app.post('/api/ai/generate-story', requireWriterOrAdmin, async (req, res) => {
    try {
      const parsed = generateStorySchema.parse(req.body);
      const story = ensureCanManageStory(req, res, parsed.storyId);
      if (!story) return;

      const effectiveModel = resolveSupportedModel(parsed.model);
      const generated = await generateStoryContent({
        story,
        recentChapters: story.chapters,
        prompt: parsed.prompt,
        action: parsed.action,
        language: parsed.language,
        model: effectiveModel,
        openRouterApiKey: getEffectiveOpenRouterAuth().apiKey || undefined,
      });

      const createdChapter = createChapter(
        story.id,
        generated.suggestedTitle,
        generated.content,
        parsed.action
      );
      if (!createdChapter) {
        throw new Error('Failed to save generated chapter to SQLite.');
      }

      // Persist selected language/model on the story so resuming restores exact state
      updateStory(story.id, { language: parsed.language, aiModel: effectiveModel });

      let savedPrompt = null;
      if (parsed.savePromptToLibrary) {
        savedPrompt = savePrompt(parsed.prompt, parsed.action);
      }

      const refreshedStory = getStoryDetail(story.id);
      res.status(201).json({
        chapter: createdChapter,
        suggestedTitle: generated.suggestedTitle,
        story: refreshedStory,
        savedPrompt,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/ai/paragraph-tool', requireWriterOrAdmin, async (req, res) => {
    try {
      const parsed = paragraphToolSchema.parse(req.body);
      const story = ensureCanManageStory(req, res, parsed.storyId);
      if (!story) return;

      const effectiveModel = resolveSupportedModel(parsed.model);
      const generatedText = await runParagraphTool({
        story,
        mode: parsed.mode,
        selectedText: parsed.selectedText,
        surroundingContext: parsed.surroundingContext,
        instruction: parsed.instruction,
        expansionDepth: parsed.expansionDepth,
        language: parsed.language,
        model: effectiveModel,
        openRouterApiKey: getEffectiveOpenRouterAuth().apiKey || undefined,
      });

      res.json({
        originalText: parsed.selectedText,
        generatedText,
        mode: parsed.mode,
        model: effectiveModel,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/ai/svg-plate', requireWriterOrAdmin, async (req, res) => {
    try {
      const parsed = svgPlateSchema.parse(req.body);
      const story = ensureCanManageStory(req, res, parsed.storyId);
      if (!story) return;

      const svg = await generateSvgPlate({
        story,
        scenePrompt: parsed.scenePrompt,
        model: resolveSupportedModel(parsed.model),
        openRouterApiKey: getEffectiveOpenRouterAuth().apiKey || undefined,
      });
      res.json({ svg });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Continue Story (Story owner or Admin)
  app.post('/api/ai/continue-story', requireWriterOrAdmin, async (req, res) => {
    try {
      const parsed = continueStorySchema.parse(req.body);
      const story = ensureCanManageStory(req, res, parsed.storyId);
      if (!story) return;

      const anchorChapter =
        (parsed.chapterId ? story.chapters.find((c) => c.id === parsed.chapterId) : null) ??
        story.chapters[story.chapters.length - 1] ??
        null;

      const effectiveModel = resolveSupportedModel(parsed.model);
      const generated = await continueStoryContent({
        story,
        chapters: story.chapters,
        anchorChapter,
        destination: parsed.destination,
        direction: parsed.direction,
        language: parsed.language,
        model: effectiveModel,
        openRouterApiKey: getEffectiveOpenRouterAuth().apiKey || undefined,
      });

      let savedPrompt = null;
      if (parsed.savePromptToLibrary && parsed.direction.trim().length >= 3) {
        savedPrompt = savePrompt(parsed.direction.trim(), 'chapter');
      }

      updateStory(story.id, { language: parsed.language, aiModel: effectiveModel });

      if (parsed.destination === 'append' && anchorChapter) {
        const appended = appendToChapterWithRevision(
          anchorChapter.id,
          generated.content,
          'Before Continue Story append'
        );
        if (!appended) {
          throw new Error('Failed to append continuation to chapter.');
        }
        const refreshed = getStoryDetail(story.id);
        res.json({
          mode: 'append',
          chapter: appended.chapter,
          previousRevisionId: appended.previousRevisionId,
          appendedText: generated.content,
          suggestedTitle: appended.chapter.title,
          story: refreshed,
          savedPrompt,
        });
        return;
      }

      const createdChapter = createChapter(
        story.id,
        generated.suggestedTitle,
        generated.content,
        'chapter'
      );
      if (!createdChapter) {
        throw new Error('Failed to save continued chapter.');
      }
      const linkedOutlineItem = listOutline(story.id).find(
        (item) => item.draftedChapterId === createdChapter.id
      );
      if (linkedOutlineItem && parsed.direction.trim()) {
        updateOutlineItem(linkedOutlineItem.id, {
          arcStage: 'Continuing',
          summary: parsed.direction.trim(),
        });
      }
      const refreshed = getStoryDetail(story.id);
      res.status(201).json({
        mode: 'new_chapter',
        chapter: createdChapter,
        suggestedTitle: generated.suggestedTitle,
        story: refreshed,
        savedPrompt,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Brainstorm 3 next story paths (Story owner or Admin)
  app.post('/api/ai/brainstorm-paths', requireWriterOrAdmin, async (req, res) => {
    try {
      const parsed = brainstormSchema.parse(req.body);
      const story = ensureCanManageStory(req, res, parsed.storyId);
      if (!story) return;

      const anchorChapter =
        (parsed.chapterId ? story.chapters.find((c) => c.id === parsed.chapterId) : null) ??
        story.chapters[story.chapters.length - 1] ??
        null;

      const paths = await brainstormNextPaths({
        story,
        anchorChapter,
        language: parsed.language,
        model: resolveSupportedModel(parsed.model),
        openRouterApiKey: getEffectiveOpenRouterAuth().apiKey || undefined,
      });
      res.json({
        paths,
        anchorChapterTitle: anchorChapter?.title ?? null,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Book Outline CRUD & AI generation (Story owner or Admin)
  app.get('/api/stories/:id/outline', requireWriterOrAdmin, (req, res) => {
    try {
      const story = ensureCanManageStory(req, res, req.params.id);
      if (!story) return;
      const outline = listOutline(req.params.id);
      const refreshedStory = getStoryDetail(req.params.id);
      res.json({ outline, story: refreshedStory });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/stories/:id/sync-outline', requireWriterOrAdmin, (req, res) => {
    try {
      const story = ensureCanManageStory(req, res, req.params.id);
      if (!story) return;
      syncOutlineWithChapters(req.params.id, { orderSource: 'chapters' });
      res.json({
        outline: listOutline(req.params.id),
        story: getStoryDetail(req.params.id),
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/stories/:id/outline', requireWriterOrAdmin, (req, res) => {
    try {
      const story = ensureCanManageStory(req, res, req.params.id);
      if (!story) return;
      const parsed = outlineItemCreateSchema.parse(req.body);
      const item = addOutlineItem(req.params.id, parsed);
      res.status(201).json({ item, outline: listOutline(req.params.id) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/outline/:itemId', requireWriterOrAdmin, (req, res) => {
    try {
      const existing = getOutlineItem(req.params.itemId);
      if (!existing) {
        res.status(404).json({ error: 'Outline item not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const story = ensureCanManageStory(req, res, existing.storyId);
      if (!story) return;
      const parsed = outlineItemUpdateSchema.parse(req.body);
      const item = updateOutlineItem(req.params.itemId, parsed);
      const outline = listOutline(existing.storyId);
      const refreshedStory = getStoryDetail(existing.storyId);
      res.json({ item, story: refreshedStory, outline });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/outline/:itemId', requireWriterOrAdmin, (req, res) => {
    try {
      const existing = getOutlineItem(req.params.itemId);
      if (!existing) {
        res.status(404).json({ error: 'Outline item not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const story = ensureCanManageStory(req, res, existing.storyId);
      if (!story) return;
      const result = deleteOutlineItem(req.params.itemId);
      const outline = listOutline(existing.storyId);
      const refreshedStory = getStoryDetail(existing.storyId);
      res.json({
        deleted: result.deleted,
        deletedChapterId: result.deletedChapterId,
        story: refreshedStory,
        outline,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/ai/generate-outline', requireWriterOrAdmin, async (req, res) => {
    try {
      const parsed = generateOutlineSchema.parse(req.body);
      const story = ensureCanManageStory(req, res, parsed.storyId);
      if (!story) return;
      const existingOutline = listOutline(story.id);
      if (existingOutline.length === 0 && !parsed.prompt) {
        res.status(400).json({
          error: 'Enter a story prompt or populate blank chapter placeholders instead.',
          code: 'OUTLINE_PROMPT_REQUIRED',
          retryable: false,
        });
        return;
      }

      const items = await generateBookOutline({
        story,
        existingChapters: story.chapters,
        chapterCount: parsed.chapterCount,
        language: parsed.language,
        model: resolveSupportedModel(parsed.model),
        openRouterApiKey: getEffectiveOpenRouterAuth().apiKey || undefined,
        prompt: parsed.prompt,
      });
      const outline = replaceOutline(story.id, items);
      const refreshedStory = getStoryDetail(story.id);
      res.json({ outline, story: refreshedStory });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/stories/:id/outline/placeholders', requireWriterOrAdmin, (req, res) => {
    try {
      const story = ensureCanManageStory(req, res, req.params.id);
      if (!story) return;
      const parsed = populateOutlineSchema.parse(req.body);
      const outline = replaceOutline(
        story.id,
        Array.from({ length: parsed.chapterCount }, (_, index) => ({
          chapterOrder: index + 1,
          title: `Chapter ${index + 1}`,
          arcStage: 'Developing',
          summary: '',
        }))
      );
      const refreshedStory = getStoryDetail(story.id);
      res.json({ outline, story: refreshedStory });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/stories/:id/outline/reorder', requireWriterOrAdmin, (req, res) => {
    try {
      const story = ensureCanManageStory(req, res, req.params.id);
      if (!story) return;
      const parsed = reorderOutlineSchema.parse(req.body);
      const outline = reorderOutline(story.id, parsed.orderedIds);
      const refreshedStory = getStoryDetail(story.id);
      res.json({ outline, story: refreshedStory });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/ai/outline/:itemId/draft', requireWriterOrAdmin, async (req, res) => {
    try {
      const parsed = draftOutlineSchema.parse(req.body);
      const item = getOutlineItem(req.params.itemId);
      if (!item) {
        res.status(404).json({ error: 'Outline item not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }
      const story = ensureCanManageStory(req, res, item.storyId);
      if (!story) return;

      // Reconcile unlinked legacy outline rows before checking drafted status
      syncOutlineWithChapters(item.storyId, { orderSource: 'chapters' });
      const syncedItem = getOutlineItem(item.id);
      if (!syncedItem) {
        res.status(404).json({ error: 'Outline item not found.', code: 'NOT_FOUND', retryable: false });
        return;
      }

      const existingMatch = findExistingChapterForOutlineItem(syncedItem.id);

      // If no explicit overwrite/append/create choice was made and content already exists,
      // return 409 BEFORE calling the AI so the user can choose how to handle it safely.
      if (!parsed.mode && existingMatch) {
        res.status(409).json({
          error: `Chapter "${existingMatch.title}" already has ${existingMatch.wordCount.toLocaleString()} words. Choose whether to replace it, append to the end, or create a separate chapter.`,
          code: 'EXISTING_CONTENT',
          retryable: false,
          existingChapter: existingMatch,
        });
        return;
      }

      const mode = parsed.mode ?? 'create';
      const resolvedTargetId =
        mode === 'replace' || mode === 'append'
          ? parsed.targetChapterId ?? existingMatch?.id ?? syncedItem.draftedChapterId ?? undefined
          : undefined;

      if ((mode === 'replace' || mode === 'append') && (!resolvedTargetId || !getChapterById(resolvedTargetId))) {
        res.status(404).json({
          error: 'Target chapter was not found in this story.',
          code: 'TARGET_CHAPTER_MISSING',
          retryable: false,
        });
        return;
      }

      const refreshedStoryForDraft = getStoryDetail(syncedItem.storyId) ?? story;
      const prompt = `Write Chapter ${syncedItem.chapterOrder} titled "${syncedItem.title}" (Arc stage: ${syncedItem.arcStage}).\n\nPlanned chapter summary:\n${syncedItem.summary}`;
      const generated = await generateStoryContent({
        story: refreshedStoryForDraft,
        recentChapters: refreshedStoryForDraft.chapters,
        prompt,
        action: 'chapter',
        language: parsed.language,
        model: resolveSupportedModel(parsed.model),
        openRouterApiKey: getEffectiveOpenRouterAuth().apiKey || undefined,
      });

      if (!generated.content || !generated.content.trim()) {
        res.status(502).json({
          error: 'The AI returned an empty chapter draft. Nothing was saved to your story or outline.',
          code: 'EMPTY_DRAFT',
          retryable: true,
        });
        return;
      }

      // Single atomic SQLite transaction: inserts/replaces/appends chapter, links outline item,
      // and aligns chapter order. If anything fails, neither table is modified.
      let committed: { chapter: NonNullable<ReturnType<typeof getChapterById>>; outline: ReturnType<typeof listOutline> };
      try {
        committed = commitOutlineDraft(
          syncedItem.id,
          syncedItem.title || generated.suggestedTitle,
          generated.content,
          'chapter',
          {
            mode,
            targetChapterId: resolvedTargetId,
            isPublished: mode === 'create' ? false : undefined,
            allowDuplicate: parsed.mode === 'create',
          }
        );
      } catch (commitErr) {
        const msg = commitErr instanceof Error ? commitErr.message : '';
        if (msg === 'OUTLINE_ITEM_MISSING') {
          res.status(409).json({
            error: 'This outline item was removed while drafting. Nothing was added to your chapters.',
            code: 'OUTLINE_CONFLICT',
            retryable: false,
          });
          return;
        }
        if (msg === 'TARGET_CHAPTER_MISSING') {
          res.status(404).json({
            error: 'Target chapter was removed while drafting. Nothing was modified.',
            code: 'TARGET_CHAPTER_MISSING',
            retryable: false,
          });
          return;
        }
        if (msg === 'OUTLINE_ITEM_ALREADY_DRAFTED') {
          res.status(409).json({
            error: 'This outline item was already drafted by another action.',
            code: 'ALREADY_DRAFTED',
            retryable: false,
          });
          return;
        }
        throw commitErr;
      }

      const refreshedStory = getStoryDetail(story.id);
      res.status(mode === 'create' ? 201 : 200).json({
        chapter: committed.chapter,
        story: refreshedStory,
        outline: committed.outline,
        mode,
      });
    } catch (err) {
      console.error(`Outline draft failed for item ${req.params.itemId}:`, err);
      handleRouteError(res, err);
    }
  });

  // Catch-all for unknown /api routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND', retryable: false });
  });

  // Malformed JSON error middleware
  app.use((err: Error, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON request payload.', code: 'BAD_JSON', retryable: false });
      return;
    }
    next(err);
  });

  // Frontend mounting
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KathaaKaar server running on http://localhost:${PORT}`);
    startScheduledPublishLoop(60_000);
  });
}

startServer().catch((err) => {
  console.error('Failed to start KathaaKaar server:', err);
  process.exit(1);
});
