import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, Check, Crown, Flag, Lock } from 'lucide-react';
import { formatPrice } from '../types';
import type { AccessTier, BillingPlans, Chapter, ReactionType } from '../types';
import type { ReaderPreferences } from '../hooks/useReadAloud';
import { ReactionBar } from './ReactionBar';
import { RichTextView } from './RichTextView';

interface ReaderViewProps {
  chapter: Chapter;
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
  onReportIssue,
}: ReaderViewProps) {
  const scrollRef = useRef<HTMLElement | null>(null);
  const [rulerY, setRulerY] = useState<number | null>(null);
  const lastRestoredNonceRef = useRef<number | null>(null);
  const lastChapterIdRef = useRef<string | null>(null);
  const onScrollProgressChangeRef = useRef(onScrollProgressChange);
  const onRestoreAppliedRef = useRef(onRestoreApplied);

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
        className="studio-scroll min-h-0 flex-1 overflow-y-auto px-5 py-10 select-none sm:px-8 lg:px-12 lg:py-12"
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
              {chapter.title}
            </h1>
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
              content={chapter.content}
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
