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

export interface AuthUser {
  id: string;
  role: UserRole;
  email: string | null;
  username: string | null;
  displayName?: string | null;
  bio?: string | null;
  expiresAt: string;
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
    description: 'First 50% of chapters (rounded down) free; remaining locked until sign-in.',
  },
  { id: 'premium', label: 'Premium', description: 'Requires reader sign-in to read.' },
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

export interface Story {
  id: string;
  ownerId: string | null;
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
  isLocked?: boolean;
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
  return Math.floor(totalChapters / 2);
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
