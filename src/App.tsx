import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, Compass, GitMerge, Loader2, ShieldAlert, Undo2, Wrench, X } from 'lucide-react';
import { api, ApiError } from './api';
import type { StoryPayload } from './api';
import type { AccountModalTab } from './components/AccountMenu';
import { AccountProfileModal } from './components/AccountProfileModal';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import type { AuthTab } from './components/AuthModal';
import { AuthorHub } from './components/AuthorHub';
import { ChapterSidebar } from './components/ChapterSidebar';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ErrorBanner } from './components/ErrorBanner';
import { ExportModal } from './components/ExportModal';
import { LibraryView } from './components/LibraryView';
import { LoginPage } from './components/LoginPage';
import { MergeChapterModal } from './components/MergeChapterModal';
import { MonacoChapterEditor } from './components/MonacoChapterEditor';
import { OpenRouterModal } from './components/OpenRouterModal';
import { OutlineDrawer } from './components/OutlineDrawer';
import { ReaderDock } from './components/ReaderDock';
import { ReaderView } from './components/ReaderView';
import { ReportIssueModal } from './components/ReportIssueModal';
import { RichTextView } from './components/RichTextView';
import { SplitChapterModal } from './components/SplitChapterModal';
import { StorySettingsModal } from './components/StorySettingsModal';
import { SubscriptionModal } from './components/SubscriptionModal';
import { SvgIllustrationModal } from './components/SvgIllustrationModal';
import { TopControlBar } from './components/TopControlBar';
import type { WorkspaceView } from './components/TopControlBar';
import { loadReaderPrefs, saveReaderPrefs, useReadAloud } from './hooks/useReadAloud';
import type { ReaderPreferences } from './hooks/useReadAloud';
import { isChapterMarkedRead } from './utils/recentReads';
import type { ReadStateMap, RecentReadEntry } from './utils/recentReads';
import {
  buildPath,
  defaultPostLoginPath,
  parseLocation,
  safeInternalNextPath,
} from './utils/router';
import type { AppRoute } from './utils/router';
import { AI_MODELS, countWords, DEFAULT_SITE_CONFIG, DEFAULT_STORY_CONFIG, getFreeChapterCount, hasCustomFreemiumSelection, isOpenRouterModelId } from './types';
import type {
  AccessTier,
  AdminTab,
  AuthorTab,
  AuthUser,
  BillingPlans,
  BookshelfType,
  BrainstormPath,
  Chapter,
  ContinueDestination,
  EngagementStats,
  GenerationAction,
  OpenRouterConfigState,
  OpenRouterModelOption,
  ReactionType,
  ReadingStats,
  SavedPrompt,
  SiteConfig,
  Story,
  StoryDetail,
  StoryLength,
  StoryStatus,
  SubscriptionPlan,
  TargetAudience,
  WritingStyle,
} from './types';

interface AppError {
  message: string;
  code?: string;
  retryable?: boolean;
  retryFn?: () => void;
}

interface RecentGenerationNotice {
  chapterId: string;
  suggestedTitle: string;
  action: GenerationAction;
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem('kathaakaar-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore storage errors
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('kathaakaar-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const initialRouteRef = useRef<AppRoute>(
    typeof window !== 'undefined'
      ? parseLocation(window.location.pathname, window.location.search)
      : { view: 'library' }
  );
  const initialRouteHandledRef = useRef(false);

  const [view, setView] = useState<WorkspaceView>(() => initialRouteRef.current.view);
  const [adminTab, setAdminTab] = useState<AdminTab>(() =>
    initialRouteRef.current.view === 'admin' ? initialRouteRef.current.tab : 'overview'
  );
  const [authorTab, setAuthorTab] = useState<AuthorTab>(() =>
    initialRouteRef.current.view === 'author' ? initialRouteRef.current.tab : 'dashboard'
  );
  const [loginNext, setLoginNext] = useState<string | null>(() =>
    initialRouteRef.current.view === 'login' ? initialRouteRef.current.next : null
  );
  const [authChecked, setAuthChecked] = useState(false);

  const [editorHelpOpen, setEditorHelpOpen] = useState(false);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [showReportModal, setShowReportModal] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModal, setAuthModal] = useState<{ tab: AuthTab; reason?: string } | null>(null);
  const [bookshelves, setBookshelves] = useState<Record<string, BookshelfType>>({});
  const [readingStats, setReadingStats] = useState<ReadingStats | null>(null);
  const isAdmin = user?.role === 'admin';
  const isStaff = user?.role === 'admin' || user?.role === 'writer';

