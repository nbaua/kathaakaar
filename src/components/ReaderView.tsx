import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  BookmarkCheck,
  Check,
  Crown,
  Flag,
  Highlighter,
  Languages,
  Loader2,
  Lock,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { formatPrice } from '../types';
import type {
  AccessTier,
  AuthUser,
  BillingPlans,
  BookshelfType,
  Chapter,
  HighlightColor,
  ReactionType,
  UserBookmark,
  UserHighlight,
} from '../types';
import type { ReaderPreferences } from '../hooks/useReadAloud';
import { TRANSLATION_LANGUAGES, translateWithBrowser } from '../utils/translator';
import { ReactionBar } from './ReactionBar';
import { RichTextView } from './RichTextView';
import { ChapterCommentsPanel } from './ChapterCommentsPanel';

interface ReaderViewProps {
  chapter: Chapter;
  storyId?: string;
  storyLanguage?: string;
  storyOwnerId?: string | null;
  currentUser?: AuthUser | null;
  currentShelf?: BookshelfType | null;
  onSetShelf?: (shelf: BookshelfType | null) => void;
  accessTier: AccessTier;
  freeChapterCount: number;
  hasCustomFreeSelection?: boolean;
  isAuthenticated?: boolean;
  billingPlans?: BillingPlans | null;
  prevChapter: Chapter | null;
  nextChapter: Chapter | null;
  onSelectChapter: (chapterId: string) => void;
  isChapterRead?: boolean;
  onToggleChapterRead?: (nextIsRead: boolean) => void;
  onReactToChapter: (reaction: ReactionType) => void;
  reactingChapter?: boolean;
  prefs: ReaderPreferences;
  onScrollProgressChange: (progress: number) => void;
  restoreRequest: { chapterId: string; scrollPct: number; nonce: number } | null;
  onRestoreApplied: () => void;
  onRequestSignIn: (reason?: string) => void;
  onRequestSubscribe?: (initialPlan?: 'monthly' | 'yearly') => void;
  enableReports?: boolean;
  enableTranslation?: boolean;
  enableComments?: boolean;
  onReportIssue?: () => void;
}

const MEASURE_CLASSES: Record<ReaderPreferences['measure'], string> = {
  narrow: 'max-w-[58ch]',
  standard: 'max-w-[68ch]',
  wide: 'max-w-[82ch]',
};

const FONT_SIZE_CLASSES: Record<number, string> = {
  90: 'text-[0.95rem]',
  100: 'text-[1.0625rem]',
  115: 'text-[1.2rem]',
  130: 'text-[1.375rem]',
  150: 'text-[1.5625rem]',
  175: 'text-[1.8125rem]',
};

const LINE_SPACING_CLASSES: Record<ReaderPreferences['lineSpacing'], string> = {
  normal: 'leading-[1.6]',
  relaxed: 'leading-[1.85]',
  airy: 'leading-[2.15]',
};

