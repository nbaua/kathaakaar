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
  BrainstormPath,
  CancellationQuote,
  Chapter,
  ChapterComment,
  ChapterKind,
  ChapterReviewStatus,
  ChapterRevision,
  CollaboratorRole,
  ContentReportRecord,
  ContinueDestination,
  CoverCrop,
  CoverOption,
  EngagementStats,
  ExpansionDepth,
  GenerationAction,
  HighlightColor,
  NotificationRecord,
  OpenRouterConfigState,
  OpenRouterModelOption,
  OutlineItem,
  PaginatedResult,
  ParagraphToolMode,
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
  StoryCollaboratorRecord,
  StoryDetail,
  StoryLength,
  StoryStatus,
  SubscriptionPayment,
  SubscriptionPlan,
  TargetAudience,
  TranslationResult,
  UserBookmark,
  UserHighlight,
  UserRole,
  WritingStyle,
} from './types';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly retryable: boolean;
  public readonly details?: unknown;

  constructor(
    message: string,
    status: number,
    code: string,
    retryable = false,
    details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.details = details;
  }
}

async function request<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs = 25_000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      credentials: 'same-origin',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers ?? {}),
      },
    });

    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');
    const payload = isJson ? await response.json() : null;

    if (!response.ok) {
      throw new ApiError(
        payload?.error || `Request failed with status ${response.status}.`,
        response.status,
        payload?.code || 'HTTP_ERROR',
        Boolean(payload?.retryable ?? response.status >= 500),
        payload
      );
    }

    if (!isJson || payload === null) {
      throw new ApiError(
        'Received an invalid response from the server. Please retry.',
        502,
        'INVALID_RESPONSE',
        true
      );
    }

    return payload as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new ApiError(
        'The request timed out before finishing. Try a shorter length or retry.',
        504,
        'TIMEOUT',
        true
      );
    }
    throw new ApiError(
      'Unable to reach the KathaaKaar server. Check your connection and try again.',
      0,
      'NETWORK_ERROR',
      true
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export interface StoryPayload {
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
  freeChapterIds?: string[];
  resetFreeChapters?: boolean;
  status?: StoryStatus;
  isPublished?: boolean;
}

export const api = {
  listBuiltInCovers: () =>
    request<{ covers: CoverOption[] }>('/api/covers'),

  updateBuiltInCovers: (covers: CoverOption[]) =>
    request<{ covers: CoverOption[] }>('/api/covers', {
      method: 'PUT',
      body: JSON.stringify({ covers }),
    }),

  listStories: () => request<{ stories: Story[] }>('/api/stories'),

  getStory: (id: string) => request<{ story: StoryDetail }>(`/api/stories/${encodeURIComponent(id)}`),

  createStory: (payload: StoryPayload) =>
    request<{ story: StoryDetail }>('/api/stories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStory: (id: string, payload: Partial<StoryPayload> & { publishDraftChapters?: boolean }) =>
    request<{
      story: StoryDetail;
      publishedDraftChapters?: number;
      sequenceWarning?: string | null;
    }>(
      `/api/stories/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteStory: (id: string) =>
    request<{ deleted: boolean }>(`/api/stories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createChapter: (
    storyId: string,
    payload: { title: string; content: string; kind?: ChapterKind; isPublished?: boolean }
  ) =>
    request<{ chapter: Chapter }>(`/api/stories/${encodeURIComponent(storyId)}/chapters`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateChapter: (
    chapterId: string,
    payload: {
      title?: string;
      content?: string;
      kind?: ChapterKind;
      isPublished?: boolean;
      unpublishStory?: boolean;
      saveAsDraft?: boolean;
      discardDraft?: boolean;
      saveRevisionNote?: string;
    }
  ) =>
    request<{
      chapter: Chapter;
      story?: StoryDetail | null;
      storyMovedToDraft?: boolean;
      freemiumAdjusted?: boolean;
    }>(`/api/chapters/${encodeURIComponent(chapterId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  setChapterFree: (chapterId: string, isFree: boolean) =>
    request<{ chapter: Chapter; story: StoryDetail; sequenceWarning: string | null }>(
      `/api/chapters/${encodeURIComponent(chapterId)}/free`,
      {
        method: 'PATCH',
        body: JSON.stringify({ isFree }),
      }
    ),

  deleteChapter: (chapterId: string, unpublishStory = false) =>
    request<{
      deleted: boolean;
      storyMovedToDraft?: boolean;
      freemiumAdjusted?: boolean;
      story?: StoryDetail | null;
    }>(
      `/api/chapters/${encodeURIComponent(chapterId)}${unpublishStory ? '?unpublishStory=true' : ''}`,
      {
        method: 'DELETE',
      }
    ),

  mergeChapter: (sourceChapterId: string, targetChapterId: string, deleteSource = true) =>
    request<{ targetChapter: Chapter; removedSourceId: string | null }>(
      `/api/chapters/${encodeURIComponent(sourceChapterId)}/merge`,
      {
        method: 'POST',
        body: JSON.stringify({ targetChapterId, deleteSource }),
      }
    ),

  splitChapter: (sourceChapterId: string, payload: { title: string; startLineNumber: number; content: string }) =>
    request<{ sourceChapter: Chapter; newChapter: Chapter }>(
      `/api/chapters/${encodeURIComponent(sourceChapterId)}/split`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  reorderChapters: (storyId: string, orderedIds: string[]) =>
    request<{ chapters: Chapter[] }>(`/api/stories/${encodeURIComponent(storyId)}/reorder-chapters`, {
      method: 'POST',
      body: JSON.stringify({ orderedIds }),
    }),

  listRevisions: (chapterId: string) =>
    request<{ revisions: ChapterRevision[] }>(`/api/chapters/${encodeURIComponent(chapterId)}/revisions`),

  restoreRevision: (chapterId: string, revisionId: string) =>
    request<{ chapter: Chapter }>(
      `/api/chapters/${encodeURIComponent(chapterId)}/restore/${encodeURIComponent(revisionId)}`,
      { method: 'POST' }
    ),

  listPrompts: () => request<{ prompts: SavedPrompt[] }>('/api/prompts'),

  savePrompt: (payload: { promptText: string; mode: GenerationAction; label?: string }) =>
    request<{ prompt: SavedPrompt }>('/api/prompts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  touchPrompt: (id: string) =>
    request<{ prompt: SavedPrompt }>(`/api/prompts/${encodeURIComponent(id)}/touch`, {
      method: 'PATCH',
    }),

  generateStory: (payload: {
    storyId: string;
    prompt: string;
    action: GenerationAction;
    language: string;
    model: string;
    savePromptToLibrary?: boolean;
  }) =>
    request<{
      chapter: Chapter;
      suggestedTitle: string;
      story: StoryDetail;
      savedPrompt: SavedPrompt | null;
    }>(
      '/api/ai/generate-story',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      75_000
    ),

  runParagraphTool: (payload: {
    storyId: string;
    mode: ParagraphToolMode;
    selectedText: string;
    surroundingContext: string;
    instruction: string;
    expansionDepth: ExpansionDepth;
    language: string;
    model: string;
  }) =>
    request<{
      originalText: string;
      generatedText: string;
      mode: ParagraphToolMode;
      model: string;
    }>(
      '/api/ai/paragraph-tool',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      45_000
    ),

  generateSvgPlate: (payload: { storyId: string; scenePrompt: string; model: string }) =>
    request<{ svg: string }>(
      '/api/ai/svg-plate',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      45_000
    ),

  continueStory: (payload: {
    storyId: string;
    chapterId?: string;
    destination: ContinueDestination;
    direction?: string;
    language: string;
    model: string;
    savePromptToLibrary?: boolean;
  }) =>
    request<{
      mode: ContinueDestination;
      chapter: Chapter;
      suggestedTitle: string;
      previousRevisionId?: string | null;
      appendedText?: string;
      story: StoryDetail;
      savedPrompt: SavedPrompt | null;
    }>(
      '/api/ai/continue-story',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      75_000
    ),

  brainstormPaths: (payload: {
    storyId: string;
    chapterId?: string;
    language: string;
    model: string;
  }) =>
    request<{ paths: BrainstormPath[]; anchorChapterTitle: string | null }>(
      '/api/ai/brainstorm-paths',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      55_000
    ),

  listOutline: (storyId: string) =>
    request<{ outline: OutlineItem[]; story?: StoryDetail | null }>(
      `/api/stories/${encodeURIComponent(storyId)}/outline`
    ),

  syncOutline: (storyId: string) =>
    request<{ outline: OutlineItem[]; story?: StoryDetail | null }>(
      `/api/stories/${encodeURIComponent(storyId)}/sync-outline`,
      { method: 'POST' }
    ),

  addOutlineItem: (
    storyId: string,
    payload: { title: string; arcStage?: string; summary?: string }
  ) =>
    request<{ item: OutlineItem; outline?: OutlineItem[] }>(
      `/api/stories/${encodeURIComponent(storyId)}/outline`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateOutlineItem: (
    itemId: string,
    payload: { title?: string; arcStage?: string; summary?: string }
  ) =>
    request<{ item: OutlineItem; story?: StoryDetail | null; outline?: OutlineItem[] }>(
      `/api/outline/${encodeURIComponent(itemId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteOutlineItem: (itemId: string) =>
    request<{
      deleted: boolean;
      deletedChapterId?: string | null;
      story?: StoryDetail | null;
      outline?: OutlineItem[];
    }>(`/api/outline/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    }),

  generateOutline: (payload: {
    storyId: string;
    chapterCount: number;
    language: string;
    model: string;
    prompt?: string;
  }) =>
    request<{ outline: OutlineItem[]; story?: StoryDetail | null }>(
      '/api/ai/generate-outline',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      60_000
    ),

  populateOutlinePlaceholders: (storyId: string, chapterCount: number) =>
    request<{ outline: OutlineItem[]; story?: StoryDetail | null }>(
      `/api/stories/${encodeURIComponent(storyId)}/outline/placeholders`,
      {
        method: 'POST',
        body: JSON.stringify({ chapterCount }),
      }
    ),

  reorderOutline: (storyId: string, orderedIds: string[]) =>
    request<{ outline: OutlineItem[]; story?: StoryDetail | null }>(
      `/api/stories/${encodeURIComponent(storyId)}/outline/reorder`,
      {
        method: 'POST',
        body: JSON.stringify({ orderedIds }),
      }
    ),

  draftOutlineChapter: (
    itemId: string,
    payload: {
      language: string;
      model: string;
      mode?: 'create' | 'replace' | 'append';
      targetChapterId?: string;
    }
  ) =>
    request<{
      chapter: Chapter;
      story: StoryDetail;
      outline: OutlineItem[];
      mode?: 'create' | 'replace' | 'append';
    }>(
      `/api/ai/outline/${encodeURIComponent(itemId)}/draft`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      120_000
    ),

  getOpenRouterConfig: () =>
    request<{ config: OpenRouterConfigState }>('/api/providers/openrouter'),

  connectOpenRouter: (apiKey: string) =>
    request<{ config: OpenRouterConfigState; availableModels: OpenRouterModelOption[] }>(
      '/api/providers/openrouter/connect',
      {
        method: 'POST',
        body: JSON.stringify({ apiKey }),
      },
      30_000
    ),

  listOpenRouterModels: () =>
    request<{ availableModels: OpenRouterModelOption[]; config: OpenRouterConfigState }>(
      '/api/providers/openrouter/models',
      { method: 'GET' },
      30_000
    ),

  listOpenRouterCatalog: () =>
    request<{ availableModels: OpenRouterModelOption[]; config: OpenRouterConfigState }>(
      '/api/providers/openrouter/catalog',
      { method: 'GET' },
      30_000
    ),

  saveOpenRouterModels: (selectedModels: OpenRouterModelOption[]) =>
    request<{ config: OpenRouterConfigState }>('/api/providers/openrouter/models', {
      method: 'PATCH',
      body: JSON.stringify({ selectedModels }),
    }),

  disconnectOpenRouter: () =>
    request<{ config: OpenRouterConfigState }>('/api/providers/openrouter', {
      method: 'DELETE',
    }),

  getGeminiConfig: () =>
    request<{ config: import('./types').GeminiConfigState }>('/api/providers/gemini'),

  saveGeminiApiKey: (apiKey: string) =>
    request<{ config: import('./types').GeminiConfigState }>('/api/providers/gemini', {
      method: 'PUT',
      body: JSON.stringify({ apiKey }),
    }),

  disconnectGemini: () =>
    request<{ config: import('./types').GeminiConfigState }>('/api/providers/gemini', {
      method: 'DELETE',
    }),

  rateGeneration: (payload: { chapterId: string; model: string; rating: 'good' | 'bad' }) =>
    request<{ ok: boolean }>('/api/ai/rating', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  uploadCoverImage: (dataUrl: string) =>
    request<{ url: string; filename: string; sizeBytes: number; storage: string }>(
      '/api/uploads/cover',
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      },
      30_000
    ),

  deleteBuiltInCoverFile: (url: string) =>
    request<{ deleted: boolean }>('/api/uploads/cover', {
      method: 'DELETE',
      body: JSON.stringify({ url }),
    }),

  getMe: () => request<{ user: AuthUser | null }>('/api/auth/me'),

  writerLogin: (username: string, password: string) =>
    request<{ user: AuthUser }>('/api/auth/writer-login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  requestEmailCode: (email: string) =>
    request<{ sent: boolean; email: string; expiresAt: string; mvpBypassHint: boolean }>(
      '/api/auth/request-code',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    ),

  verifyEmailCode: (email: string, code: string) =>
    request<{ user: AuthUser }>('/api/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  getReadingProgress: (storyId: string) =>
    request<{ progress: ReadingProgress | null }>(
      `/api/reading-progress/${encodeURIComponent(storyId)}`
    ),

  saveReadingProgress: (storyId: string, chapterId: string | null, scrollPct: number) =>
    request<{ progress: ReadingProgress }>(
      `/api/reading-progress/${encodeURIComponent(storyId)}`,
      {
        method: 'POST',
        body: JSON.stringify({ chapterId, scrollPct }),
      }
    ),

  getReadingState: () =>
    request<{
      readState: import('./utils/recentReads').ReadStateMap;
      recentReads: import('./utils/recentReads').RecentReadEntry[];
    }>('/api/account/reading-state'),

  setStoryRead: (storyId: string, isRead: boolean) =>
    request<{
      readState: import('./utils/recentReads').ReadStateMap;
      recentReads: import('./utils/recentReads').RecentReadEntry[];
    }>(`/api/account/reading-state/story/${encodeURIComponent(storyId)}`, {
      method: 'POST',
      body: JSON.stringify({ isRead }),
    }),

  setChapterRead: (storyId: string, chapterId: string, isRead: boolean) =>
    request<{
      readState: import('./utils/recentReads').ReadStateMap;
      recentReads: import('./utils/recentReads').RecentReadEntry[];
    }>(`/api/account/reading-state/chapter/${encodeURIComponent(chapterId)}`, {
      method: 'POST',
      body: JSON.stringify({ storyId, isRead }),
    }),

  getAccountSummary: () =>
    request<AccountSummary>('/api/account/summary'),

  updateAccountProfile: (payload: { displayName?: string; bio?: string }) =>
    request<{ user: AuthUser }>('/api/account/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  recordStoryView: (storyId: string) =>
    request<{ stats: EngagementStats; recorded: boolean }>(
      `/api/stories/${encodeURIComponent(storyId)}/view`,
      { method: 'POST' }
    ),

  reactToStory: (storyId: string, reaction: ReactionType) =>
    request<{ stats: EngagementStats }>(
      `/api/stories/${encodeURIComponent(storyId)}/reaction`,
      {
        method: 'POST',
        body: JSON.stringify({ reaction }),
      }
    ),

  recordChapterView: (chapterId: string) =>
    request<{ stats: EngagementStats; recorded: boolean }>(
      `/api/chapters/${encodeURIComponent(chapterId)}/view`,
      { method: 'POST' }
    ),

  reactToChapter: (chapterId: string, reaction: ReactionType) =>
    request<{ stats: EngagementStats }>(
      `/api/chapters/${encodeURIComponent(chapterId)}/reaction`,
      {
        method: 'POST',
        body: JSON.stringify({ reaction }),
      }
    ),

  // Billing & Subscriptions
  getBillingPlans: () => request<{ plans: BillingPlans }>('/api/billing/plans'),

  getSubscription: () =>
    request<{
      user: AuthUser;
      plans: BillingPlans;
      payments: SubscriptionPayment[];
      cancellationQuote: CancellationQuote | null;
    }>('/api/billing/subscription'),

  getCancellationPreview: () =>
    request<{ quote: CancellationQuote | null }>('/api/billing/cancel-preview'),

  validatePromoCode: (code: string, plan: SubscriptionPlan) =>
    request<{ promo: PromoValidationResult }>('/api/billing/validate-promo', {
      method: 'POST',
      body: JSON.stringify({ code, plan }),
    }),

  checkoutSubscription: (payload: {
    plan: SubscriptionPlan;
    cardholderName?: string;
    cardNumber?: string;
    cardExpiry?: string;
    cardCvc?: string;
    promoCode?: string;
  }) =>
    request<{
      user: AuthUser;
      payment: SubscriptionPayment;
      appliedPromo?: PromoValidationResult | null;
      plans: BillingPlans;
    }>('/api/billing/checkout', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelSubscription: () =>
    request<{
      user: AuthUser;
      refundPayment: SubscriptionPayment | null;
      quote: CancellationQuote | null;
    }>('/api/billing/cancel', { method: 'POST' }),

  // Admin Dashboard
  getAdminOverview: () =>
    request<{ overview: AdminOverview }>('/api/admin/overview'),

  getAdminUsers: (params: {
    search?: string;
    role?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.role) qs.set('role', params.role);
    if (params.status) qs.set('status', params.status);
    qs.set('page', String(params.page ?? 1));
    qs.set('pageSize', String(params.pageSize ?? 10));
    return request<PaginatedResult<AdminUserRecord>>(`/api/admin/users?${qs.toString()}`);
  },

  updateAdminUser: (
    userId: string,
    payload: {
      isBlocked?: boolean;
      blockedReason?: string;
      role?: UserRole;
      subscriptionAction?: 'grant_monthly' | 'grant_yearly' | 'revoke';
    }
  ) =>
    request<{ user: AdminUserRecord }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getAdminStories: (params: {
    search?: string;
    status?: string;
    accessTier?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.status) qs.set('status', params.status);
    if (params.accessTier) qs.set('accessTier', params.accessTier);
    qs.set('page', String(params.page ?? 1));
    qs.set('pageSize', String(params.pageSize ?? 10));
    return request<PaginatedResult<AdminStoryRecord>>(`/api/admin/stories?${qs.toString()}`);
  },

  getAdminPricing: () => request<{ plans: BillingPlans }>('/api/admin/pricing'),

  updateAdminPricing: (payload: {
    monthlyPriceCents?: number;
    yearlyPriceCents?: number;
    currency?: string;
    billingEnabled?: boolean;
  }) =>
    request<{ plans: BillingPlans }>('/api/admin/pricing', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getAdminPayments: (params: { page?: number; pageSize?: number }) => {
    const qs = new URLSearchParams();
    qs.set('page', String(params.page ?? 1));
    qs.set('pageSize', String(params.pageSize ?? 10));
    return request<PaginatedResult<SubscriptionPayment>>(`/api/admin/payments?${qs.toString()}`);
  },

  getAdminLogs: (params: {
    category?: AuditLogCategory | '';
    search?: string;
    actor?: string;
    from?: string;
    to?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.category) qs.set('category', params.category);
    if (params.search) qs.set('search', params.search);
    if (params.actor) qs.set('actor', params.actor);
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    qs.set('page', String(params.page ?? 1));
    qs.set('pageSize', String(params.pageSize ?? 20));
    return request<PaginatedResult<AuditLogRecord>>(`/api/admin/logs?${qs.toString()}`);
  },

  // Public Site Config & Content Reporting
  getSiteConfig: () => request<{ config: SiteConfig }>('/api/site-config'),

  submitContentReport: (payload: {
    storyId: string;
    chapterId?: string | null;
    reason: ReportReason;
    details?: string;
  }) =>
    request<{ report: ContentReportRecord }>('/api/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Admin Moderation Queue
  getAdminReports: (params: {
    status?: ReportStatus | '';
    reason?: ReportReason | '';
    search?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.reason) qs.set('reason', params.reason);
    if (params.search) qs.set('search', params.search);
    qs.set('page', String(params.page ?? 1));
    qs.set('pageSize', String(params.pageSize ?? 15));
    return request<PaginatedResult<ContentReportRecord> & { openCount: number }>(
      `/api/admin/reports?${qs.toString()}`
    );
  },

  getAdminOpenReportsCount: () =>
    request<{ openCount: number }>('/api/admin/reports/open-count'),

  updateAdminReport: (
    reportId: string,
    payload: {
      status?: ReportStatus;
      adminNotes?: string;
      moderationAction?: 'none' | 'unpublish_chapter' | 'deactivate_story';
    }
  ) =>
    request<{ report: ContentReportRecord; actionApplied: string; openCount: number }>(
      `/api/admin/reports/${encodeURIComponent(reportId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  // Admin Site Settings
  getAdminSettings: () => request<{ config: SiteConfig }>('/api/admin/settings'),

  updateAdminSettings: (payload: Partial<SiteConfig>) =>
    request<{ config: SiteConfig }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Admin Promo Codes
  getAdminPromos: () => request<{ promos: PromoCodeRecord[] }>('/api/admin/promos'),

  createAdminPromo: (payload: {
    code: string;
    discountType: PromoDiscountType;
    value: number;
    maxUses?: number | null;
    expiresAt?: string | null;
    active?: boolean;
    notes?: string;
  }) =>
    request<{ promo: PromoCodeRecord }>('/api/admin/promos', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAdminPromo: (
    promoId: string,
    payload: {
      active?: boolean;
      maxUses?: number | null;
      expiresAt?: string | null;
      notes?: string;
    }
  ) =>
    request<{ promo: PromoCodeRecord }>(`/api/admin/promos/${encodeURIComponent(promoId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteAdminPromo: (promoId: string) =>
    request<{ deleted: boolean }>(`/api/admin/promos/${encodeURIComponent(promoId)}`, {
      method: 'DELETE',
    }),

  // ---------- Phase 2: Reader Experience & Retention ----------

  translateChapter: (chapterId: string, targetLang: string) =>
    request<{ translation: TranslationResult }>(
      `/api/chapters/${encodeURIComponent(chapterId)}/translate`,
      {
        method: 'POST',
        body: JSON.stringify({ targetLang }),
      }
    ),

  getBookshelf: () => request<{ entries: BookshelfEntry[] }>('/api/account/bookshelf'),

  setStoryShelf: (storyId: string, shelf: BookshelfType) =>
    request<{ storyId: string; shelf: BookshelfType }>(
      `/api/account/bookshelf/${encodeURIComponent(storyId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ shelf }),
      }
    ),

  removeStoryShelf: (storyId: string) =>
    request<{ storyId: string; shelf: null }>(
      `/api/account/bookshelf/${encodeURIComponent(storyId)}`,
      { method: 'DELETE' }
    ),

  getBookmarks: (chapterId?: string) => {
    const qs = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : '';
    return request<{ bookmarks: UserBookmark[] }>(`/api/account/bookmarks${qs}`);
  },

  createBookmark: (payload: {
    storyId: string;
    chapterId: string;
    paragraphIndex?: number;
    snippet?: string;
    note?: string;
  }) =>
    request<{ bookmark: UserBookmark }>('/api/account/bookmarks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteBookmark: (bookmarkId: string) =>
    request<{ deleted: boolean }>(
      `/api/account/bookmarks/${encodeURIComponent(bookmarkId)}`,
      { method: 'DELETE' }
    ),

  getHighlights: (chapterId?: string) => {
    const qs = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : '';
    return request<{ highlights: UserHighlight[] }>(`/api/account/highlights${qs}`);
  },

  createHighlight: (payload: {
    storyId: string;
    chapterId: string;
    startOffset?: number;
    endOffset?: number;
    text: string;
    color?: HighlightColor;
    note?: string;
  }) =>
    request<{ highlight: UserHighlight }>('/api/account/highlights', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteHighlight: (highlightId: string) =>
    request<{ deleted: boolean }>(
      `/api/account/highlights/${encodeURIComponent(highlightId)}`,
      { method: 'DELETE' }
    ),

  getReadingStats: () => request<{ stats: ReadingStats }>('/api/account/reading-stats'),

  updateReadingGoal: (monthlyGoal: number) =>
    request<{ monthlyGoal: number; stats: ReadingStats }>('/api/account/reading-goal', {
      method: 'PUT',
      body: JSON.stringify({ monthlyGoal }),
    }),

  getChapterComments: (chapterId: string) =>
    request<{ comments: ChapterComment[]; enabled: boolean }>(
      `/api/chapters/${encodeURIComponent(chapterId)}/comments`
    ),

  createChapterComment: (
    chapterId: string,
    payload: { body: string; parentId?: string | null }
  ) =>
    request<{ comment: ChapterComment }>(
      `/api/chapters/${encodeURIComponent(chapterId)}/comments`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  deleteComment: (commentId: string) =>
    request<{ deleted: boolean }>(`/api/comments/${encodeURIComponent(commentId)}`, {
      method: 'DELETE',
    }),

  reportComment: (
    commentId: string,
    payload: { reason: ReportReason; details?: string }
  ) =>
    request<{ report: ContentReportRecord }>(
      `/api/comments/${encodeURIComponent(commentId)}/report`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  // ---------- Phase 3: Author & Creator Tools ----------

  getAuthorAnalytics: () =>
    request<{ analytics: AuthorAnalyticsOverview }>('/api/author/analytics'),

  getAuthorSchedule: () =>
    request<{ items: ScheduledChapterItem[] }>('/api/author/schedule'),

  setChapterSchedule: (chapterId: string, scheduledPublishAt: string | null) =>
    request<{ item: ScheduledChapterItem }>(
      `/api/chapters/${encodeURIComponent(chapterId)}/schedule`,
      {
        method: 'PATCH',
        body: JSON.stringify({ scheduledPublishAt }),
      }
    ),

  updateChapterReview: (
    chapterId: string,
    payload: { reviewStatus: ChapterReviewStatus; reviewNotes: string }
  ) =>
    request<{ item: ScheduledChapterItem }>(
      `/api/chapters/${encodeURIComponent(chapterId)}/review`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  getAuthorFollowStatus: (authorId: string) =>
    request<{ status: AuthorFollowStatus }>(
      `/api/authors/${encodeURIComponent(authorId)}/follow-status`
    ),

  followAuthor: (authorId: string) =>
    request<{ status: AuthorFollowStatus }>(
      `/api/authors/${encodeURIComponent(authorId)}/follow`,
      { method: 'POST' }
    ),

  unfollowAuthor: (authorId: string) =>
    request<{ status: AuthorFollowStatus }>(
      `/api/authors/${encodeURIComponent(authorId)}/follow`,
      { method: 'DELETE' }
    ),

  getNotifications: () =>
    request<{ items: NotificationRecord[]; unreadCount: number }>('/api/notifications'),

  markNotificationRead: (notificationId: string) =>
    request<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'POST',
    }),

  markAllNotificationsRead: () =>
    request<{ ok: boolean }>('/api/notifications/read-all', {
      method: 'POST',
    }),

  getStoryCollaborators: (storyId: string) =>
    request<{ collaborators: StoryCollaboratorRecord[] }>(
      `/api/stories/${encodeURIComponent(storyId)}/collaborators`
    ),

  addStoryCollaborator: (
    storyId: string,
    payload: { identifier: string; role: CollaboratorRole }
  ) =>
    request<{ collaborator: StoryCollaboratorRecord }>(
      `/api/stories/${encodeURIComponent(storyId)}/collaborators`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  removeStoryCollaborator: (storyId: string, userId: string) =>
    request<{ deleted: boolean }>(
      `/api/stories/${encodeURIComponent(storyId)}/collaborators/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    ),
};