  useEffect(() => {
    if (!user) {
      setBookshelves({});
      setReadingStats(null);
      return;
    }
    let cancelled = false;
    Promise.all([
      api.getBookshelf().catch(() => ({ entries: [] })),
      api.getReadingStats().catch(() => null),
    ]).then(([shelfRes, statsRes]) => {
      if (cancelled) return;
      const map: Record<string, BookshelfType> = {};
      for (const entry of shelfRes.entries) {
        map[entry.storyId] = entry.shelf;
      }
      setBookshelves(map);
      setReadingStats(statsRes?.stats ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const handleSetStoryShelf = useCallback(async (storyId: string, shelf: BookshelfType | null) => {
    try {
      if (shelf === null) {
        await api.removeStoryShelf(storyId);
        setBookshelves((prev) => {
          const next = { ...prev };
          delete next[storyId];
          return next;
        });
      } else {
        await api.setStoryShelf(storyId, shelf);
        setBookshelves((prev) => ({ ...prev, [storyId]: shelf }));
      }
    } catch {
      // ignore transient shelf errors
    }
  }, []);

  const navigate = useCallback((route: AppRoute, options?: { replace?: boolean }) => {
    const nextPath = buildPath(route);
    if (typeof window !== 'undefined') {
      const current = `${window.location.pathname}${window.location.search}`;
      if (current !== nextPath) {
        if (options?.replace) {
          window.history.replaceState(null, '', nextPath);
        } else {
          window.history.pushState(null, '', nextPath);
        }
      }
    }
    setView(route.view);
    if (route.view === 'admin') {
      setAdminTab(route.tab);
    } else if (route.view === 'author') {
      setAuthorTab(route.tab);
    } else if (route.view === 'login') {
      setLoginNext(route.next);
    } else {
      setLoginNext(null);
    }
  }, []);

  const [stories, setStories] = useState<Story[]>([]);
  const [loadingStories, setLoadingStories] = useState(true);
  const [activeStory, setActiveStory] = useState<StoryDetail | null>(null);
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [savedPrompts, setSavedPrompts] = useState<SavedPrompt[]>([]);

  const canManageStory = useCallback(
    (story: Story | StoryDetail): boolean =>
      isAdmin || (user?.role === 'writer' && Boolean(story.ownerId) && story.ownerId === user.id),
    [isAdmin, user]
  );
  const canEditActiveStory = activeStory ? canManageStory(activeStory) : false;

  // Top panel controls synced to active story
  const [language, setLanguage] = useState(DEFAULT_STORY_CONFIG.language);
  const [aiModel, setAiModel] = useState(DEFAULT_STORY_CONFIG.aiModel);
  const [promptText, setPromptText] = useState('');

  // Reader preferences, live scroll progress & SQLite restore state
  const [readerPrefs, setReaderPrefs] = useState<ReaderPreferences>(() => loadReaderPrefs());
  const [readerScrollProgress, setReaderScrollProgress] = useState(0);
  const [readerFocusMode, setReaderFocusMode] = useState(false);
  const [recentReads, setRecentReads] = useState<RecentReadEntry[]>([]);
  const [readState, setReadState] = useState<ReadStateMap>({});
  const [pendingUnread, setPendingUnread] = useState<
    | { kind: 'story'; storyId: string; title: string }
    | { kind: 'chapter'; storyId: string; chapterId: string; title: string; wasStoryFullyRead: boolean }
    | null
  >(null);
  const manuallyUnreadRef = useRef<Set<string>>(new Set());
  const autoMarkingChapterRef = useRef<Set<string>>(new Set());
  const readStateVersionRef = useRef(0);
  const [restoreRequest, setRestoreRequest] = useState<{
    chapterId: string;
    scrollPct: number;
    nonce: number;
  } | null>(null);
  const saveProgressTimerRef = useRef<number | null>(null);
  const suppressProgressSaveRef = useRef(false);

  // Remove any legacy localStorage reading progress keys from earlier versions
  useEffect(() => {
    try {
      window.localStorage.removeItem('kathaakaar-read-state');
      window.localStorage.removeItem('kathaakaar-recent-reads');
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    saveReaderPrefs(readerPrefs);
  }, [readerPrefs]);

  // Generation state
  const [generatingAction, setGeneratingAction] = useState<GenerationAction | null>(null);
  const [continueDestination, setContinueDestination] = useState<ContinueDestination>('append');
  const [pendingPathChoice, setPendingPathChoice] = useState<BrainstormPath | null>(null);
  const [reorderConfirm, setReorderConfirm] = useState<{ chapterId: string; direction: 'up' | 'down' } | null>(null);
  const [continuing, setContinuing] = useState(false);
  const [brainstorming, setBrainstorming] = useState(false);
  const [brainstormPaths, setBrainstormPaths] = useState<BrainstormPath[]>([]);
  const [recentAppend, setRecentAppend] = useState<{
    chapterId: string;
    chapterTitle: string;
    previousRevisionId: string | null;
    addedWords: number;
  } | null>(null);
  const [recentGen, setRecentGen] = useState<RecentGenerationNotice | null>(null);
  const [ratedRecentGeneration, setRatedRecentGeneration] = useState(false);
  const [quickMergeTargetId, setQuickMergeTargetId] = useState('');
  const [merging, setMerging] = useState(false);

  // Modals & notices
  const [storyModal, setStoryModal] = useState<'create' | 'edit' | null>(null);
  const [savingStory, setSavingStory] = useState(false);
  const [pendingPublishPrompt, setPendingPublishPrompt] = useState<{
    storyId: string;
    title: string;
    draftChapterCount: number;
    blankChapterCount?: number;
    payload?: StoryPayload;
    closeStoryModal?: boolean;
  } | null>(null);
  const [publishingWithDrafts, setPublishingWithDrafts] = useState(false);
  const [mergeSourceChapter, setMergeSourceChapter] = useState<Chapter | null>(null);
  const [splitRequest, setSplitRequest] = useState<{
    chapter: Chapter;
    startLineNumber: number;
    selectedText: string;
    content: string;
  } | null>(null);
  const [splitting, setSplitting] = useState(false);
  const [showOutline, setShowOutline] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showSvgModal, setShowSvgModal] = useState(false);
  const [showOpenRouterModal, setShowOpenRouterModal] = useState(false);
  const [openRouterConfig, setOpenRouterConfig] = useState<OpenRouterConfigState>({
    connected: false,
    source: 'none',
    maskedKey: null,
    selectedModels: [],
    lastSyncedAt: null,
  });
  const [openRouterCatalog, setOpenRouterCatalog] = useState<OpenRouterModelOption[]>([]);
  const [insertSvgRequest, setInsertSvgRequest] = useState<{ svg: string; nonce: number } | null>(null);
  const [confirmState, setConfirmState] = useState<
    | { kind: 'story'; id: string; title: string }
    | { kind: 'chapter'; id: string; title: string; unpublishStory?: boolean; warningMessage?: string }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const [accountModalTab, setAccountModalTab] = useState<AccountModalTab | null>(null);
  const [billingPlans, setBillingPlans] = useState<BillingPlans>({
    monthlyPriceCents: 1999,
    yearlyPriceCents: 19999,
    currency: 'USD',
    billingEnabled: true,
    mode: 'stripe_test',
  });
  const [subscriptionModal, setSubscriptionModal] = useState<{
    initialPlan?: SubscriptionPlan;
    contextTitle?: string;
  } | null>(null);
  const [reactingStory, setReactingStory] = useState(false);
  const [reactingChapter, setReactingChapter] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<AppError | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  const loadStaffResources = useCallback(async (role: AuthUser['role']) => {
    const promptsPromise =
      role === 'admin' || role === 'writer'
        ? api.listPrompts().catch(() => null)
        : Promise.resolve(null);
    const orPromise =
      role === 'admin' || role === 'writer'
        ? api.getOpenRouterConfig().catch(() => null)
        : Promise.resolve(null);
    const catalogPromise =
      role === 'admin' || role === 'writer'
        ? api.listOpenRouterCatalog().catch(() => null)
        : Promise.resolve(null);

    const [promptsRes, orRes, catalogRes] = await Promise.all([promptsPromise, orPromise, catalogPromise]);
    if (promptsRes?.prompts) {
      setSavedPrompts(promptsRes.prompts);
    } else {
      setSavedPrompts([]);
    }
    if (orRes?.config) {
      setOpenRouterConfig(orRes.config);
    } else if (role !== 'admin' && role !== 'writer') {
      setOpenRouterConfig({
        connected: false,
        source: 'none',
        maskedKey: null,
        selectedModels: [],
        lastSyncedAt: null,
      });
    }
    setOpenRouterCatalog(catalogRes?.availableModels ?? []);
  }, []);

  const loadLibrary = useCallback(async () => {
    setLoadingStories(true);
    try {
      const [meRes, storiesRes, billingRes, siteCfgRes] = await Promise.all([
        api.getMe().catch(() => ({ user: null })),
        api.listStories(),
        api.getBillingPlans().catch(() => null),
        api.getSiteConfig().catch(() => null),
      ]);
      const currentUser = meRes.user ?? null;
      setUser(currentUser);
      setStories(storiesRes.stories);
      if (billingRes?.plans) {
        setBillingPlans(billingRes.plans);
      }
      if (siteCfgRes?.config) {
        setSiteConfig(siteCfgRes.config);
      }
      if (currentUser) {
        void api
          .getReadingState()
          .then((res) => {
            setReadState(res.readState);
            setRecentReads(res.recentReads);
          })
          .catch(() => {
            // keep empty state if unavailable
          });
      } else {
        setReadState({});
        setRecentReads([]);
      }
      if (currentUser?.role === 'admin' || currentUser?.role === 'writer') {
        await loadStaffResources(currentUser.role);
      } else {
        setSavedPrompts([]);
        setOpenRouterConfig({
          connected: false,
          source: 'none',
          maskedKey: null,
          selectedModels: [],
          lastSyncedAt: null,
        });
        setOpenRouterCatalog([]);
      }
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Unable to load your SQLite library.',
        code: err instanceof ApiError ? err.code : undefined,
        retryable: true,
        retryFn: () => void loadLibrary(),
      });
    } finally {
      setLoadingStories(false);
      setAuthChecked(true);
    }
  }, [loadStaffResources]);

  const handleOpenRouterConfigUpdated = useCallback(
    (nextConfig: OpenRouterConfigState) => {
      setOpenRouterConfig(nextConfig);
      const validIds = new Set([
        'auto',
        ...AI_MODELS.map((m) => m.id),
        ...nextConfig.selectedModels.map((m) => m.id),
      ]);

      setAiModel((currentModel) => {
        if (validIds.has(currentModel)) return currentModel;
        const fallback = DEFAULT_STORY_CONFIG.aiModel;
        if (activeStory && isOpenRouterModelId(currentModel)) {
          setActiveStory((prev) => (prev ? { ...prev, aiModel: fallback } : prev));
        }
        return fallback;
      });

      if (!nextConfig.connected) {
        setStories((prev) =>
          prev.map((s) =>
            isOpenRouterModelId(s.aiModel) ? { ...s, aiModel: DEFAULT_STORY_CONFIG.aiModel } : s
          )
        );
        setActiveStory((prev) =>
          prev && isOpenRouterModelId(prev.aiModel)
            ? { ...prev, aiModel: DEFAULT_STORY_CONFIG.aiModel }
            : prev
        );
      }
    },
    [activeStory]
  );

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  const refreshActiveStory = useCallback(async (storyId: string, preferredChapterId?: string | null) => {
    const { story } = await api.getStory(storyId);
    setActiveStory(story);
    setLanguage(story.language);
    setAiModel(story.aiModel);
    setStories((prev) => {
      const summary: Story = {
        id: story.id,
        title: story.title,
        synopsis: story.synopsis,
        coverImage: story.coverImage,
        coverCrop: story.coverCrop,
        genre: story.genre,
        authorName: story.authorName,
        authorBio: story.authorBio,
        characterDetails: story.characterDetails,
        settingAtmosphere: story.settingAtmosphere,
        targetAudience: story.targetAudience,
        writingStyle: story.writingStyle,
        storyLength: story.storyLength,
        language: story.language,
        aiModel: story.aiModel,
        accessTier: story.accessTier,
        ownerId: story.ownerId,
        status: story.status,
        isPublished: story.isPublished,
        freeChapterCount: story.freeChapterCount,
        chapterCount: story.chapterCount,
        totalWords: story.totalWords,
        viewCount: story.viewCount,
        likeCount: story.likeCount,
        dislikeCount: story.dislikeCount,
        userReaction: story.userReaction,
        createdAt: story.createdAt,
        updatedAt: story.updatedAt,
      };
      const exists = prev.some((s) => s.id === summary.id);
      return exists ? prev.map((s) => (s.id === summary.id ? summary : s)) : [summary, ...prev];
    });

    if (preferredChapterId && story.chapters.some((c) => c.id === preferredChapterId)) {
      setActiveChapterId(preferredChapterId);
    } else if (story.chapters.length > 0) {
      setActiveChapterId(story.chapters[0].id);
    } else {
      setActiveChapterId(null);
    }
    return story;
  }, []);

  const applyStoryStats = useCallback((storyId: string, stats: EngagementStats) => {
    setActiveStory((prev) =>
      prev && prev.id === storyId
        ? {
            ...prev,
            viewCount: stats.views,
            likeCount: stats.likes,
            dislikeCount: stats.dislikes,
            userReaction: stats.userReaction,
          }
        : prev
    );
    setStories((prev) =>
      prev.map((s) =>
        s.id === storyId
          ? {
              ...s,
              viewCount: stats.views,
              likeCount: stats.likes,
              dislikeCount: stats.dislikes,
              userReaction: stats.userReaction,
            }
          : s
      )
    );
  }, []);

  const applyChapterStats = useCallback((chapterId: string, stats: EngagementStats) => {
    setActiveStory((prev) =>
      prev
        ? {
            ...prev,
            chapters: prev.chapters.map((c) =>
              c.id === chapterId
                ? {
                    ...c,
                    viewCount: stats.views,
                    likeCount: stats.likes,
                    dislikeCount: stats.dislikes,
                    userReaction: stats.userReaction,
                  }
                : c
            ),
          }
        : prev
    );
  }, []);

  const handleReactToStory = async (reaction: ReactionType) => {
    if (!activeStory || reactingStory) return;
    if (activeStory.accessTier !== 'free' && !user) {
      setAuthModal({
        tab: 'reader',
        reason: 'Sign in to react to Freemium or Premium stories.',
      });
      return;
    }
    setReactingStory(true);
    try {
      const res = await api.reactToStory(activeStory.id, reaction);
      applyStoryStats(activeStory.id, res.stats);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not update story reaction.',
        retryable: false,
      });
    } finally {
      setReactingStory(false);
    }
  };

  const handleReactToChapter = async (chapterId: string, reaction: ReactionType) => {
    if (reactingChapter) return;
    if (activeStory?.accessTier !== 'free' && !user) {
      setAuthModal({
        tab: 'reader',
        reason: 'Sign in to react to Freemium or Premium stories.',
      });
      return;
    }
    setReactingChapter(true);
    try {
      const res = await api.reactToChapter(chapterId, reaction);
      applyChapterStats(chapterId, res.stats);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not update chapter reaction.',
        retryable: false,
      });
    } finally {
      setReactingChapter(false);
    }
  };

  const handleOpenStory = useCallback(
    async (
      storyId: string,
      preferredChapterId?: string,
      options?: {
        targetView?: 'reader' | 'editor';
        skipHistory?: boolean;
        replaceUrl?: boolean;
      }
    ) => {
      const targetView = options?.targetView ?? 'reader';
      setError(null);
      setRecentGen(null);
      try {
        const [{ story }, progressRes] = await Promise.all([
          api.getStory(storyId),
          user
            ? api.getReadingProgress(storyId).catch(() => ({ progress: null }))
            : Promise.resolve({ progress: null }),
        ]);

        setActiveStory(story);
        setLanguage(story.language);
        setAiModel(story.aiModel);

        if (targetView === 'reader') {
          // Record a unique story view in the background (deduped by credentials+IP or IP)
          void api
            .recordStoryView(storyId)
            .then((res) => applyStoryStats(storyId, res.stats))
            .catch(() => {
              // non-critical telemetry
            });
        }

        const saved = progressRes?.progress ?? null;
        const preferredExists =
          preferredChapterId && story.chapters.some((c) => c.id === preferredChapterId);
        const savedChapterExists =
          saved?.chapterId && story.chapters.some((c) => c.id === saved.chapterId);
        const targetChapterId = preferredExists
          ? preferredChapterId!
          : savedChapterExists
          ? saved!.chapterId!
          : story.chapters[0]?.id ?? null;

        setActiveChapterId(targetChapterId);

        const targetChapter = targetChapterId
          ? story.chapters.find((c) => c.id === targetChapterId) ?? null
          : null;
        if (targetView === 'reader' && user && targetChapter) {
          const initialPct =
            savedChapterExists && targetChapterId === saved!.chapterId ? saved!.scrollPct : 0;
          if (initialPct > 0 || targetChapter.chapterOrder > 1) {
            setRecentReads((prev) => {
              const others = prev.filter((item) => item.storyId !== story.id);
              return [
                {
                  storyId: story.id,
                  chapterId: targetChapter.id,
                  chapterOrder: targetChapter.chapterOrder,
                  chapterTitle: targetChapter.title,
                  scrollPct: Math.round(initialPct),
                  updatedAt: Date.now(),
                },
                ...others,
              ];
            });
          }
        }

        if (
          targetView === 'reader' &&
          savedChapterExists &&
          targetChapterId === saved!.chapterId &&
          saved!.scrollPct > 0
        ) {
          suppressProgressSaveRef.current = true;
          setRestoreRequest({
            chapterId: targetChapterId,
            scrollPct: saved!.scrollPct,
            nonce: Date.now(),
          });
        } else {
          setRestoreRequest(null);
        }

        if (options?.skipHistory) {
          setView(targetView);
        } else {
          navigate(
            { view: targetView, storyId: story.id, chapterId: targetChapterId },
            { replace: options?.replaceUrl }
          );
        }
      } catch (err) {
        setError({
          message: err instanceof Error ? err.message : 'Failed to open story.',
          retryable: true,
          retryFn: () => void handleOpenStory(storyId, preferredChapterId, options),
        });
      }
    },
    [user, applyStoryStats, navigate]
  );

  // Resolve initial URL once auth state is known, including route guards & deep links
  useEffect(() => {
    if (!authChecked || initialRouteHandledRef.current) return;
    initialRouteHandledRef.current = true;

    const route = initialRouteRef.current;
    if (route.view === 'admin') {
      if (!user) {
        navigate({ view: 'login', next: buildPath(route) }, { replace: true });
      } else {
        navigate(route, { replace: true });
      }
      return;
    }

    if (route.view === 'author') {
      if (!user) {
        navigate({ view: 'login', next: buildPath(route) }, { replace: true });
      } else {
        navigate(route, { replace: true });
      }
      return;
    }

    if (route.view === 'editor') {
      if (!user) {
        navigate({ view: 'login', next: buildPath(route) }, { replace: true });
      } else {
        void handleOpenStory(route.storyId, route.chapterId ?? undefined, {
          targetView: 'editor',
          replaceUrl: true,
        });
      }
      return;
    }

    if (route.view === 'reader') {
      void handleOpenStory(route.storyId, route.chapterId ?? undefined, {
        targetView: 'reader',
        replaceUrl: true,
      });
      return;
    }

    if (route.view === 'login' && user) {
      const safeNext = safeInternalNextPath(route.next);
      const allowedNext =
        safeNext &&
        !(safeNext.startsWith('/admin') && user.role !== 'admin') &&
        !(safeNext.startsWith('/author') && user.role === 'reader')
          ? safeNext
          : defaultPostLoginPath(user.role);
      const destRoute = parseLocation(
        allowedNext.split('?')[0] || '/',
        allowedNext.includes('?') ? allowedNext.slice(allowedNext.indexOf('?')) : ''
      );
      if (destRoute.view === 'reader') {
        void handleOpenStory(destRoute.storyId, destRoute.chapterId ?? undefined, {
          targetView: 'reader',
          replaceUrl: true,
        });
      } else if (destRoute.view === 'editor') {
        void handleOpenStory(destRoute.storyId, destRoute.chapterId ?? undefined, {
          targetView: 'editor',
          replaceUrl: true,
        });
      } else {
        navigate(destRoute, { replace: true });
      }
    }
  }, [authChecked, user, navigate, handleOpenStory]);

  // Browser back/forward synchronization
  const userRef = useRef<AuthUser | null>(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    const onPopState = () => {
      const route = parseLocation(window.location.pathname, window.location.search);
      const currentUser = userRef.current;

      if ((route.view === 'admin' || route.view === 'author' || route.view === 'editor') && !currentUser) {
        navigate({ view: 'login', next: buildPath(route) }, { replace: true });
        return;
      }

      if (route.view === 'reader') {
        void handleOpenStory(route.storyId, route.chapterId ?? undefined, {
          targetView: 'reader',
          skipHistory: true,
        });
        return;
      }

      if (route.view === 'editor') {
        void handleOpenStory(route.storyId, route.chapterId ?? undefined, {
          targetView: 'editor',
          skipHistory: true,
        });
        return;
      }

      setView(route.view);
      if (route.view === 'admin') setAdminTab(route.tab);
      if (route.view === 'author') setAuthorTab(route.tab);
      if (route.view === 'login') setLoginNext(route.next);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [navigate, handleOpenStory]);

  const handleAuthenticated = async (nextUser: AuthUser, source: 'modal' | 'page' = 'modal') => {
    setUser(nextUser);
    setAuthModal(null);
    setError(null);
    if (nextUser.role === 'admin' || nextUser.role === 'writer') {
      await loadStaffResources(nextUser.role);
      const label =
        nextUser.role === 'admin'
          ? 'Admin'
          : nextUser.displayName?.trim() || nextUser.username || 'Writer';
      showToast(`Signed in as ${label}.`);
    } else {
      setSavedPrompts([]);
      setOpenRouterConfig({
        connected: false,
        source: 'none',
        maskedKey: null,
        selectedModels: [],
        lastSyncedAt: null,
      });
      showToast(`Signed in as ${nextUser.email || 'Reader'}.`);
    }
    // Load SQLite-backed reading state and library reactions for the signed-in user
    void api
      .getReadingState()
      .then((res) => {
        setReadState(res.readState);
        setRecentReads(res.recentReads);
      })
      .catch(() => {
        // non-fatal refresh
      });
    void api
      .listStories()
      .then((res) => setStories(res.stories))
      .catch(() => {
        // non-fatal refresh
      });

    if (source === 'page') {
      const safeNext = safeInternalNextPath(loginNext);
      const allowedNext =
        safeNext &&
        !(safeNext.startsWith('/admin') && nextUser.role !== 'admin') &&
        !(safeNext.startsWith('/author') && nextUser.role === 'reader')
          ? safeNext
          : defaultPostLoginPath(nextUser.role);
      const destRoute = parseLocation(
        allowedNext.split('?')[0] || '/',
        allowedNext.includes('?') ? allowedNext.slice(allowedNext.indexOf('?')) : ''
      );
      if (destRoute.view === 'reader') {
        void handleOpenStory(destRoute.storyId, destRoute.chapterId ?? undefined, {
          targetView: 'reader',
          replaceUrl: true,
        });
      } else if (destRoute.view === 'editor') {
        void handleOpenStory(destRoute.storyId, destRoute.chapterId ?? undefined, {
          targetView: 'editor',
          replaceUrl: true,
        });
      } else {
        navigate(destRoute, { replace: true });
      }
      return;
    }

    if (activeStory) {
      const refreshed = await refreshActiveStory(activeStory.id, activeChapterId).catch(() => null);
      const canEditNext =
        nextUser.role === 'admin' ||
        (nextUser.role === 'writer' &&
          Boolean(refreshed?.ownerId) &&
          refreshed?.ownerId === nextUser.id);
      if (view === 'editor' && !canEditNext) {
        navigate({ view: 'reader', storyId: activeStory.id, chapterId: activeChapterId }, { replace: true });
      }
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore network errors on logout cleanup
    }
    setUser(null);
    setReadState({});
    setRecentReads([]);
    setPendingUnread(null);
    manuallyUnreadRef.current.clear();
    autoMarkingChapterRef.current.clear();
    setAccountModalTab(null);
    setSavedPrompts([]);
    setOpenRouterConfig({
      connected: false,
      source: 'none',
      maskedKey: null,
      selectedModels: [],
      lastSyncedAt: null,
    });
    setOpenRouterCatalog([]);
    setStoryModal(null);
    setShowOpenRouterModal(false);
    setShowOutline(false);
    setShowSvgModal(false);
    setMergeSourceChapter(null);
    setSubscriptionModal(null);
    if (view === 'editor') {
      if (activeStory) {
        navigate({ view: 'reader', storyId: activeStory.id, chapterId: activeChapterId }, { replace: true });
      } else {
        navigate({ view: 'library' }, { replace: true });
      }
    } else if (view === 'admin' || view === 'author') {
      navigate({ view: 'library' }, { replace: true });
    }
    void api
      .listStories()
      .then((res) => setStories(res.stories))
      .catch(() => {
        // non-fatal refresh
      });
    if (activeStory) {
      await refreshActiveStory(activeStory.id, activeChapterId).catch(() => null);
    }
    showToast('Signed out.');
  };

  // Persist reading position to SQLite (strictly for signed-in users)
  const persistReadingProgress = useCallback(
    (storyId: string, chapterId: string | null, scrollPct: number, immediate = false) => {
      if (saveProgressTimerRef.current !== null) {
        window.clearTimeout(saveProgressTimerRef.current);
        saveProgressTimerRef.current = null;
      }
      if (!user) return;
      const clamped = Math.max(0, Math.min(100, Math.round(scrollPct * 10) / 10));
      const run = () => {
        void api.saveReadingProgress(storyId, chapterId, clamped).catch(() => {
          // non-critical session tracking
        });
      };
      if (immediate) {
        run();
      } else {
        saveProgressTimerRef.current = window.setTimeout(run, 650);
      }
    },
    [user]
  );

  useEffect(() => {
    return () => {
      if (saveProgressTimerRef.current !== null) {
        window.clearTimeout(saveProgressTimerRef.current);
      }
    };
  }, []);

  const handleToggleStoryRead = useCallback(
    (storyId: string, nextIsRead: boolean) => {
      if (!user) return;
      if (!nextIsRead) {
        const target =
          (activeStory && activeStory.id === storyId ? activeStory : null) ??
          stories.find((s) => s.id === storyId);
        setPendingUnread({
          kind: 'story',
          storyId,
          title: target?.title ?? 'this story',
        });
        return;
      }
      for (const key of Array.from(manuallyUnreadRef.current)) {
        if (key.startsWith(`${storyId}:`)) manuallyUnreadRef.current.delete(key);
      }
      if (saveProgressTimerRef.current !== null) {
        window.clearTimeout(saveProgressTimerRef.current);
        saveProgressTimerRef.current = null;
      }
      const version = ++readStateVersionRef.current;
      void api
        .setStoryRead(storyId, true)
        .then((res) => {
          if (readStateVersionRef.current !== version) return;
          setReadState(res.readState);
          setRecentReads(res.recentReads);
        })
        .catch(() => {
          showToast('Could not save reading status.');
        });
    },
    [user, activeStory, stories]
  );

  const handleToggleChapterRead = useCallback(
    (chapterId: string, nextIsRead: boolean) => {
      if (!user || !activeStory) return;
      const chapter = activeStory.chapters.find((c) => c.id === chapterId);
      const allChapterIds = activeStory.chapters.map((c) => c.id);
      if (!nextIsRead) {
        const existing = readState[activeStory.id];
        const wasStoryFullyRead = Boolean(
          existing?.manuallyRead ||
            (allChapterIds.length > 0 &&
              allChapterIds.every((id) => existing?.readChapterIds.includes(id)))
        );
        setPendingUnread({
          kind: 'chapter',
          storyId: activeStory.id,
          chapterId,
          title: chapter?.title ?? 'this chapter',
          wasStoryFullyRead,
        });
        return;
      }
      manuallyUnreadRef.current.delete(`${activeStory.id}:${chapterId}`);
      if (saveProgressTimerRef.current !== null) {
        window.clearTimeout(saveProgressTimerRef.current);
        saveProgressTimerRef.current = null;
      }
      const version = ++readStateVersionRef.current;
      void api
        .setChapterRead(activeStory.id, chapterId, true)
        .then((res) => {
          void api
            .getReadingStats()
            .then((s) => setReadingStats(s.stats))
            .catch(() => null);
          if (readStateVersionRef.current !== version) return;
          setReadState(res.readState);
          setRecentReads(res.recentReads);
        })
        .catch(() => {
          showToast('Could not save chapter reading status.');
        });
    },
    [user, activeStory, readState]
  );

  const confirmPendingUnread = useCallback(() => {
    if (!pendingUnread || !user) {
      setPendingUnread(null);
      return;
    }
    // Cancel any queued scroll-progress write so it cannot overwrite the reset
    // scroll position (e.g. writing 100% back right after marking unread).
    if (saveProgressTimerRef.current !== null) {
      window.clearTimeout(saveProgressTimerRef.current);
      saveProgressTimerRef.current = null;
    }
    const version = ++readStateVersionRef.current;
    if (pendingUnread.kind === 'story') {
      const { storyId } = pendingUnread;
      for (const key of Array.from(manuallyUnreadRef.current)) {
        if (key.startsWith(`${storyId}:`)) manuallyUnreadRef.current.delete(key);
      }
      void api
        .setStoryRead(storyId, false)
        .then((res) => {
          if (readStateVersionRef.current !== version) return;
          setReadState(res.readState);
          setRecentReads(res.recentReads);
        })
        .catch(() => {
          showToast('Could not reset reading status.');
        });
    } else {
      const { storyId, chapterId } = pendingUnread;
      manuallyUnreadRef.current.add(`${storyId}:${chapterId}`);
      void api
        .setChapterRead(storyId, chapterId, false)
        .then((res) => {
          if (readStateVersionRef.current !== version) return;
          setReadState(res.readState);
          setRecentReads(res.recentReads);
        })
        .catch(() => {
          manuallyUnreadRef.current.delete(`${storyId}:${chapterId}`);
          showToast('Could not reset chapter reading status.');
        });
    }
    setPendingUnread(null);
  }, [pendingUnread, user]);

  const handleReaderScrollProgress = useCallback(
    (pct: number) => {
      setReaderScrollProgress(pct);
      if (!user || suppressProgressSaveRef.current) return;
      if (view === 'reader' && activeStory && activeChapterId) {
        const key = `${activeStory.id}:${activeChapterId}`;
        const isManuallyUnread = manuallyUnreadRef.current.has(key);
        // Once a reader scrolls back into the first half of a chapter they marked
        // unread, re-arm progress saving and end-of-chapter auto-marking.
        if (isManuallyUnread && pct < 50) {
          manuallyUnreadRef.current.delete(key);
        }
        const stillManuallyUnread = manuallyUnreadRef.current.has(key);
        if (stillManuallyUnread && pct >= 50) {
          return;
        }
        persistReadingProgress(activeStory.id, activeChapterId, pct, false);
        const chapter = activeStory.chapters.find((c) => c.id === activeChapterId);
        if (chapter) {
          const rounded = Math.max(0, Math.min(100, Math.round(pct)));
          setRecentReads((prev) => {
            const others = prev.filter((item) => item.storyId !== activeStory.id);
            return [
              {
                storyId: activeStory.id,
                chapterId: chapter.id,
                chapterOrder: chapter.chapterOrder,
                chapterTitle: chapter.title,
                scrollPct: rounded,
                updatedAt: Date.now(),
              },
              ...others,
            ];
          });
          if (
            !chapter.isLocked &&
            pct >= 85 &&
            !manuallyUnreadRef.current.has(key) &&
            !isChapterMarkedRead(activeStory.id, chapter.id, readState) &&
            !autoMarkingChapterRef.current.has(key)
          ) {
            const versionAtStart = readStateVersionRef.current;
            autoMarkingChapterRef.current.add(key);
            void api
              .setChapterRead(activeStory.id, chapter.id, true)
              .then((res) => {
                if (
                  readStateVersionRef.current !== versionAtStart ||
                  manuallyUnreadRef.current.has(key)
                ) {
                  return;
                }
                setReadState(res.readState);
                setRecentReads(res.recentReads);
              })
              .catch(() => {
                // allow retry on next scroll if network fails
              })
              .finally(() => {
                autoMarkingChapterRef.current.delete(key);
              });
          }
        }
      }
    },
    [user, view, activeStory, activeChapterId, readState, persistReadingProgress]
  );

  const handleReaderSelectChapter = useCallback(
    (chapterId: string) => {
      setRestoreRequest(null);
      suppressProgressSaveRef.current = false;
      setActiveChapterId(chapterId);
      setBrainstormPaths([]);
      if (activeStory) {
        navigate({ view: 'reader', storyId: activeStory.id, chapterId }, { replace: true });
      }
      if (user && activeStory) {
        manuallyUnreadRef.current.delete(`${activeStory.id}:${chapterId}`);
        persistReadingProgress(activeStory.id, chapterId, 0, true);
        const chapter = activeStory.chapters.find((c) => c.id === chapterId);
        if (chapter) {
          setRecentReads((prev) => {
            const others = prev.filter((item) => item.storyId !== activeStory.id);
            return [
              {
                storyId: activeStory.id,
                chapterId: chapter.id,
                chapterOrder: chapter.chapterOrder,
                chapterTitle: chapter.title,
                scrollPct: 0,
                updatedAt: Date.now(),
              },
              ...others,
            ];
          });
        }
      }
    },
    [user, activeStory, persistReadingProgress, navigate]
  );

  const handleRestoreApplied = useCallback(() => {
    window.setTimeout(() => {
      suppressProgressSaveRef.current = false;
    }, 150);
  }, []);

  const handleSaveStoryModal = async (payload: StoryPayload) => {
    setSavingStory(true);
    setError(null);
    try {
      if (storyModal === 'create') {
        const { story } = await api.createStory(payload);
        setStoryModal(null);
        await refreshActiveStory(story.id);
        navigate({
          view: story.status === 'draft' ? 'editor' : 'reader',
          storyId: story.id,
          chapterId: null,
        });
        showToast(
          story.status === 'draft'
            ? `Created "${story.title}" as Draft.`
            : `Created "${story.title}" in SQLite.`
        );
      } else if (storyModal === 'edit' && activeStory) {
        const { sequenceWarning } = await api.updateStory(activeStory.id, payload);
        setStoryModal(null);
        await refreshActiveStory(activeStory.id, activeChapterId);
        showToast(
          sequenceWarning
            ? 'Story settings saved. Note: free chapters are not in sequence.'
            : 'Story context options saved.'
        );
      }
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.code === 'ONLY_DRAFT_CHAPTERS' &&
        storyModal === 'edit' &&
        activeStory
      ) {
        const details = err.details as { draftChapterCount?: number; blankChapterCount?: number } | undefined;
        const count = Number(
          details?.draftChapterCount ??
            activeStory.chapters.filter((c) => c.isPublished === false).length
        );
        setPendingPublishPrompt({
          storyId: activeStory.id,
          title: payload.title || activeStory.title,
          draftChapterCount: Math.max(1, count),
          blankChapterCount: Number(details?.blankChapterCount ?? 0),
          payload,
          closeStoryModal: true,
        });
        return;
      }
      throw err instanceof Error ? err : new Error('Could not save story settings.');
    } finally {
      setSavingStory(false);
    }
  };

  const handleDeleteStory = (storyId: string, title: string) => {
    setConfirmState({ kind: 'story', id: storyId, title });
  };

  const executeConfirmedDelete = async () => {
    if (!confirmState) return;
    setDeleting(true);
    setError(null);
    try {
      if (confirmState.kind === 'story') {
        await api.deleteStory(confirmState.id);
        setStories((prev) => prev.filter((s) => s.id !== confirmState.id));
        if (activeStory?.id === confirmState.id) {
          setActiveStory(null);
          setActiveChapterId(null);
          setRecentAppend(null);
          setRecentGen(null);
          setBrainstormPaths([]);
          navigate({ view: 'library' }, { replace: true });
        }
        showToast(`Deleted "${confirmState.title}".`);
      } else if (confirmState.kind === 'chapter' && activeStory) {
        const res = await api.deleteChapter(confirmState.id, Boolean(confirmState.unpublishStory));
        if (recentGen?.chapterId === confirmState.id) setRecentGen(null);
        if (recentAppend?.chapterId === confirmState.id) setRecentAppend(null);
        if (res.story) {
          setActiveStory(res.story);
          setStories((prev) =>
            prev.map((s) =>
              s.id === res.story!.id
                ? {
                    ...s,
                    status: res.story!.status,
                    isPublished: res.story!.isPublished,
                    chapterCount: res.story!.chapterCount,
                    totalWords: res.story!.totalWords,
                    freeChapterCount: res.story!.freeChapterCount,
                    updatedAt: res.story!.updatedAt,
                  }
                : s
            )
          );
          if (activeChapterId === confirmState.id) {
            setActiveChapterId(res.story.chapters[0]?.id ?? null);
          }
        } else {
          await refreshActiveStory(
            activeStory.id,
            activeChapterId === confirmState.id ? null : activeChapterId
          );
        }
        const suffix = res.storyMovedToDraft
          ? ' Story moved to Draft.'
          : res.freemiumAdjusted
          ? ' Another chapter was set free to maintain the 20% freemium minimum.'
          : '';
        showToast(`Deleted "${confirmState.title}".${suffix}`);
      }
      setConfirmState(null);
    } catch (err) {
      if (
        confirmState.kind === 'chapter' &&
        err instanceof ApiError &&
        err.code === 'LAST_PUBLISHED_CHAPTER'
      ) {
        setConfirmState({
          ...confirmState,
          unpublishStory: true,
          warningMessage: err.message,
        });
        return;
      }
      setError({
        message:
          err instanceof Error
            ? err.message
            : `Failed to delete ${confirmState.kind}.`,
        retryable: false,
      });
      setConfirmState(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleSetStoryStatus = async (
    storyId: string,
    title: string,
    nextStatus: StoryStatus
  ) => {
    try {
      const { story: updated } = await api.updateStory(storyId, {
        status: nextStatus,
        isPublished: nextStatus === 'published',
      });
      setStories((prev) =>
        prev.map((s) =>
          s.id === storyId
            ? {
                ...s,
                status: updated.status,
                isPublished: updated.isPublished,
                updatedAt: updated.updatedAt,
              }
            : s
        )
      );
      if (activeStory?.id === storyId) {
        setActiveStory(updated);
      }
      const msg =
        nextStatus === 'published'
          ? `Published "${title}".`
          : nextStatus === 'inactive'
          ? `Marked "${title}" inactive (hidden from readers).`
          : `Moved "${title}" to Draft.`;
      showToast(msg);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ONLY_DRAFT_CHAPTERS') {
        const details = err.details as { draftChapterCount?: number; blankChapterCount?: number } | undefined;
        const count = Number(details?.draftChapterCount ?? 1);
        setPendingPublishPrompt({
          storyId,
          title,
          draftChapterCount: Math.max(1, count),
          blankChapterCount: Number(details?.blankChapterCount ?? 0),
        });
        return;
      }
      setError({
        message: err instanceof Error ? err.message : 'Could not update story status.',
        retryable: false,
      });
    }
  };

  const confirmPublishWithDraftChapters = async () => {
    if (!pendingPublishPrompt) return;
    setPublishingWithDrafts(true);
    setError(null);
    try {
      const { story: updated, publishedDraftChapters = 0 } = await api.updateStory(
        pendingPublishPrompt.storyId,
        {
          ...(pendingPublishPrompt.payload ?? {}),
          status: 'published',
          isPublished: true,
          publishDraftChapters: true,
        }
      );
      setStories((prev) =>
        prev.map((s) =>
          s.id === pendingPublishPrompt.storyId
            ? {
                ...s,
                status: updated.status,
                isPublished: updated.isPublished,
                chapterCount: updated.chapterCount,
                totalWords: updated.totalWords,
                updatedAt: updated.updatedAt,
              }
            : s
        )
      );
      if (activeStory?.id === pendingPublishPrompt.storyId) {
        setActiveStory(updated);
      }
      if (pendingPublishPrompt.closeStoryModal) {
        setStoryModal(null);
      }
      const chNote =
        publishedDraftChapters > 0
          ? ` along with ${publishedDraftChapters} chapter${publishedDraftChapters === 1 ? '' : 's'}`
          : '';
      showToast(`Published "${pendingPublishPrompt.title}"${chNote}.`);
      setPendingPublishPrompt(null);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not publish story and chapters.',
        retryable: false,
      });
      setPendingPublishPrompt(null);
    } finally {
      setPublishingWithDrafts(false);
    }
  };

  const handleUpdateQuickStoryOption = async (patch: {
    targetAudience?: TargetAudience;
    writingStyle?: WritingStyle;
    storyLength?: StoryLength;
    language?: string;
    aiModel?: string;
    accessTier?: AccessTier;
  }) => {
    if (!activeStory) return;
    try {
      const { story: updated } = await api.updateStory(activeStory.id, patch);
      setActiveStory(updated);
      setStories((prev) =>
        prev.map((s) =>
          s.id === activeStory.id
            ? {
                ...s,
                ...patch,
                accessTier: updated.accessTier,
                freeChapterCount: updated.freeChapterCount,
                updatedAt: updated.updatedAt,
              }
            : s
        )
      );
      if (patch.accessTier) {
        const freeCount = getFreeChapterCount(patch.accessTier, updated.chapters.length);
        const msg =
          patch.accessTier === 'freemium'
            ? `Marked Freemium: first ${freeCount} of ${updated.chapters.length} chapters free.`
            : patch.accessTier === 'premium'
            ? 'Marked Premium: active subscription required to read.'
            : 'Marked Free: all chapters open to everyone.';
        showToast(msg);
      }
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not save option.',
        retryable: false,
      });
    }
  };

  const [togglingFreeChapterId, setTogglingFreeChapterId] = useState<string | null>(null);

  const handleToggleChapterFree = async (chapterId: string, nextIsFree: boolean) => {
    if (!activeStory) return;
    setTogglingFreeChapterId(chapterId);
    setError(null);
    try {
      const { story: updated, sequenceWarning } = await api.setChapterFree(chapterId, nextIsFree);
      setActiveStory(updated);
      setStories((prev) =>
        prev.map((s) =>
          s.id === updated.id
            ? {
                ...s,
                freeChapterCount: updated.freeChapterCount,
                updatedAt: updated.updatedAt,
              }
            : s
        )
      );
      if (sequenceWarning) {
        showToast(
          nextIsFree
            ? 'Marked chapter free. Warning: free chapters are not in sequence.'
            : 'Locked chapter behind sign-in. Warning: free chapters are not in sequence.'
        );
      } else {
        showToast(
          nextIsFree
            ? 'Chapter is now free for all readers.'
            : 'Chapter now requires reader sign-in.'
        );
      }
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not update chapter access.',
        retryable: false,
      });
    } finally {
      setTogglingFreeChapterId(null);
    }
  };

  const handleLoadSavedPrompt = async (prompt: SavedPrompt) => {
    setPromptText(prompt.promptText);
    try {
      const { prompt: updated } = await api.touchPrompt(prompt.id);
      setSavedPrompts((prev) => [updated, ...prev.filter((p) => p.id !== updated.id)]);
    } catch {
      // non-critical
    }
  };

  const handleSavePrompt = async () => {
    const trimmed = promptText.trim();
    if (trimmed.length < 3) return;
    try {
      const { prompt } = await api.savePrompt({ promptText: trimmed, mode: 'chapter' });
      setSavedPrompts((prev) => [prompt, ...prev.filter((p) => p.id !== prompt.id)]);
      showToast('Prompt saved for reuse.');
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not save prompt.',
        retryable: false,
      });
    }
  };

  const handleGenerate = async (action: GenerationAction) => {
    if (!activeStory) return;
    const trimmedPrompt = promptText.trim();
    if (trimmedPrompt.length < 3) {
      setError({
        message: 'Enter a short prompt describing what should happen next.',
        retryable: false,
      });
      return;
    }

    setError(null);
    setGeneratingAction(action);
    try {
      const result = await api.generateStory({
        storyId: activeStory.id,
        prompt: trimmedPrompt,
        action,
        language,
        model: aiModel,
        savePromptToLibrary: true,
      });

      setActiveStory(result.story);
      setActiveChapterId(result.chapter.id);
      setStories((prev) =>
        prev.map((s) =>
          s.id === result.story.id
            ? {
                ...s,
                chapterCount: result.story.chapterCount,
                totalWords: result.story.totalWords,
                updatedAt: result.story.updatedAt,
              }
            : s
        )
      );

      if (result.savedPrompt) {
        const sp = result.savedPrompt;
        setSavedPrompts((prev) => [sp, ...prev.filter((p) => p.id !== sp.id)]);
      }

      const otherChapters = result.story.chapters.filter((c) => c.id !== result.chapter.id);
      setQuickMergeTargetId(otherChapters[otherChapters.length - 1]?.id ?? '');
      setRecentGen({
        chapterId: result.chapter.id,
        suggestedTitle: result.suggestedTitle,
        action,
      });
      setRatedRecentGeneration(false);
      showToast(`Auto-saved as "${result.suggestedTitle}".`);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Generation failed. Please retry.',
        code: err instanceof ApiError ? err.code : undefined,
        retryable: err instanceof ApiError ? err.retryable : true,
        retryFn: () => void handleGenerate(action),
      });
    } finally {
      setGeneratingAction(null);
    }
  };

  const handleConfirmSplit = async (title: string) => {
    if (!activeStory || !splitRequest) return;
    setSplitting(true);
    setError(null);
    try {
      const result = await api.splitChapter(splitRequest.chapter.id, {
        title,
        startLineNumber: splitRequest.startLineNumber,
        content: splitRequest.content,
      });
      await refreshActiveStory(activeStory.id, result.newChapter.id);
      setSplitRequest(null);
      showToast(`Split chapter created as "${result.newChapter.title}".`);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not split chapter.',
        retryable: false,
      });
    } finally {
      setSplitting(false);
    }
  };

  const handleConfirmMerge = async (sourceId: string, targetId: string, deleteSource = true) => {
    if (!activeStory) return;
    setMerging(true);
    setError(null);
    try {
      await api.mergeChapter(sourceId, targetId, deleteSource);
      await refreshActiveStory(activeStory.id, targetId);
      setMergeSourceChapter(null);
      setRecentGen(null);
      showToast('Merged content into the selected chapter.');
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not merge chapters.',
        retryable: false,
      });
    } finally {
      setMerging(false);
    }
  };

  const handleAddBlankChapter = async () => {
    if (!activeStory) return;
    try {
      const { chapter } = await api.createChapter(activeStory.id, {
        title: `Untitled Chapter ${activeStory.chapters.length + 1}`,
        content: '',
        kind: 'chapter',
        isPublished: false,
      });
      await refreshActiveStory(activeStory.id, chapter.id);
      navigate(
        { view: 'editor', storyId: activeStory.id, chapterId: chapter.id },
        { replace: true }
      );
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not create blank chapter.',
        retryable: false,
      });
    }
  };

  const handleDeleteChapter = (chapterId: string, title: string) => {
    if (!activeStory) return;
    setConfirmState({ kind: 'chapter', id: chapterId, title });
  };

  const handleMoveChapter = (chapterId: string, direction: 'up' | 'down') => {
    if (!activeStory) return;
    const ids = activeStory.chapters.map((c) => c.id);
    const idx = ids.indexOf(chapterId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx === -1 || swapIdx < 0 || swapIdx >= ids.length) return;
    setReorderConfirm({ chapterId, direction });
  };

  const confirmMoveChapter = async () => {
    if (!activeStory || !reorderConfirm) return;
    const { chapterId, direction } = reorderConfirm;
    const ids = activeStory.chapters.map((c) => c.id);
    const idx = ids.indexOf(chapterId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx === -1 || swapIdx < 0 || swapIdx >= ids.length) {
      setReorderConfirm(null);
      return;
    }
    const nextIds = [...ids];
    [nextIds[idx], nextIds[swapIdx]] = [nextIds[swapIdx], nextIds[idx]];
    try {
      const { chapters } = await api.reorderChapters(activeStory.id, nextIds);
      setActiveStory((prev) => (prev ? { ...prev, chapters } : prev));
      setReorderConfirm(null);
      showToast('Chapter order updated and outline synchronized.');
    } catch (err) {
      setReorderConfirm(null);
      setError({
        message: err instanceof Error ? err.message : 'Could not reorder chapters.',
        retryable: false,
      });
    }
  };

  const handleChapterUpdated = useCallback((updated: Chapter) => {
    setActiveStory((prev) => {
      if (!prev) return prev;
      const chapters = prev.chapters.map((c) => (c.id === updated.id ? updated : c));
      const totalWords = chapters.reduce((sum, c) => sum + c.wordCount, 0);
      return { ...prev, chapters, totalWords, updatedAt: updated.updatedAt };
    });
  }, []);

  useEffect(() => {
    if (!activeStory) return;
    setStories((prev) => {
      let changed = false;
      const next = prev.map((s) => {
        if (s.id !== activeStory.id) return s;
        if (
          s.chapterCount === activeStory.chapterCount &&
          s.totalWords === activeStory.totalWords &&
          s.updatedAt === activeStory.updatedAt
        ) {
          return s;
        }
        changed = true;
        return {
          ...s,
          chapterCount: activeStory.chapterCount,
          totalWords: activeStory.totalWords,
          updatedAt: activeStory.updatedAt,
        };
      });
      return changed ? next : prev;
    });
  }, [activeStory?.id, activeStory?.chapterCount, activeStory?.totalWords, activeStory?.updatedAt]);

  const activeChapter =
    activeStory?.chapters.find((c) => c.id === activeChapterId) ?? activeStory?.chapters[0] ?? null;

  const activeChapterIndex =
    activeStory && activeChapter
      ? activeStory.chapters.findIndex((c) => c.id === activeChapter.id)
      : -1;
  const prevChapter =
    activeStory && activeChapterIndex > 0 ? activeStory.chapters[activeChapterIndex - 1] : null;
  const nextChapter =
    activeStory && activeChapterIndex >= 0 && activeChapterIndex < activeStory.chapters.length - 1
      ? activeStory.chapters[activeChapterIndex + 1]
      : null;

  const firstChapter = activeStory && activeStory.chapters.length > 0 ? activeStory.chapters[0] : null;
  const lastChapter =
    activeStory && activeStory.chapters.length > 0
      ? activeStory.chapters[activeStory.chapters.length - 1]
      : null;

  const readAloud = useReadAloud(
    view === 'reader' && activeChapter && !activeChapter.isLocked ? activeChapter.id : null,
    activeChapter?.title ?? '',
    activeChapter?.isLocked ? '' : activeChapter?.content ?? '',
    language
  );

  // Reader keyboard shortcuts: ArrowLeft / ArrowRight navigate chapters, F toggles Focus Mode, Escape exits Focus Mode
  useEffect(() => {
    if (view !== 'reader' || !activeStory) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (
        storyModal ||
        authModal ||
        mergeSourceChapter ||
        splitRequest ||
        showOutline ||
        showExport ||
        showSvgModal ||
        showOpenRouterModal ||
        confirmState ||
        accountModalTab
      ) {
        return;
      }

      if (e.key === 'ArrowLeft' && prevChapter) {
        e.preventDefault();
        handleReaderSelectChapter(prevChapter.id);
      } else if (e.key === 'ArrowRight' && nextChapter) {
        e.preventDefault();
        handleReaderSelectChapter(nextChapter.id);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setReaderFocusMode((prev) => !prev);
      } else if (e.key === 'Escape' && readerFocusMode) {
        setReaderFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    view,
    activeStory,
    prevChapter,
    nextChapter,
    readerFocusMode,
    handleReaderSelectChapter,
    storyModal,
    authModal,
    mergeSourceChapter,
    splitRequest,
    showOutline,
    showExport,
    showSvgModal,
    showOpenRouterModal,
    confirmState,
    accountModalTab,
  ]);

  // Stop speech when leaving Reader mode
  useEffect(() => {
    if (view !== 'reader') {
      readAloud.stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // Record a unique chapter view whenever an unlocked chapter is opened in Reader mode
  const activeChapterUnlockedId =
    view === 'reader' && activeChapter && !activeChapter.isLocked ? activeChapter.id : null;
  useEffect(() => {
    if (!activeChapterUnlockedId) return;
    let cancelled = false;
    void api
      .recordChapterView(activeChapterUnlockedId)
      .then((res) => {
        if (!cancelled) applyChapterStats(activeChapterUnlockedId, res.stats);
      })
      .catch(() => {
        // non-critical telemetry
      });
    return () => {
      cancelled = true;
    };
  }, [activeChapterUnlockedId, user?.id, applyChapterStats]);

  const handleInsertSvgFromModal = async (svg: string) => {
    if (!activeChapter) return;
    if (view === 'editor') {
      setInsertSvgRequest({ svg, nonce: Date.now() });
      showToast('Inserted SVG illustration plate.');
      return;
    }
    // In reader view append plate cleanly and persist
    const nextContent = `${activeChapter.content.trimEnd()}\n\n\`\`\`svg\n${svg}\n\`\`\`\n`;
    try {
      const { chapter } = await api.updateChapter(activeChapter.id, {
        content: nextContent,
        saveRevisionNote: 'Embedded SVG illustration plate',
      });
      handleChapterUpdated(chapter);
      showToast('Embedded SVG plate into chapter.');
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not embed SVG plate.',
        retryable: false,
      });
    }
  };

  const handleContinueStory = async (
    overrideDirection?: string,
    destinationOverride?: ContinueDestination
  ) => {
    if (!activeStory) return;
    const direction = (overrideDirection ?? promptText).trim();
    if (direction.length < 3) {
      setError({
        message: 'Enter a continuation prompt before using Continue Story.',
        retryable: false,
      });
      return;
    }
    const targetChapterId = activeChapter?.id;
    const destination = destinationOverride ?? 'append';

    setError(null);
    setContinuing(true);
    setRecentGen(null);
    setRecentAppend(null);
    setBrainstormPaths([]);

    try {
      const result = await api.continueStory({
        storyId: activeStory.id,
        chapterId: targetChapterId,
        destination,
        direction,
        language,
        model: aiModel,
        savePromptToLibrary: direction.length >= 3,
      });

      setActiveStory(result.story);
      setActiveChapterId(result.chapter.id);
      setStories((prev) =>
        prev.map((s) =>
          s.id === result.story.id
            ? {
                ...s,
                chapterCount: result.story.chapterCount,
                totalWords: result.story.totalWords,
                updatedAt: result.story.updatedAt,
              }
            : s
        )
      );

      if (result.savedPrompt) {
        const sp = result.savedPrompt;
        setSavedPrompts((prev) => [sp, ...prev.filter((p) => p.id !== sp.id)]);
      }

      if (result.mode === 'append') {
        const addedWords = countWords(result.appendedText ?? '');
        setRecentAppend({
          chapterId: result.chapter.id,
          chapterTitle: result.chapter.title,
          previousRevisionId: result.previousRevisionId ?? null,
          addedWords,
        });
        showToast(`Continued "${result.chapter.title}" (+${addedWords} words).`);
      } else {
        const others = result.story.chapters.filter((c) => c.id !== result.chapter.id);
        setQuickMergeTargetId(others[others.length - 1]?.id ?? '');
        setRecentGen({
          chapterId: result.chapter.id,
          suggestedTitle: result.suggestedTitle,
          action: 'chapter',
        });
        setRatedRecentGeneration(false);
        showToast(`Continued into "${result.suggestedTitle}".`);
      }
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not continue the story. Please retry.',
        code: err instanceof ApiError ? err.code : undefined,
        retryable: err instanceof ApiError ? err.retryable : true,
        retryFn: () => void handleContinueStory(overrideDirection, destinationOverride),
      });
    } finally {
      setContinuing(false);
    }
  };

  const handleUndoAppend = async () => {
    if (!recentAppend || !recentAppend.previousRevisionId) return;
    try {
      const { chapter: restored } = await api.restoreRevision(
        recentAppend.chapterId,
        recentAppend.previousRevisionId
      );
      handleChapterUpdated(restored);
      setRecentAppend(null);
      showToast('Reverted the last continuation append.');
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not undo append.',
        retryable: false,
      });
    }
  };

  const handleBrainstormPaths = async () => {
    if (!activeStory) return;
    setError(null);
    setBrainstorming(true);
    try {
      const res = await api.brainstormPaths({
        storyId: activeStory.id,
        chapterId: activeChapter?.id,
        language,
        model: aiModel,
      });
      setBrainstormPaths(res.paths);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not brainstorm next paths.',
        code: err instanceof ApiError ? err.code : undefined,
        retryable: err instanceof ApiError ? err.retryable : true,
        retryFn: () => void handleBrainstormPaths(),
      });
    } finally {
      setBrainstorming(false);
    }
  };

  const handleOutlineDraftCreated = (
    chapter: Chapter,
    refreshedStory: StoryDetail,
    navigation: 'preview' | 'stay'
  ) => {
    setActiveStory(refreshedStory);
    setActiveChapterId(chapter.id);
    setStories((prev) =>
      prev.map((s) =>
        s.id === refreshedStory.id
          ? {
              ...s,
              chapterCount: refreshedStory.chapterCount,
              totalWords: refreshedStory.totalWords,
              updatedAt: refreshedStory.updatedAt,
            }
          : s
      )
    );
    if (navigation === 'preview') {
      setShowOutline(false);
      navigate({ view: 'reader', storyId: refreshedStory.id, chapterId: chapter.id });
    }
    showToast(`Drafted "${chapter.title}" from outline.`);
  };

  const handleStorySynced = (refreshedStory: StoryDetail) => {
    setActiveStory(refreshedStory);
    setActiveChapterId((current) =>
      current && refreshedStory.chapters.some((c) => c.id === current)
        ? current
        : refreshedStory.chapters[0]?.id ?? null
    );
    setStories((prev) =>
      prev.map((s) =>
        s.id === refreshedStory.id
          ? {
              ...s,
              chapterCount: refreshedStory.chapterCount,
              totalWords: refreshedStory.totalWords,
              updatedAt: refreshedStory.updatedAt,
            }
          : s
      )
    );
  };

  const mergeCandidates =
    activeStory && recentGen
      ? activeStory.chapters.filter((c) => c.id !== recentGen.chapterId)
      : [];

  const hasWorkspace = Boolean(activeStory && (view === 'editor' || view === 'reader'));

  return (
    <div
      className={`flex min-h-screen flex-col bg-white text-[#001E2B] dark:bg-[#0B0F14] dark:text-[#E5E9F0] ${
        hasWorkspace ? 'lg:h-screen lg:min-h-0 lg:overflow-hidden' : ''
      }`}
    >
      <div className={`no-print flex min-h-screen flex-col ${hasWorkspace ? 'lg:h-full lg:min-h-0' : ''}`}>
        <TopControlBar
          view={view}
          onChangeView={(nextView) => {
            if (nextView === 'library') {
              navigate({ view: 'library' });
              return;
            }
            if (nextView === 'login') {
              navigate({ view: 'login', next: null });
              return;
            }
            if (nextView === 'admin') {
              if (!user) {
                navigate({ view: 'login', next: `/admin/${adminTab}` });
                return;
              }
              if (!isAdmin) {
                setAuthModal({
                  tab: 'writer',
                  reason: 'Administrator access is required for the Admin Dashboard.',
                });
                return;
              }
              navigate({ view: 'admin', tab: adminTab });
              return;
            }
            if (nextView === 'author') {
              if (!user) {
                navigate({ view: 'login', next: `/author/${authorTab}` });
                return;
              }
              if (!isStaff) {
                setAuthModal({
                  tab: 'writer',
                  reason: 'Writer or admin access is required for Author Studio.',
                });
                return;
              }
              navigate({ view: 'author', tab: authorTab });
              return;
            }
            if (nextView === 'reader') {
              if (activeStory) {
                navigate({ view: 'reader', storyId: activeStory.id, chapterId: activeChapterId });
              }
              return;
            }
            if (nextView === 'editor') {
              if (!activeStory) return;
              if (!canEditActiveStory) {
                setAuthModal({
                  tab: 'writer',
                  reason:
                    user?.role === 'writer'
                      ? 'You can only edit stories you created. Sign in as the author or admin.'
                      : 'Sign in on the Writers tab to edit your stories.',
                });
                return;
              }
              navigate({ view: 'editor', storyId: activeStory.id, chapterId: activeChapterId });
            }
          }}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onOpenNewStory={() => setStoryModal('create')}
          activeStory={activeStory}
          openRouterConnected={openRouterConfig.connected}
          openRouterActiveCount={openRouterConfig.selectedModels.length}
          onOpenOpenRouter={() => setShowOpenRouterModal(true)}
          promptText={promptText}
          onPromptTextChange={setPromptText}
          savedPrompts={savedPrompts}
          onLoadSavedPrompt={(p) => void handleLoadSavedPrompt(p)}
          onSavePrompt={() => void handleSavePrompt()}
          user={user}
          isAdmin={isAdmin}
          canCreateStory={isStaff}
          canEditActiveStory={canEditActiveStory}
          onOpenAuth={() => setAuthModal({ tab: 'reader' })}
          onOpenAccountModal={(tab) => setAccountModalTab(tab)}
          onLogout={() => void handleLogout()}
          onNavigatePath={(path) => {
            const dest = parseLocation(
              path.split('?')[0] || '/',
              path.includes('?') ? path.slice(path.indexOf('?')) : ''
            );
            if (dest.view === 'reader' || dest.view === 'editor') {
              void handleOpenStory(dest.storyId, dest.chapterId ?? undefined, {
                targetView: dest.view,
              });
            } else {
              navigate(dest);
            }
          }}
          onOpenFullStorySettings={() => setStoryModal('edit')}
          onOpenOutline={() => setShowOutline(true)}
          onOpenExport={() => setShowExport(true)}
          onOpenEditorHelp={() => setEditorHelpOpen(true)}
          continueDestination={continueDestination}
          onContinueDestinationChange={setContinueDestination}
          onContinueStory={() => void handleContinueStory()}
          continuing={continuing}
          onBrainstormPaths={() => void handleBrainstormPaths()}
          brainstorming={brainstorming}
          generatingAction={generatingAction}
          onGenerate={(action) => void handleGenerate(action)}
          activeChapterTitle={activeChapter?.title ?? null}
          readerDock={
            activeStory && view === 'reader' ? (
              <ReaderDock
                prefs={readerPrefs}
                onChangePrefs={setReaderPrefs}
                readAloudSupported={readAloud.supported && !activeChapter?.isLocked}
                readAloudStatus={readAloud.status}
                readAloudRate={readAloud.rate}
                onToggleReadAloud={readAloud.togglePlayPause}
                onStopReadAloud={readAloud.stop}
                onChangeRate={readAloud.setReadingRate}
                canPrev={Boolean(prevChapter)}
                canNext={Boolean(nextChapter)}
                onFirstChapter={() => {
                  if (firstChapter && firstChapter.id !== activeChapter?.id) {
                    handleReaderSelectChapter(firstChapter.id);
                  }
                }}
                onPrevChapter={() => {
                  if (prevChapter) handleReaderSelectChapter(prevChapter.id);
                }}
                onNextChapter={() => {
                  if (nextChapter) handleReaderSelectChapter(nextChapter.id);
                }}
                onLastChapter={() => {
                  if (lastChapter && lastChapter.id !== activeChapter?.id) {
                    handleReaderSelectChapter(lastChapter.id);
                  }
                }}
                chapterLabel={
                  activeChapter && activeStory.chapters.length > 0
                    ? `Ch ${activeChapter.chapterOrder} / ${activeStory.chapters.length}`
                    : '—'
                }
                scrollProgress={readerScrollProgress}
                chapterWordCount={activeChapter?.isLocked ? 0 : activeChapter?.wordCount ?? 0}
                focusMode={readerFocusMode}
                onToggleFocusMode={() => setReaderFocusMode((prev) => !prev)}
              />
            ) : undefined
          }
        />

        {siteConfig.announcementBanner.enabled && siteConfig.announcementBanner.text.trim() && (
          <div
            role="status"
            data-testid="site-announcement-banner"
            className={`border-b px-4 py-2 text-center text-xs font-medium lg:px-6 ${
              siteConfig.announcementBanner.tone === 'warning'
                ? 'border-amber-300/70 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200'
                : siteConfig.announcementBanner.tone === 'success'
                ? 'border-teal-300/70 bg-teal-50 text-teal-900 dark:border-teal-800/60 dark:bg-teal-950/50 dark:text-teal-200'
                : 'border-sky-300/70 bg-sky-50 text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/50 dark:text-sky-200'
            }`}
          >
            {siteConfig.announcementBanner.text}
          </div>
        )}

        {siteConfig.maintenanceMode && isAdmin && (
          <div
            data-testid="maintenance-admin-bar"
            className="flex flex-wrap items-center justify-center gap-2 border-b border-amber-400/60 bg-amber-500/15 px-4 py-1.5 text-center text-[11px] font-medium text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
          >
            <Wrench className="h-3.5 w-3.5 shrink-0" />
            <span>Maintenance mode is active — visible only to administrators.</span>
          </div>
        )}

        {error && (
          <div className="mx-auto w-full max-w-7xl px-4 pt-3 lg:px-6">
            <ErrorBanner
              message={error.message}
              code={error.code}
              retryable={error.retryable}
              onRetry={error.retryFn}
              onDismiss={() => setError(null)}
            />
          </div>
        )}

        {!authChecked && (view === 'admin' || view === 'author' || view === 'editor') ? (
          <main className="flex flex-1 items-center justify-center px-4 py-20">
            <div className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Checking session…
            </div>
          </main>
        ) : siteConfig.maintenanceMode && !isAdmin && view !== 'login' ? (
          <main className="flex flex-1 items-center justify-center px-4 py-24">
            <div
              data-testid="maintenance-screen"
              className="mx-auto flex max-w-md flex-col items-center rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-[#11161D]"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                <Wrench className="h-6 w-6" />
              </div>
              <h1 className="mt-4 font-display text-2xl font-semibold text-slate-900 dark:text-slate-50">
                We’ll be right back
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {siteConfig.maintenanceMessage ||
                  'KathaaKaar is undergoing brief scheduled maintenance. Please check back shortly.'}
              </p>
              <button
                type="button"
                onClick={() => navigate({ view: 'login', next: '/admin/settings' })}
                className="mt-6 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Administrator sign in
              </button>
            </div>
          </main>
        ) : view === 'login' ? (
          <main className="flex flex-1 flex-col">
            <LoginPage
              nextPath={loginNext}
              onAuthenticated={(nextUser) => void handleAuthenticated(nextUser, 'page')}
              onBackToLibrary={() => navigate({ view: 'library' })}
            />
          </main>
        ) : view === 'admin' ? (
          <main className="flex-1">
            {isAdmin && user ? (
              <AdminDashboard
                currentUser={user}
                activeTab={adminTab}
                onTabChange={(nextTab) => navigate({ view: 'admin', tab: nextTab })}
                onOpenStory={(id) => void handleOpenStory(id)}
                onPlansUpdated={(nextPlans) => setBillingPlans(nextPlans)}
                onSiteConfigUpdated={(nextCfg) => setSiteConfig(nextCfg)}
                onStoriesChanged={() => {
                  void api
                    .listStories()
                    .then((res) => setStories(res.stories))
                    .catch(() => {
                      // non-fatal refresh
                    });
                  if (activeStory) {
                    void refreshActiveStory(activeStory.id, activeChapterId).catch(() => null);
                  }
                }}
                onToast={showToast}
              />
            ) : (
              <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
                <ShieldAlert className="h-10 w-10 text-amber-600 dark:text-amber-400" />
                <h1 className="mt-4 font-display text-2xl font-semibold text-slate-900 dark:text-slate-50">
                  Access denied
                </h1>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  Administrator permissions are required to view the Admin Dashboard.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate({ view: 'library' })}
                    className="rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    Back to Library
                  </button>
                  {isStaff && (
                    <button
                      type="button"
                      onClick={() => navigate({ view: 'author', tab: 'dashboard' })}
                      className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Author Studio
                    </button>
                  )}
                </div>
              </div>
            )}
          </main>
        ) : view === 'author' ? (
          <main className="flex-1">
            {isStaff && user ? (
              <AuthorHub
                currentUser={user}
                activeTab={authorTab}
                onTabChange={(nextTab) => navigate({ view: 'author', tab: nextTab })}
                stories={stories}
                onCreateNew={() => setStoryModal('create')}
                onEditStory={(id) => void handleOpenStory(id, undefined, { targetView: 'editor' })}
                onOpenStory={(id) => void handleOpenStory(id)}
                onNavigatePath={(path) => {
                  const dest = parseLocation(
                    path.split('?')[0] || '/',
                    path.includes('?') ? path.slice(path.indexOf('?')) : ''
                  );
                  if (dest.view === 'reader' || dest.view === 'editor') {
                    void handleOpenStory(dest.storyId, dest.chapterId ?? undefined, {
                      targetView: dest.view,
                    });
                  } else {
                    navigate(dest);
                  }
                }}
                onDeleteStory={(id, title) => void handleDeleteStory(id, title)}
              />
            ) : (
              <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
                <ShieldAlert className="h-10 w-10 text-amber-600 dark:text-amber-400" />
                <h1 className="mt-4 font-display text-2xl font-semibold text-slate-900 dark:text-slate-50">
                  Writer access required
                </h1>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  Sign in with a writer or administrator account to access Author Studio.
                </p>
                <div className="mt-6 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate({ view: 'library' })}
                    className="rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    Back to Library
                  </button>
                </div>
              </div>
            )}
          </main>
        ) : view === 'editor' && activeStory && user && !canEditActiveStory ? (
          <main className="flex flex-1 items-center justify-center px-4 py-20">
            <div className="flex max-w-md flex-col items-center text-center">
              <ShieldAlert className="h-10 w-10 text-amber-600 dark:text-amber-400" />
              <h1 className="mt-4 font-display text-2xl font-semibold text-slate-900 dark:text-slate-50">
                Access denied
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                You can only edit stories you created.
              </p>
              <div className="mt-6 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    navigate({
                      view: 'reader',
                      storyId: activeStory.id,
                      chapterId: activeChapterId,
                    })
                  }
                  className="rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  Open in Reader
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ view: 'library' })}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Back to Library
                </button>
              </div>
            </div>
          </main>
        ) : (view === 'reader' || view === 'editor') && !activeStory && !error ? (
          <main className="flex flex-1 items-center justify-center px-4 py-20">
            <div className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading story…
            </div>
          </main>
        ) : view === 'library' || !activeStory ? (
          <main className="flex-1">
            <LibraryView
              stories={stories}
              loading={loadingStories}
              canCreateStory={isStaff}
              canManageStory={canManageStory}
              isAdmin={isAdmin}
              isAuthenticated={Boolean(user)}
              recentReads={recentReads}
              readState={readState}
              bookshelves={bookshelves}
              readingStats={readingStats}
              onToggleStoryRead={user ? handleToggleStoryRead : undefined}
              onRequestSignIn={(reason) => setAuthModal({ tab: 'reader', reason })}
              onOpenStory={(id, chapterId) => void handleOpenStory(id, chapterId)}
              onCreateNew={() => setStoryModal('create')}
              onDeleteStory={(id, title) => void handleDeleteStory(id, title)}
              onSetStoryStatus={(id, title, nextStatus) =>
                void handleSetStoryStatus(id, title, nextStatus)
              }
              featuredCount={siteConfig.featuredCount}
              rotationSeconds={siteConfig.rotationSeconds}
              currentUserId={user?.id ?? null}
              enableFollows={siteConfig.enableFollows}
            />
          </main>
        ) : (
          <main
            className={`flex flex-1 flex-col lg:min-h-0 lg:flex-1 lg:flex-row lg:overflow-hidden ${
              view === 'reader' ? 'lg:overflow-hidden' : ''
            }`}
          >
            {!(view === 'reader' && readerFocusMode) && (
            <ChapterSidebar
              story={activeStory}
              stories={stories}
              mode={view === 'reader' || !canEditActiveStory ? 'reader' : 'editor'}
              isAdmin={isAdmin}
              onSetStoryStatus={(nextStatus) =>
                void handleSetStoryStatus(activeStory.id, activeStory.title, nextStatus)
              }
              onToggleChapterFree={(chapterId, nextIsFree) =>
                void handleToggleChapterFree(chapterId, nextIsFree)
              }
              togglingFreeChapterId={togglingFreeChapterId}
              activeChapterId={activeChapter?.id ?? null}
              readChapterIds={user ? readState[activeStory.id]?.readChapterIds ?? [] : []}
              isStoryManuallyRead={user ? Boolean(readState[activeStory.id]?.manuallyRead) : false}
              showReadProgress={Boolean(user)}
              onToggleChapterRead={user ? handleToggleChapterRead : undefined}
              onOpenStory={(id) => void handleOpenStory(id)}
              onReactToStory={(r) => void handleReactToStory(r)}
              reactingStory={reactingStory}
              onSelectChapter={(id) => {
                if (view === 'reader') {
                  handleReaderSelectChapter(id);
                } else {
                  setActiveChapterId(id);
                  setBrainstormPaths([]);
                  if (activeStory) {
                    navigate(
                      { view: 'editor', storyId: activeStory.id, chapterId: id },
                      { replace: true }
                    );
                  }
                }
              }}
              onAddBlankChapter={() => void handleAddBlankChapter()}
              onDeleteChapter={(id, title) => void handleDeleteChapter(id, title)}
              onMoveChapter={(id, dir) => void handleMoveChapter(id, dir)}
              onOpenMergeDialog={(ch) => setMergeSourceChapter(ch)}
              currentUserId={user?.id ?? null}
              enableFollows={siteConfig.enableFollows}
              isAuthenticated={Boolean(user)}
              onRequireSignIn={(reason) => setAuthModal({ tab: 'reader', reason })}
            />
            )}

            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              {/* Brainstormed 3 Next Paths Picker (Editor mode only) */}
              {view === 'editor' && brainstormPaths.length > 0 && (
                <div className="border-b border-slate-200 bg-white px-4 py-4 lg:px-6 dark:border-slate-800 dark:bg-[#10151C]">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      <Compass className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                      Choose where to continue from {activeChapter ? `“${activeChapter.title}”` : 'here'}
                    </div>
                    <button
                      type="button"
                      onClick={() => setBrainstormPaths([])}
                      aria-label="Close suggested paths"
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    {brainstormPaths.map((p, idx) => (
                      <div
                        key={idx}
                        className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-[#3D4F58] dark:bg-[#112733]"
                      >
                        <div>
                          <div className="text-[11px] font-medium text-teal-800 dark:text-teal-400">
                            {p.tone}
                          </div>
                          <h4 className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                            {p.title}
                          </h4>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {p.summary}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={continuing}
                          onClick={() => {
                            setPromptText(p.prompt);
                            setPendingPathChoice(p);
                          }}
                          className="mt-3 w-full rounded bg-teal-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          Use this path
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Post-Continue Append Banner with instant Undo (Editor mode only) */}
              {view === 'editor' && recentAppend && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-700/25 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-950 lg:px-6 dark:border-teal-500/30 dark:bg-teal-950/35 dark:text-teal-100">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                    <span>
                      Continued seamlessly at the end of <strong>“{recentAppend.chapterTitle}”</strong> (+{recentAppend.addedWords} words saved).
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {recentAppend.previousRevisionId && (
                      <button
                        type="button"
                        onClick={() => void handleUndoAppend()}
                        className="inline-flex items-center gap-1 rounded border border-teal-700/30 bg-white px-2.5 py-1 font-medium text-teal-900 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-slate-900 dark:text-teal-200 dark:hover:bg-teal-900/60"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        Undo Append
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setRecentAppend(null)}
                      aria-label="Dismiss continuation notice"
                      className="rounded p-1 text-teal-800 hover:bg-teal-100 dark:text-teal-300 dark:hover:bg-teal-900/60"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Post-Generation Auto-Save + Merge Content into Chapter Banner (Editor mode only) */}
              {view === 'editor' && recentGen && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-700/25 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-950 lg:px-6 dark:border-teal-500/30 dark:bg-teal-950/35 dark:text-teal-100">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                    <span>
                      Auto-saved new {recentGen.action.replace('_', ' ')} as{' '}
                      <strong>“{recentGen.suggestedTitle}”</strong>.
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!ratedRecentGeneration && activeStory && (
                      <>
                        <span className="text-teal-900 dark:text-teal-200">Was this draft useful?</span>
                        {(['good', 'bad'] as const).map((rating) => (
                          <button
                            key={rating}
                            type="button"
                            onClick={async () => {
                              try {
                                await api.rateGeneration({
                                  chapterId: recentGen.chapterId,
                                  model: activeStory.aiModel,
                                  rating,
                                });
                                setRatedRecentGeneration(true);
                                showToast(rating === 'good' ? 'Thanks — model rated useful.' : 'Thanks — model feedback saved.');
                              } catch {
                                showToast('Could not save model feedback.');
                              }
                            }}
                            className="rounded border border-teal-700/30 px-2 py-1 text-xs capitalize hover:bg-teal-100 dark:border-teal-500/40 dark:hover:bg-teal-900"
                          >
                            {rating}
                          </button>
                        ))}
                      </>
                    )}
                    {mergeCandidates.length > 0 && (
                      <>
                        <label htmlFor="quick-merge-select" className="text-teal-900 dark:text-teal-200">
                          Merge content into chapter:
                        </label>
                        <select
                          id="quick-merge-select"
                          value={quickMergeTargetId}
                          onChange={(e) => setQuickMergeTargetId(e.target.value)}
                          className="rounded border border-teal-700/30 bg-white px-2 py-1 text-xs text-slate-900 dark:border-teal-500/40 dark:bg-slate-900 dark:text-slate-100"
                        >
                          {mergeCandidates.map((ch) => (
                            <option key={ch.id} value={ch.id}>
                              Ch {String(ch.chapterOrder).padStart(2, '0')} — {ch.title}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={!quickMergeTargetId || merging}
                          onClick={() => void handleConfirmMerge(recentGen.chapterId, quickMergeTargetId, true)}
                          className="inline-flex items-center gap-1 rounded bg-teal-800 px-3 py-1 font-medium text-white hover:bg-teal-900 disabled:opacity-50 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          <GitMerge className="h-3.5 w-3.5" />
                          {merging ? 'Merging…' : 'Merge'}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setRecentGen(null)}
                      aria-label="Keep as new chapter"
                      className="rounded p-1 text-teal-800 hover:bg-teal-100 dark:text-teal-300 dark:hover:bg-teal-900/60"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {!activeChapter ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-20 text-center">
                  <BookOpen className="h-8 w-8 text-slate-400 dark:text-slate-500" />
                  <h2 className="mt-4 font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
                    Begin “{activeStory.title}”
                  </h2>
                  <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-400">
                    {view === 'reader'
                      ? 'This story does not have any chapters yet. Switch to Editor mode when you are ready to write.'
                      : 'Write a prompt in the top panel and select Generate Chapter, or open a blank chapter to draft directly in Monaco Editor.'}
                  </p>
                  {view === 'editor' && (
                    <button
                      type="button"
                      onClick={() => void handleAddBlankChapter()}
                      className="mt-6 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                    >
                      Create blank chapter
                    </button>
                  )}
                </div>
              ) : view === 'editor' && canEditActiveStory ? (
                <MonacoChapterEditor
                  key={activeChapter.id}
                  story={activeStory}
                  chapter={activeChapter}
                  theme={theme}
                  language={language}
                  aiModel={aiModel}
                  onChapterUpdated={handleChapterUpdated}
                  onStoryUpdated={(updatedStory, notice) => {
                    setActiveStory(updatedStory);
                    setStories((prev) =>
                      prev.map((s) =>
                        s.id === updatedStory.id
                          ? {
                              ...s,
                              status: updatedStory.status,
                              isPublished: updatedStory.isPublished,
                              chapterCount: updatedStory.chapterCount,
                              totalWords: updatedStory.totalWords,
                              freeChapterCount: updatedStory.freeChapterCount,
                              updatedAt: updatedStory.updatedAt,
                            }
                          : s
                      )
                    );
                    if (notice) showToast(notice);
                  }}
                  onOpenSvgModal={() => setShowSvgModal(true)}
                  insertSvgRequest={insertSvgRequest}
                  onSvgInserted={() => setInsertSvgRequest(null)}
                   onRequestSplit={(startLineNumber, selectedText, content) => {
                     if (activeChapter) {
                       setSplitRequest({ chapter: activeChapter, startLineNumber, selectedText, content });
                     }
                   }}
                  helpOpen={editorHelpOpen}
                  onHelpOpenChange={setEditorHelpOpen}
                />
              ) : (
                <ReaderView
                  chapter={activeChapter}
                  storyId={activeStory.id}
                  storyLanguage={activeStory.language}
                  storyOwnerId={activeStory.ownerId ?? null}
                  currentUser={user}
                  currentShelf={bookshelves[activeStory.id] ?? null}
                  onSetShelf={(shelf) => void handleSetStoryShelf(activeStory.id, shelf)}
                  accessTier={activeStory.accessTier}
                  freeChapterCount={
                    activeStory.freeChapterCount ??
                    getFreeChapterCount(activeStory.accessTier, activeStory.chapters.length)
                  }
                  hasCustomFreeSelection={hasCustomFreemiumSelection(activeStory.chapters)}
                  isAuthenticated={Boolean(user)}
                  billingPlans={billingPlans}
                  prevChapter={prevChapter}
                  nextChapter={nextChapter}
                  onSelectChapter={handleReaderSelectChapter}
                  isChapterRead={
                    user ? isChapterMarkedRead(activeStory.id, activeChapter.id, readState) : false
                  }
                  onToggleChapterRead={
                    user
                      ? (nextIsRead) => handleToggleChapterRead(activeChapter.id, nextIsRead)
                      : undefined
                  }
                  prefs={readerPrefs}
                  onScrollProgressChange={handleReaderScrollProgress}
                  restoreRequest={restoreRequest}
                  onRestoreApplied={handleRestoreApplied}
                  onRequestSignIn={(reason) => setAuthModal({ tab: 'reader', reason })}
                  onRequestSubscribe={(initialPlan) => {
                    if (!user) {
                      setAuthModal({
                        tab: 'reader',
                        reason: 'Sign in with your email first to subscribe to Premium.',
                      });
                      return;
                    }
                    setSubscriptionModal({
                      initialPlan: initialPlan ?? 'yearly',
                      contextTitle: activeStory.title,
                    });
                  }}
                  onReactToChapter={(r) => void handleReactToChapter(activeChapter.id, r)}
                  reactingChapter={reactingChapter}
                  enableReports={siteConfig.enableReports}
                  enableTranslation={siteConfig.enableTranslation}
                  enableComments={siteConfig.enableComments}
                  onReportIssue={() => setShowReportModal(true)}
                />
              )}
            </div>
          </main>
        )}
      </div>

      {/* Print-only Book Edition for Save as PDF */}
      {activeStory && (
        <div className="print-book">
          <div className="print-cover">
            <p style={{ fontSize: '10pt', letterSpacing: '0.12em', color: '#475569', marginBottom: '12pt' }}>
              KathaaKaar Edition
            </p>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '36pt', lineHeight: 1.15, marginBottom: '16pt' }}>
              {activeStory.title}
            </h1>
            {activeStory.synopsis && (
              <p style={{ maxWidth: '48ch', fontStyle: 'italic', color: '#334155', marginBottom: '18pt' }}>
                {activeStory.synopsis}
              </p>
            )}
            <p style={{ fontSize: '10pt', color: '#64748b' }}>
              {activeStory.targetAudience} · {activeStory.writingStyle} · {activeStory.language} ·{' '}
              {activeStory.totalWords.toLocaleString()} words
            </p>
          </div>
          {activeStory.chapters
            .filter((ch) => !ch.isLocked)
            .map((ch) => (
              <section key={ch.id} className="print-chapter">
                <p style={{ fontSize: '9.5pt', color: '#64748b', marginBottom: '4pt' }}>
                  Chapter {ch.chapterOrder}
                </p>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '22pt', marginBottom: '18pt' }}>
                  {ch.title}
                </h2>
                <RichTextView content={ch.content} />
              </section>
            ))}
        </div>
      )}

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="no-print fixed right-5 bottom-5 z-50 rounded-md border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg dark:border-slate-600 dark:bg-slate-800"
        >
          {toast}
        </div>
      )}

      {/* Modals */}
      {authModal && (
        <AuthModal
          initialTab={authModal.tab}
          reasonMessage={authModal.reason}
          onAuthenticated={(nextUser) => void handleAuthenticated(nextUser, 'modal')}
          onOpenFullLogin={() => {
            const current = `${window.location.pathname}${window.location.search}`;
            const next = safeInternalNextPath(current);
            setAuthModal(null);
            navigate({ view: 'login', next });
          }}
          onClose={() => setAuthModal(null)}
        />
      )}

      {user && accountModalTab && (
        <AccountProfileModal
          initialTab={accountModalTab}
          user={user}
          onUserUpdated={(updatedUser) => setUser(updatedUser)}
          onOpenStory={(id, chapterId) => void handleOpenStory(id, chapterId)}
          onOpenSubscription={() => {
            setAccountModalTab(null);
            setSubscriptionModal({ initialPlan: 'yearly' });
          }}
          onShelfUpdated={(storyId, shelf) => {
            setBookshelves((prev) => {
              const next = { ...prev };
              if (shelf === null) delete next[storyId];
              else next[storyId] = shelf;
              return next;
            });
          }}
          onStatsUpdated={(stats) => setReadingStats(stats)}
          onClose={() => setAccountModalTab(null)}
        />
      )}

      {user && subscriptionModal && (
        <SubscriptionModal
          user={user}
          plans={billingPlans}
          initialPlan={subscriptionModal.initialPlan}
          contextTitle={subscriptionModal.contextTitle}
          onSuccess={(updatedUser, payment) => {
            setUser(updatedUser);
            setSubscriptionModal(null);
            if (activeStory) {
              void refreshActiveStory(activeStory.id, activeChapterId).catch(() => null);
            }
            showToast(
              payment.amountCents === 0
                ? `Premium ${payment.plan} access activated with promo code.`
                : `Premium ${payment.plan} plan active (${payment.cardBrand} ···· ${payment.cardLast4}).`
            );
          }}
          onClose={() => setSubscriptionModal(null)}
        />
      )}

      {showReportModal && activeStory && (
        <ReportIssueModal
          storyId={activeStory.id}
          storyTitle={activeStory.title}
          chapterId={activeChapter?.id ?? null}
          chapterTitle={activeChapter?.title ?? null}
          onSubmitted={() => {
            setShowReportModal(false);
            showToast('Thanks — your report has been sent for moderation.');
          }}
          onClose={() => setShowReportModal(false)}
        />
      )}

      {storyModal && (storyModal === 'create' ? isStaff : canEditActiveStory) && (
        <StorySettingsModal
          mode={storyModal}
          initialStory={storyModal === 'edit' ? activeStory : null}
          saving={savingStory}
          isAdmin={isAdmin}
          defaultAuthorName={user?.role === 'writer' ? user.displayName || user.username || '' : ''}
          openRouterModels={openRouterCatalog.length > 0 ? openRouterCatalog : openRouterConfig.selectedModels}
          onSave={handleSaveStoryModal}
          onSetStoryStatus={
            storyModal === 'edit' && activeStory
              ? (nextStatus) => handleSetStoryStatus(activeStory.id, activeStory.title, nextStatus)
              : undefined
          }
          onClose={() => setStoryModal(null)}
        />
      )}

      {pendingPublishPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="publish-drafts-title"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-[#111820]">
            <h3
              id="publish-drafts-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              Publish draft chapters too?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {pendingPublishPrompt.draftChapterCount} chapter
              {pendingPublishPrompt.draftChapterCount === 1 ? ' with content is' : 's with content are'}{' '}
              still in Draft inside{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                “{pendingPublishPrompt.title}”
              </span>
              . Would you like to publish{' '}
              {pendingPublishPrompt.draftChapterCount === 1 ? 'it' : 'them'} together with the
              story so readers have content to read?
              {(pendingPublishPrompt.blankChapterCount ?? 0) > 0 && (
                <>
                  {' '}
                  <span className="text-amber-700 dark:text-amber-400">
                    ({pendingPublishPrompt.blankChapterCount} blank chapter
                    {pendingPublishPrompt.blankChapterCount === 1 ? '' : 's'} will stay in Draft.)
                  </span>
                </>
              )}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={publishingWithDrafts}
                onClick={() => setPendingPublishPrompt(null)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={publishingWithDrafts}
                onClick={() => void confirmPublishWithDraftChapters()}
                className="rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {publishingWithDrafts
                  ? 'Publishing…'
                  : `Publish ${
                      pendingPublishPrompt.draftChapterCount === 1 ? 'chapter' : 'chapters'
                    } & story`}
              </button>
            </div>
          </div>
        </div>
      )}

      {isAdmin && showOpenRouterModal && (
        <OpenRouterModal
          config={openRouterConfig}
          onConfigUpdated={handleOpenRouterConfigUpdated}
          onClose={() => setShowOpenRouterModal(false)}
        />
      )}

      {canEditActiveStory && mergeSourceChapter && activeStory && (
        <MergeChapterModal
          sourceChapter={mergeSourceChapter}
          chapters={activeStory.chapters}
          merging={merging}
          onConfirmMerge={(targetId, deleteSource) =>
            handleConfirmMerge(mergeSourceChapter.id, targetId, deleteSource)
          }
          onClose={() => setMergeSourceChapter(null)}
        />
      )}

      {canEditActiveStory && splitRequest && (
        <SplitChapterModal
          chapterTitle={splitRequest.chapter.title}
          startLineNumber={splitRequest.startLineNumber}
          selectedText={splitRequest.selectedText}
          splitting={splitting}
          onConfirmSplit={handleConfirmSplit}
          onClose={() => setSplitRequest(null)}
        />
      )}

      {canEditActiveStory && showOutline && activeStory && (
        <OutlineDrawer
          story={activeStory}
          language={language}
          aiModel={aiModel}
          promptText={promptText}
          onDraftCreated={handleOutlineDraftCreated}
          onStorySynced={handleStorySynced}
          onJumpToChapter={(chapterId) => {
            setActiveChapterId(chapterId);
            if (activeStory) {
              navigate({ view: 'reader', storyId: activeStory.id, chapterId });
            }
          }}
          onClose={() => setShowOutline(false)}
        />
      )}

      {canEditActiveStory &&
        showExport &&
        activeStory &&
        (activeStory.chapters.length > 0 &&
          activeStory.chapters.some((chapter) => chapter.content.trim().length > 0)) && (
        <ExportModal story={activeStory} onClose={() => setShowExport(false)} />
      )}

      {canEditActiveStory && showSvgModal && activeStory && activeChapter && (
        <SvgIllustrationModal
          story={activeStory}
          aiModel={aiModel}
          onInsertSvg={(svg) => void handleInsertSvgFromModal(svg)}
          onClose={() => setShowSvgModal(false)}
        />
      )}

      {pendingPathChoice && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">Use suggested path</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Append to the active chapter or create a new chapter for “{pendingPathChoice.title}”?
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setPendingPathChoice(null)} className="rounded-md border px-3 py-2 text-xs">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  const path = pendingPathChoice;
                  setPendingPathChoice(null);
                  void handleContinueStory(path.prompt, 'append');
                }}
                className="rounded-md border border-teal-700 px-3 py-2 text-xs font-medium text-teal-800 dark:text-teal-300"
              >
                Append to chapter
              </button>
              <button
                type="button"
                onClick={() => {
                  const path = pendingPathChoice;
                  setPendingPathChoice(null);
                  void handleContinueStory(path.prompt, 'new_chapter');
                }}
                className="rounded-md bg-teal-800 px-3 py-2 text-xs font-medium text-white"
              >
                Add new chapter
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingUnread && (
        <ConfirmDialog
          title={
            pendingUnread.kind === 'story' ? 'Mark story as unread?' : 'Mark chapter as unread?'
          }
          message={
            pendingUnread.kind === 'story'
              ? `Your reading status and progress for “${pendingUnread.title}” (including all read chapters and saved position) will be lost. This cannot be undone.`
              : `Your reading status for “${pendingUnread.title}” will be lost${
                  pendingUnread.wasStoryFullyRead
                    ? ', and this story will no longer be marked as fully read'
                    : ''
                }. This cannot be undone.`
          }
          confirmLabel="Mark as unread"
          cancelLabel="Keep reading status"
          destructive
          onConfirm={confirmPendingUnread}
          onCancel={() => setPendingUnread(null)}
        />
      )}

      {reorderConfirm && (
        <ConfirmDialog
          title="Rearrange chapters?"
          message="This changes chapter order and synchronizes the outline chapter order. Continue?"
          confirmLabel="Rearrange"
          cancelLabel="Cancel"
          destructive={false}
          onConfirm={() => void confirmMoveChapter()}
          onCancel={() => setReorderConfirm(null)}
        />
      )}

      {confirmState &&
        (confirmState.kind === 'story'
          ? stories.some((s) => s.id === confirmState.id && canManageStory(s))
          : canEditActiveStory) && (
        <ConfirmDialog
          title={
            confirmState.kind === 'chapter' && confirmState.unpublishStory
              ? 'Last published chapter'
              : 'Hey, are you sure?'
          }
          message={
            confirmState.kind === 'story'
              ? `This will permanently delete the story "${confirmState.title}" along with all of its chapters, revisions, and outline from SQLite.`
              : confirmState.warningMessage ??
                `This will permanently delete the chapter "${confirmState.title}" and its saved revisions from SQLite.`
          }
          confirmLabel={
            confirmState.kind === 'story'
              ? 'Delete Story'
              : confirmState.unpublishStory
              ? 'Delete & Move Story to Draft'
              : 'Delete Chapter'
          }
          busy={deleting}
          onConfirm={() => void executeConfirmedDelete()}
          onCancel={() => {
            if (!deleting) setConfirmState(null);
          }}
        />
      )}
    </div>
  );
}