export function ReaderView({
  chapter,
  storyId,
  storyLanguage = 'English',
  storyOwnerId = null,
  currentUser = null,
  currentShelf = null,
  onSetShelf,
  accessTier,
  freeChapterCount,
  hasCustomFreeSelection = false,
  isAuthenticated = false,
  billingPlans,
  prevChapter,
  nextChapter,
  onSelectChapter,
  isChapterRead = false,
  onToggleChapterRead,
  onReactToChapter,
  reactingChapter = false,
  prefs,
  onScrollProgressChange,
  restoreRequest,
  onRestoreApplied,
  onRequestSignIn,
  onRequestSubscribe,
  enableReports = true,
  enableTranslation = true,
  enableComments = true,
  onReportIssue,
}: ReaderViewProps) {
  const scrollRef = useRef<HTMLElement | null>(null);
  const [rulerY, setRulerY] = useState<number | null>(null);
  const lastRestoredNonceRef = useRef<number | null>(null);
  const lastChapterIdRef = useRef<string | null>(null);
  const onScrollProgressChangeRef = useRef(onScrollProgressChange);
  const onRestoreAppliedRef = useRef(onRestoreApplied);

  // Translation state
  const [translateTarget, setTranslateTarget] = useState('es');
  const [translating, setTranslating] = useState(false);
  const [translateProgress, setTranslateProgress] = useState(0);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [translatedChapter, setTranslatedChapter] = useState<{
    chapterId: string;
    targetLang: string;
    title: string;
    content: string;
    provider: string;
  } | null>(null);

  // Bookmarks & highlights state
  const [bookmarks, setBookmarks] = useState<UserBookmark[]>([]);
  const [highlights, setHighlights] = useState<UserHighlight[]>([]);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [showHighlightForm, setShowHighlightForm] = useState(false);
  const [highlightText, setHighlightText] = useState('');
  const [highlightColor, setHighlightColor] = useState<HighlightColor>('amber');
  const [highlightNote, setHighlightNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [toolNotice, setToolNotice] = useState<string | null>(null);

  // Reset translation & load bookmarks/highlights when chapter changes
  useEffect(() => {
    setTranslatedChapter(null);
    setTranslateError(null);
    setTranslateProgress(0);
    setShowHighlightForm(false);
    setHighlightText('');
    setHighlightNote('');
    setToolNotice(null);

    if (!isAuthenticated || chapter.isLocked) {
      setBookmarks([]);
      setHighlights([]);
      return;
    }
    let cancelled = false;
    Promise.all([
      api.getBookmarks(chapter.id).catch(() => ({ bookmarks: [] })),
      api.getHighlights(chapter.id).catch(() => ({ highlights: [] })),
    ]).then(([bm, hl]) => {
      if (cancelled) return;
      setBookmarks(bm.bookmarks);
      setHighlights(hl.highlights);
    });
    return () => {
      cancelled = true;
    };
  }, [chapter.id, chapter.isLocked, isAuthenticated]);

  const showTempNotice = (msg: string) => {
    setToolNotice(msg);
    window.setTimeout(() => setToolNotice((prev) => (prev === msg ? null : prev)), 3000);
  };

  const handleTranslate = async () => {
    const langOption =
      TRANSLATION_LANGUAGES.find((l) => l.code === translateTarget) ?? TRANSLATION_LANGUAGES[0];
    setTranslating(true);
    setTranslateError(null);
    setTranslateProgress(10);
    try {
      const browserResult = await translateWithBrowser({
        title: chapter.title,
        content: chapter.content,
        sourceLanguage: storyLanguage,
        targetCode: langOption.code,
        onProgress: (pct) => setTranslateProgress(Math.max(10, pct)),
      });
      if (browserResult) {
        setTranslatedChapter({
          chapterId: chapter.id,
          targetLang: langOption.label,
          title: browserResult.title,
          content: browserResult.content,
          provider: 'On-device',
        });
        setTranslateProgress(100);
        return;
      }

      const { translation } = await api.translateChapter(chapter.id, langOption.label);
      setTranslatedChapter({
        chapterId: chapter.id,
        targetLang: translation.targetLang,
        title: translation.title,
        content: translation.content,
        provider: translation.cached ? 'Cached' : 'AI Translation',
      });
      setTranslateProgress(100);
    } catch (err) {
      setTranslateError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setTranslating(false);
    }
  };

  const handleToggleBookmark = async () => {
    if (!isAuthenticated || !storyId) {
      onRequestSignIn('Sign in to bookmark chapters.');
      return;
    }
    setSavingNote(true);
    try {
      if (bookmarks.length > 0) {
        await api.deleteBookmark(bookmarks[0].id);
        setBookmarks((prev) => prev.slice(1));
        showTempNotice('Bookmark removed.');
      } else {
        const snippet = chapter.content.replace(/[#*_`>~]/g, '').trim().slice(0, 140);
        const { bookmark } = await api.createBookmark({
          storyId,
          chapterId: chapter.id,
          paragraphIndex: 0,
          snippet,
          note: '',
        });
        setBookmarks((prev) => [bookmark, ...prev]);
        showTempNotice('Chapter bookmarked.');
      }
    } catch (err) {
      setTranslateError(err instanceof Error ? err.message : 'Could not update bookmark.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleOpenHighlightForm = () => {
    if (!isAuthenticated || !storyId) {
      onRequestSignIn('Sign in to save highlights.');
      return;
    }
    const sel = typeof window !== 'undefined' ? window.getSelection()?.toString().trim() ?? '' : '';
    if (sel) {
      setHighlightText(sel.slice(0, 1000));
    }
    setShowHighlightForm((prev) => !prev);
  };

  const handleSaveHighlight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated || !storyId) {
      onRequestSignIn('Sign in to save highlights.');
      return;
    }
    const trimmed = highlightText.trim();
    if (!trimmed) return;
    setSavingNote(true);
    try {
      const { highlight } = await api.createHighlight({
        storyId,
        chapterId: chapter.id,
        text: trimmed,
        color: highlightColor,
        note: highlightNote.trim(),
      });
      setHighlights((prev) => [highlight, ...prev]);
      setHighlightText('');
      setHighlightNote('');
      setShowHighlightForm(false);
      setShowSavedDrawer(true);
      showTempNotice('Highlight saved.');
    } catch (err) {
      setTranslateError(err instanceof Error ? err.message : 'Could not save highlight.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteHighlight = async (id: string) => {
    try {
      await api.deleteHighlight(id);
      setHighlights((prev) => prev.filter((h) => h.id !== id));
    } catch {
      // ignore
    }
  };

  const handleDeleteBookmark = async (id: string) => {
    try {
      await api.deleteBookmark(id);
      setBookmarks((prev) => prev.filter((b) => b.id !== id));
    } catch {
      // ignore
    }
  };

  const activeTranslation =
    translatedChapter && translatedChapter.chapterId === chapter.id ? translatedChapter : null;

  useEffect(() => {
    onScrollProgressChangeRef.current = onScrollProgressChange;
    onRestoreAppliedRef.current = onRestoreApplied;
  });

  // Restore saved SQLite scroll position only for a new restoreRequest nonce,
  // and scroll to top ONLY when switching to a different chapter.id — never when
  // parent callbacks change identity after saving reading progress or reactions.
  useEffect(() => {
    const el = scrollRef.current;
    if (
      restoreRequest &&
      restoreRequest.chapterId === chapter.id &&
      restoreRequest.nonce !== lastRestoredNonceRef.current
    ) {
      lastRestoredNonceRef.current = restoreRequest.nonce;
      lastChapterIdRef.current = chapter.id;
      const pct = Math.max(0, Math.min(100, restoreRequest.scrollPct));
      let innerRaf: number | null = null;
      const raf = window.requestAnimationFrame(() => {
        const node = scrollRef.current;
        if (!node) {
          onRestoreAppliedRef.current();
          return;
        }
        const maxScroll = Math.max(0, node.scrollHeight - node.clientHeight);
        if (maxScroll > 0 && pct > 0) {
          node.scrollTo({ top: (pct / 100) * maxScroll, behavior: 'auto' });
          onScrollProgressChangeRef.current(pct);
        } else {
          node.scrollTo({ top: 0, behavior: 'auto' });
          onScrollProgressChangeRef.current(0);
        }
        // Wait one more frame so the async scroll event queued by scrollTo runs
        // while restore suppression is still active.
        innerRaf = window.requestAnimationFrame(() => {
          onRestoreAppliedRef.current();
        });
      });
      return () => {
        window.cancelAnimationFrame(raf);
        if (innerRaf !== null) window.cancelAnimationFrame(innerRaf);
      };
    }

    if (lastChapterIdRef.current === chapter.id) {
      return;
    }

    lastChapterIdRef.current = chapter.id;
    if (el) {
      el.scrollTo({ top: 0, behavior: 'auto' });
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
    onScrollProgressChangeRef.current(0);
  }, [chapter.id, restoreRequest]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 0) {
      onScrollProgressChangeRef.current(100);
      return;
    }
    onScrollProgressChangeRef.current((el.scrollTop / maxScroll) * 100);
  };

  const scrollToTop = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const preventReaderClipboardShortcuts = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (
        event.key === 'PrintScreen' ||
        ((event.ctrlKey || event.metaKey) && ['a', 'c', 'p', 's', 'u'].includes(key))
      ) {
        event.preventDefault();
      }
    };

    document.addEventListener('keydown', preventReaderClipboardShortcuts, true);
    return () => document.removeEventListener('keydown', preventReaderClipboardShortcuts, true);
  }, []);

  const readingMinutes = Math.max(1, Math.round(chapter.wordCount / 220));
  const proseClasses = [
    FONT_SIZE_CLASSES[prefs.fontScale] ?? FONT_SIZE_CLASSES[100],
    LINE_SPACING_CLASSES[prefs.lineSpacing],
    prefs.fontFamily === 'sans'
      ? 'font-sans'
      : prefs.fontFamily === 'spaced'
      ? 'font-sans tracking-[0.04em] [word-spacing:0.18em]'
      : 'font-prose',
    prefs.paperTone === 'sepia'
      ? 'text-[#2D2418] dark:text-[#EAE0D0]'
      : prefs.paperTone === 'ink'
      ? 'text-[#E5E0D5]'
      : 'text-slate-800 dark:text-slate-200',
  ]
    .filter(Boolean)
    .join(' ');

  const outerBg =
    prefs.paperTone === 'sepia'
      ? 'bg-[#EFE7D6] dark:bg-[#14110E]'
      : prefs.paperTone === 'ink'
      ? 'bg-[#121210]'
      : 'bg-white dark:bg-[#001E2B]';

  const sheetBg =
    prefs.paperTone === 'sepia'
      ? 'border-[#DFD2BA] bg-[#F8F2E4] dark:border-[#322920] dark:bg-[#1C1814]'
      : prefs.paperTone === 'ink'
      ? 'border-[#2E2D28] bg-[#191916] text-[#E5E0D5]'
      : 'border-slate-200/80 bg-white dark:border-[#3D4F58] dark:bg-[#112733]';

  const isInk = prefs.paperTone === 'ink';

  const isSubscriptionLock =
    chapter.lockReason === 'subscription' || accessTier === 'premium';
  const monthlyPrice = billingPlans
    ? formatPrice(billingPlans.monthlyPriceCents, billingPlans.currency)
    : '$19.99';
  const yearlyPrice = billingPlans
    ? formatPrice(billingPlans.yearlyPriceCents, billingPlans.currency)
    : '$199.99';

  const lockReason = isSubscriptionLock
    ? isAuthenticated
      ? `This is a Premium story. Subscribe for ${monthlyPrice}/month or ${yearlyPrice}/year to unlock all premium stories.`
      : `This is a Premium story. Sign in and subscribe (${monthlyPrice}/month or ${yearlyPrice}/year) to unlock all chapters.`
    : hasCustomFreeSelection
    ? `${freeChapterCount} selected ${freeChapterCount === 1 ? 'chapter is' : 'chapters are'} free to preview. Sign in with your email to unlock the rest of this Freemium story.`
    : `The first ${freeChapterCount} ${freeChapterCount === 1 ? 'chapter is' : 'chapters are'} free. Sign in with your email to unlock the rest of this Freemium story.`;

  return (
    <div className={`relative flex min-h-0 flex-1 flex-col ${outerBg}`}>
      {/* Distraction-free scrollable reading surface */}
      <article
        ref={scrollRef}
        onScroll={handleScroll}
        onContextMenu={(event) => event.preventDefault()}
        onCopy={(event) => event.preventDefault()}
        onCut={(event) => event.preventDefault()}
        onDragStart={(event) => event.preventDefault()}
        onMouseMove={(e) => {
          if (!prefs.focusRuler) return;
          setRulerY(e.clientY);
        }}
        onMouseLeave={() => setRulerY(null)}
        className="studio-scroll min-h-0 flex-1 overflow-y-auto px-5 py-10 sm:px-8 lg:px-12 lg:py-12"
      >
        <div
          className={`mx-auto ${MEASURE_CLASSES[prefs.measure]} rounded-xl border px-7 py-10 transition-colors sm:px-12 sm:py-14 ${sheetBg}`}
        >
          <header className={`mb-9 border-b pb-6 ${isInk ? 'border-[#2E2D28]' : 'border-slate-200/70 dark:border-slate-800/80'}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className={`text-xs font-medium tracking-wide ${isInk ? 'text-[#A8A295]' : 'text-slate-500 dark:text-slate-400'}`}>
                Chapter {chapter.chapterOrder}
                {chapter.kind === 'plot_twist' ? ' · Plot twist' : ''}
                {chapter.kind === 'character_arc' ? ' · Character arc' : ''}
                {!chapter.isLocked && (
                  <>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {chapter.wordCount.toLocaleString()} words
                    </span>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span>{readingMinutes} min read</span>
                  </>
                )}
              </p>

              {!chapter.isLocked && (
                <ReactionBar
                  label="Liked chapter?"
                  views={chapter.viewCount ?? 0}
                  likes={chapter.likeCount ?? 0}
                  dislikes={chapter.dislikeCount ?? 0}
                  userReaction={chapter.userReaction ?? null}
                  onReact={onReactToChapter}
                  busy={reactingChapter}
                  compact
                />
              )}
            </div>
            <h1 className={`mt-2.5 font-display text-3xl font-semibold leading-tight tracking-tight text-balance sm:text-4xl ${isInk ? 'text-[#F4EFE6]' : 'text-slate-900 dark:text-slate-50'}`}>
              {activeTranslation ? activeTranslation.title : chapter.title}
            </h1>

            {/* Compact Reader Toolbar: Translation, Shelf, Bookmark, Highlight */}
            {!chapter.isLocked && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {onSetShelf && (
                  <select
                    aria-label="Save story to bookshelf"
                    data-testid="reader-shelf-select"
                    value={currentShelf ?? ''}
                    onChange={(e) => {
                      if (!isAuthenticated) {
                        onRequestSignIn('Sign in to save stories to your bookshelves.');
                        return;
                      }
                      const val = e.target.value as BookshelfType | '';
                      onSetShelf(val === '' ? null : val);
                    }}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      isInk
                        ? 'border-[#33322C] bg-[#22221E] text-[#E5E0D5]'
                        : 'border-slate-300/80 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    <option value="">+ Save to shelf</option>
                    <option value="want_to_read">Want to Read</option>
                    <option value="reading">Reading</option>
                    <option value="favorites">Favorites</option>
                  </select>
                )}

                <button
                  type="button"
                  disabled={savingNote}
                  onClick={handleToggleBookmark}
                  data-testid="reader-bookmark-btn"
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    bookmarks.length > 0
                      ? 'border-teal-600/50 bg-teal-50 text-teal-800 dark:border-teal-400/50 dark:bg-teal-950/40 dark:text-teal-200'
                      : isInk
                      ? 'border-[#33322C] bg-[#22221E] text-[#E5E0D5] hover:bg-[#2A2A24]'
                      : 'border-slate-300/80 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {bookmarks.length > 0 ? (
                    <BookmarkCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )}
                  {bookmarks.length > 0 ? 'Bookmarked' : 'Bookmark'}
                </button>

                <button
                  type="button"
                  onClick={handleOpenHighlightForm}
                  data-testid="reader-highlight-btn"
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    isInk
                      ? 'border-[#33322C] bg-[#22221E] text-[#E5E0D5] hover:bg-[#2A2A24]'
                      : 'border-slate-300/80 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Highlighter className="h-3.5 w-3.5" />
                  Highlight
                </button>

                {(bookmarks.length > 0 || highlights.length > 0) && (
                  <button
                    type="button"
                    onClick={() => setShowSavedDrawer((prev) => !prev)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      isInk
                        ? 'border-[#33322C] bg-[#22221E] text-[#E5E0D5]'
                        : 'border-slate-300/80 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Saved ({bookmarks.length + highlights.length})
                  </button>
                )}

                {enableTranslation && (
                  <div className="ml-auto flex flex-wrap items-center gap-1.5" data-testid="reader-translation-controls">
                    <select
                      aria-label="Translation target language"
                      value={translateTarget}
                      onChange={(e) => setTranslateTarget(e.target.value)}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                        isInk
                          ? 'border-[#33322C] bg-[#22221E] text-[#E5E0D5]'
                          : 'border-slate-300/80 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {TRANSLATION_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                    {activeTranslation ? (
                      <button
                        type="button"
                        onClick={() => setTranslatedChapter(null)}
                        className="inline-flex items-center gap-1 rounded-md border border-teal-600/40 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer dark:border-teal-400/40 dark:bg-teal-950/40 dark:text-teal-200"
                      >
                        <Languages className="h-3.5 w-3.5" />
                        Show original
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={translating}
                        onClick={handleTranslate}
                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                          isInk
                            ? 'border-[#33322C] bg-[#22221E] text-[#E5E0D5] hover:bg-[#2A2A24]'
                            : 'border-slate-300/80 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        {translating ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Languages className="h-3.5 w-3.5" />
                        )}
                        {translating ? `Translating ${translateProgress}%` : 'Translate'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTranslation && (
              <p className="mt-2 text-[11px] text-teal-700 dark:text-teal-300">
                Showing translation in {activeTranslation.targetLang} ({activeTranslation.provider}).
              </p>
            )}

            {toolNotice && (
              <p className="mt-2 text-[11px] font-medium text-teal-700 dark:text-teal-300">
                {toolNotice}
              </p>
            )}

            {translateError && (
              <p className="mt-2 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                {translateError}
              </p>
            )}

            {showHighlightForm && (
              <form
                onSubmit={handleSaveHighlight}
                className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 dark:border-slate-700 dark:bg-slate-900/70"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Save Highlight
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHighlightForm(false)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  value={highlightText}
                  onChange={(e) => setHighlightText(e.target.value)}
                  rows={2}
                  required
                  placeholder="Select text in the chapter or paste a quote here..."
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    {(['amber', 'teal', 'rose', 'sky'] as HighlightColor[]).map((c) => {
                      const dot =
                        c === 'amber'
                          ? 'bg-amber-400'
                          : c === 'teal'
                          ? 'bg-teal-400'
                          : c === 'rose'
                          ? 'bg-rose-400'
                          : 'bg-sky-400';
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setHighlightColor(c)}
                          aria-label={`Highlight color ${c}`}
                          className={`h-5 w-5 rounded-full ${dot} cursor-pointer ${
                            highlightColor === c ? 'ring-2 ring-slate-900 ring-offset-1 dark:ring-white' : ''
                          }`}
                        />
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={highlightNote}
                    onChange={(e) => setHighlightNote(e.target.value)}
                    placeholder="Optional note"
                    className="min-w-[140px] flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={savingNote || !highlightText.trim()}
                    className="rounded bg-teal-800 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-900 disabled:opacity-50 cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            {showSavedDrawer && (bookmarks.length > 0 || highlights.length > 0) && (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-2.5 dark:border-slate-700 dark:bg-slate-900/50">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Saved in this chapter
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSavedDrawer(false)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {bookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="flex items-start justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-teal-800 dark:text-teal-300">Bookmark</p>
                      {bm.snippet && <p className="mt-0.5 truncate text-slate-600 dark:text-slate-400">{bm.snippet}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteBookmark(bm.id)}
                      aria-label="Remove bookmark"
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {highlights.map((hl) => {
                  const tint =
                    hl.color === 'amber'
                      ? 'border-l-amber-400'
                      : hl.color === 'teal'
                      ? 'border-l-teal-400'
                      : hl.color === 'rose'
                      ? 'border-l-rose-400'
                      : 'border-l-sky-400';
                  return (
                    <div
                      key={hl.id}
                      className={`flex items-start justify-between gap-2 rounded border border-slate-200 border-l-4 ${tint} bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950`}
                    >
                      <div className="min-w-0">
                        <p className="text-slate-800 dark:text-slate-200">“{hl.text}”</p>
                        {hl.note && <p className="mt-0.5 text-[11px] text-slate-500">{hl.note}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteHighlight(hl.id)}
                        aria-label="Remove highlight"
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </header>

          {chapter.isLocked ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300/90 bg-slate-50/70 px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900/40">
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                {isSubscriptionLock ? <Crown className="h-5 w-5 text-amber-600 dark:text-amber-400" /> : <Lock className="h-5 w-5" />}
              </div>
              <h2 className="mt-4 font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                {isSubscriptionLock
                  ? isAuthenticated
                    ? 'Upgrade to unlock this chapter'
                    : 'Premium story'
                  : 'Sign in to continue reading'}
              </h2>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {lockReason}
              </p>

              {isSubscriptionLock && isAuthenticated && onRequestSubscribe ? (
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => onRequestSubscribe('monthly')}
                    className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    Monthly · {monthlyPrice}/mo
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestSubscribe('yearly')}
                    className="rounded-md bg-teal-800 px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-teal-900 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    Yearly · {yearlyPrice}/yr
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onRequestSignIn(lockReason)}
                  className="mt-6 rounded-md bg-teal-800 px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  {isSubscriptionLock ? 'Sign in to subscribe' : 'Sign in with Email'}
                </button>
              )}
            </div>
          ) : (
            <RichTextView
              content={activeTranslation ? activeTranslation.content : chapter.content}
              className={proseClasses}
              bareTypography
              dropCaps={prefs.dropCaps}
            />
          )}

          {/* Clean Read Toggle above navigation footer */}
          {!chapter.isLocked && onToggleChapterRead && (
            <div className="mt-10 flex items-center justify-end border-t border-slate-200/70 pt-5 dark:border-slate-800/80">
              <button
                type="button"
                onClick={() => onToggleChapterRead(!isChapterRead)}
                aria-label={isChapterRead ? 'Marked read — click to mark as unread' : 'Mark chapter as read'}
                title={isChapterRead ? 'Read — click to mark unread' : 'Mark chapter as read'}
                className={`group inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  isChapterRead
                    ? 'border-amber-400/80 bg-amber-400/20 text-amber-900 hover:border-amber-500 hover:bg-amber-400/35 dark:border-amber-400/60 dark:bg-amber-400/15 dark:text-amber-200 dark:hover:bg-amber-400/25'
                    : 'border-slate-300 bg-white text-slate-600 hover:border-amber-400 hover:text-amber-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-amber-400/60 dark:hover:text-amber-300'
                }`}
              >
                <Check className={`h-3.5 w-3.5 ${isChapterRead ? 'stroke-[3]' : ''}`} />
                {isChapterRead ? (
                  <>
                    <span className="group-hover:hidden">Marked read</span>
                    <span className="hidden group-hover:inline">Mark as unread</span>
                  </>
                ) : (
                  'Mark as read'
                )}
              </button>
            </div>
          )}

          {/* Sleek Chapter Navigation Footer with Title Previews */}
          <footer className={`${chapter.isLocked || !onToggleChapterRead ? 'mt-12 border-t border-slate-200/70 pt-6 dark:border-slate-800/80' : 'mt-6 pt-4'} flex items-center justify-between gap-3 text-xs`}>
            {prevChapter ? (
              <button
                type="button"
                onClick={() => onSelectChapter(prevChapter.id)}
                title={`Previous: ${prevChapter.title}`}
                className={`inline-flex max-w-[42%] items-center gap-1.5 rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors ${
                  isInk
                    ? 'border-[#33322C] bg-[#22221E] text-[#E5E0D5] hover:bg-[#2A2A24]'
                    : 'border-slate-300/80 bg-white/80 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  <span className="font-mono tabular-nums opacity-70">Ch {prevChapter.chapterOrder}</span>
                  <span className="hidden sm:inline"> · {prevChapter.title}</span>
                </span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={scrollToTop}
                aria-label="Scroll to top of chapter"
                className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                  isInk
                    ? 'text-[#A8A295] hover:bg-[#2A2A24] hover:text-[#F4EFE6]'
                    : 'text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <ArrowUp className="h-3.5 w-3.5" />
                Top
              </button>
              {!chapter.isLocked && enableReports && onReportIssue && (
                <button
                  type="button"
                  onClick={onReportIssue}
                  aria-label="Report an issue with this chapter"
                  className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                    isInk
                      ? 'text-[#A8A295] hover:bg-[#2A2A24] hover:text-[#F4EFE6]'
                      : 'text-slate-500 hover:bg-rose-50 hover:text-rose-700 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-300'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Report</span>
                </button>
              )}
            </div>

            {nextChapter ? (
              <button
                type="button"
                onClick={() => onSelectChapter(nextChapter.id)}
                title={`Next: ${nextChapter.title}`}
                className="inline-flex max-w-[42%] items-center gap-1.5 rounded-md bg-teal-800 px-3 py-2 text-right text-xs font-medium text-white transition-colors hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <span className="truncate">
                  <span className="font-mono tabular-nums opacity-85">Ch {nextChapter.chapterOrder}</span>
                  <span className="hidden sm:inline"> · {nextChapter.title}</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            ) : (
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                End of story
              </span>
            )}
          </footer>

          {!chapter.isLocked && enableComments && (
            <ChapterCommentsPanel
              chapterId={chapter.id}
              storyOwnerId={storyOwnerId}
              currentUser={currentUser}
              enableReports={enableReports}
              onRequireSignIn={() => onRequestSignIn('Sign in to comment on chapters.')}
            />
          )}
        </div>
      </article>

      {/* Optional Reading Ruler focus band */}
      {prefs.focusRuler && rulerY !== null && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 z-20 h-14 -translate-y-1/2 border-y border-teal-700/20 bg-teal-500/[0.06] dark:border-teal-400/20 dark:bg-teal-400/[0.06]"
          style={{ top: `${rulerY}px` }}
        />
      )}
    </div>
  );
}
