import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Crown,
  GitMerge,
  Heart,
  Lock,
  Plus,
  Search,
  Star,
  Trash2,
  Unlock,
} from 'lucide-react';
import { AuthorTooltip } from './AuthorTooltip';
import { ReactionBar } from './ReactionBar';
import {
  getEffectiveFreeChapterIds,
  getFreemiumSequenceWarning,
  getMinFreeChapterCount,
} from '../types';
import type { Chapter, ReactionType, Story, StoryDetail, StoryStatus } from '../types';

interface ChapterSidebarProps {
  story: StoryDetail;
  stories: Story[];
  mode?: 'reader' | 'editor';
  isAdmin?: boolean;
  onSetStoryStatus?: (nextStatus: StoryStatus) => void;
  onToggleChapterFree?: (chapterId: string, nextIsFree: boolean) => void;
  togglingFreeChapterId?: string | null;
  activeChapterId: string | null;
  readChapterIds?: string[];
  isStoryManuallyRead?: boolean;
  showReadProgress?: boolean;
  onToggleChapterRead?: (chapterId: string, nextIsRead: boolean) => void;
  onSelectChapter: (chapterId: string) => void;
  onOpenStory: (storyId: string) => void;
  onReactToStory?: (reaction: ReactionType) => void;
  reactingStory?: boolean;
  onAddBlankChapter: () => void;
  onDeleteChapter: (chapterId: string, title: string) => void;
  onMoveChapter: (chapterId: string, direction: 'up' | 'down') => void;
  onOpenMergeDialog: (chapter: Chapter) => void;
  currentUserId?: string | null;
  enableFollows?: boolean;
  isAuthenticated?: boolean;
  onRequireSignIn?: (reason?: string) => void;
}

function kindLabel(kind: Chapter['kind']): string {
  if (kind === 'plot_twist') return 'Plot twist';
  if (kind === 'character_arc') return 'Character arc';
  return 'Chapter';
}

export function ChapterSidebar({
  story,
  stories,
  mode = 'editor',
  isAdmin = false,
  onSetStoryStatus,
  onToggleChapterFree,
  togglingFreeChapterId = null,
  activeChapterId,
  readChapterIds = [],
  isStoryManuallyRead = false,
  showReadProgress = true,
  onToggleChapterRead,
  onSelectChapter,
  onOpenStory,
  onReactToStory,
  reactingStory = false,
  onAddBlankChapter,
  onDeleteChapter,
  onMoveChapter,
  onOpenMergeDialog,
  currentUserId = null,
  enableFollows = false,
  isAuthenticated = false,
  onRequireSignIn,
}: ChapterSidebarProps) {
  const isReader = mode === 'reader';
  const estTotalMinutes = Math.max(1, Math.round(story.totalWords / 220));
  const [chapterQuery, setChapterQuery] = useState('');

  const readSet = useMemo(() => new Set(readChapterIds), [readChapterIds]);
  const readCount = useMemo(
    () =>
      isStoryManuallyRead
        ? story.chapters.length
        : story.chapters.filter((ch) => readSet.has(ch.id)).length,
    [story.chapters, readSet, isStoryManuallyRead]
  );
  const overallProgressPct =
    story.chapters.length > 0 ? Math.round((readCount / story.chapters.length) * 100) : 0;

  const visibleChapters = useMemo(() => {
    const q = chapterQuery.trim().toLowerCase();
    if (!q) return story.chapters;
    return story.chapters.filter(
      (ch) =>
        ch.title.toLowerCase().includes(q) ||
        String(ch.chapterOrder).includes(q) ||
        kindLabel(ch.kind).toLowerCase().includes(q)
    );
  }, [story.chapters, chapterQuery]);

  const showFreemiumControls =
    !isReader && story.accessTier === 'freemium' && story.chapters.length > 0;
  const publishedChapters = useMemo(
    () => story.chapters.filter((ch) => ch.isPublished !== false),
    [story.chapters]
  );
  const scopedFreemiumChapters =
    publishedChapters.length > 0 ? publishedChapters : story.chapters;
  const solePublishedChapterId =
    publishedChapters.length === 1
      ? publishedChapters[0].id
      : story.chapters.length === 1
      ? story.chapters[0].id
      : null;
  const effectiveFreeIds = useMemo(
    () => getEffectiveFreeChapterIds(story.chapters),
    [story.chapters]
  );
  const scopedFreeCount = scopedFreemiumChapters.filter((ch) =>
    effectiveFreeIds.has(ch.id)
  ).length;
  const minFreeCount = getMinFreeChapterCount(scopedFreemiumChapters.length);
  const freemiumSequenceWarning = showFreemiumControls
    ? getFreemiumSequenceWarning(scopedFreemiumChapters, effectiveFreeIds)
    : null;
  const freemiumControlsLocked = !isAdmin && story.status === 'inactive';

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:w-72 lg:border-b-0 lg:border-r dark:border-slate-800 dark:bg-[#0F141A]">
      {/* Story Summary Header */}
      <div className="border-b border-slate-200 p-4 dark:border-slate-800">
        <h2 className="font-display text-lg font-semibold leading-snug text-slate-900 dark:text-slate-100">
          {story.title}
        </h2>
        {story.authorName && (
          <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            by{' '}
            <AuthorTooltip
              authorName={story.authorName}
              authorBio={story.authorBio}
              authorId={story.ownerId}
              currentUserId={currentUserId}
              enableFollows={enableFollows}
              isAuthenticated={isAuthenticated}
              onRequireSignIn={onRequireSignIn}
              stories={stories}
              onOpenStory={onOpenStory}
            />
          </div>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
          {isReader ? (
            <>
              <span>~{estTotalMinutes} min read</span>
              <span aria-hidden="true">·</span>
              {story.accessTier === 'freemium' ? (
                          <Star
                            fill="#CCFAF0"
                            stroke="#297d78"
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        ) : story.accessTier === 'premium' ? (
                          <Crown
                            fill="#FFF2C7"
                            stroke="#996515"
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        ) : (
                          <Heart
                            fill="#FFB6C1"
                            stroke="#F400A1"
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        )}
              <span
                className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  story.accessTier === 'premium'
                    ? 'border-[#996515] bg-[#FFF2C7] text-[#996515] dark:border-[#B08D57] dark:bg-[#4A3820]/70 dark:text-[#F0D58A]'
                    : story.accessTier === 'freemium'
                      ? 'border-[#297d78] bg-[#CCFAF0] text-[#297d78] dark:border-[#53A69F] dark:bg-[#173F3C]/70 dark:text-[#A7E6DE]'
                      : 'border-[#F400A1] bg-[#FFB6C1]/70 text-[#B00068] dark:border-[#F400A1] dark:bg-[#542039]/70 dark:text-[#FF9BCB]'
                }`}
              >
                {story.accessTier}
              </span>
            </>
          ) : (
            <>
              {story.genre && (
                <>
                  <span>{story.genre}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{story.targetAudience}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  story.accessTier === 'premium'
                    ? 'border-[#996515] bg-[#FFF2C7] text-[#996515] dark:border-[#B08D57] dark:bg-[#4A3820]/70 dark:text-[#F0D58A]'
                    : story.accessTier === 'freemium'
                      ? 'border-[#297d78] bg-[#CCFAF0] text-[#297d78] dark:border-[#53A69F] dark:bg-[#173F3C]/70 dark:text-[#A7E6DE]'
                      : 'border-[#F400A1] bg-[#FFB6C1]/70 text-[#B00068] dark:border-[#F400A1] dark:bg-[#542039]/70 dark:text-[#FF9BCB]'
                }`}
              >
                {story.accessTier}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Words: {story.totalWords.toLocaleString()}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  story.status === 'published'
                    ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                    : story.status === 'inactive'
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {story.status}
              </span>
            </>
          )}
        </div>

        {!isReader && onSetStoryStatus && (story.status !== 'inactive' || isAdmin) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            {story.status === 'draft' && (
              <button
                type="button"
                onClick={() => onSetStoryStatus('published')}
                className="text-[11px] font-medium text-teal-800 hover:underline dark:text-teal-400"
              >
                Publish story
              </button>
            )}
            {story.status === 'published' && (
              <button
                type="button"
                onClick={() => onSetStoryStatus('draft')}
                className="text-[11px] font-medium text-amber-700 hover:underline dark:text-amber-400"
              >
                Unpublish (Draft)
              </button>
            )}
            {isAdmin && story.status === 'published' && (
              <button
                type="button"
                onClick={() => onSetStoryStatus('inactive')}
                className="text-[11px] font-medium text-rose-700 hover:underline dark:text-rose-400"
              >
                Make inactive
              </button>
            )}
            {isAdmin && story.status === 'inactive' && (
              <button
                type="button"
                onClick={() => onSetStoryStatus('published')}
                className="text-[11px] font-medium text-teal-800 hover:underline dark:text-teal-400"
              >
                Reactivate &amp; publish
              </button>
            )}
          </div>
        )}

        {isReader && onReactToStory && (
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
            <ReactionBar
              label="Story"
              views={story.viewCount ?? 0}
              likes={story.likeCount ?? 0}
              dislikes={story.dislikeCount ?? 0}
              userReaction={story.userReaction ?? null}
              onReact={onReactToStory}
              busy={reactingStory}
              compact
            />
          </div>
        )}

        {isReader && showReadProgress && story.chapters.length > 0 && (
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Reading progress</span>
              <span className="font-mono tabular-nums">
                {readCount}/{story.chapters.length} read · {overallProgressPct}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${
                  readCount === story.chapters.length && story.chapters.length > 0
                    ? 'bg-amber-400'
                    : 'bg-teal-700 dark:bg-teal-400'
                }`}
                style={{ width: `${overallProgressPct}%` }}
              />
            </div>
          </div>
        )}

      </div>

      {/* Chapter Navigation List */}
      <div className="flex items-center justify-between px-4 pt-3.5 pb-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {isReader ? 'Contents' : `Chapters (${story.chapters.length})`}
        </span>
        {!isReader && (
          <button
            type="button"
            onClick={onAddBlankChapter}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/50"
          >
            <Plus className="h-3.5 w-3.5" />
            Blank
          </button>
        )}
      </div>

      {showFreemiumControls && (
        <div className="mx-3 mb-2 space-y-1.5 rounded-md border border-teal-200/80 bg-teal-50/50 px-2.5 py-2 text-[11px] dark:border-teal-800/60 dark:bg-teal-950/25">
          <div className="flex items-center justify-between gap-2 text-teal-900 dark:text-teal-200">
            <span className="font-medium">
              {scopedFreeCount}/{scopedFreemiumChapters.length}{' '}
              {publishedChapters.length > 0 ? 'published ' : ''}free
            </span>
            <span className="font-mono text-[10px] tabular-nums text-teal-800/80 dark:text-teal-300/80">
              min {minFreeCount} (20%)
            </span>
          </div>
          {publishedChapters.length === 1 && (
            <p className="text-[10px] leading-snug text-teal-800/90 dark:text-teal-300/90">
              Single published chapter stays unlocked.
            </p>
          )}
          {freemiumSequenceWarning && (
            <p className="flex items-start gap-1.5 rounded bg-amber-50 px-2 py-1 text-[10px] leading-snug text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>Free chapters are not in sequence. You can still keep this selection.</span>
            </p>
          )}
        </div>
      )}

      {story.chapters.length >= 5 && (
        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={chapterQuery}
              onChange={(e) => setChapterQuery(e.target.value)}
              placeholder="Filter chapters…"
              aria-label="Filter chapters"
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-100"
            />
          </div>
        </div>
      )}

      <nav className="studio-scroll max-h-64 flex-1 space-y-1 overflow-y-auto px-2.5 pb-4 lg:max-h-none" aria-label="Story chapters">
        {story.chapters.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {isReader
              ? 'No chapters in this story yet.'
              : 'No chapters yet. Use the prompt panel above to generate your opening chapter.'}
          </p>
        ) : visibleChapters.length === 0 ? (
          <p className="px-2 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
            No chapters match “{chapterQuery.trim()}”.
          </p>
        ) : (
          visibleChapters.map((chapter) => {
            const index = story.chapters.findIndex((c) => c.id === chapter.id);
            const isActive = chapter.id === activeChapterId;
            const isChapterRead = isStoryManuallyRead || readSet.has(chapter.id);
            return (
              <div
                key={chapter.id}
                className={`group rounded-lg transition-colors ${
                  isActive
                    ? 'bg-teal-50/90 text-teal-950 dark:bg-teal-950/50 dark:text-teal-100'
                    : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-start">
                  <button
                    type="button"
                    onClick={() => onSelectChapter(chapter.id)}
                    className="flex min-w-0 flex-1 items-start gap-2.5 px-3 py-2.5 text-left"
                  >
                    <div className="flex w-5 shrink-0 flex-col items-center">
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          isActive ? 'text-teal-800 dark:text-teal-400' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {String(chapter.chapterOrder).padStart(2, '0')}
                      </span>
                      {chapter.isLocked && (
                        <Lock
                          className="mt-1 h-3 w-3 text-slate-400 dark:text-slate-500"
                          aria-label={chapter.lockReason === 'subscription' ? 'Premium subscription required' : 'Sign in required'}
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium leading-snug">{chapter.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {chapter.isPublished === false ? (
                          <>
                            <span className="font-medium text-amber-700 dark:text-amber-400">Draft</span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                          </>
                        ) : chapter.hasUnpublishedDraft ? (
                          <>
                            <span className="font-medium text-amber-700 dark:text-amber-400">Draft edits</span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                          </>
                        ) : null}
                        {chapter.isLocked ? (
                          <>
                            {chapter.lockReason === 'subscription' ? 'Premium' : 'Sign in to read'} · Words: {chapter.wordCount.toLocaleString()}
                          </>
                        ) : (
                          <>Words: {chapter.wordCount.toLocaleString()}</>
                        )}
                      </p>
                    </div>
                  </button>

                  {showFreemiumControls && onToggleChapterFree && (() => {
                    const isFree = effectiveFreeIds.has(chapter.id);
                    const isSole = chapter.id === solePublishedChapterId;
                    const busy = togglingFreeChapterId === chapter.id;
                    return (
                      <button
                        type="button"
                        disabled={isSole || busy || freemiumControlsLocked}
                        onClick={() => onToggleChapterFree(chapter.id, !isFree)}
                        title={
                          isSole
                            ? 'Only 1 published chapter — cannot be locked'
                            : isFree
                            ? 'Free chapter — click to require sign-in'
                            : 'Sign-in required — click to make free'
                        }
                        aria-label={
                          isFree
                            ? `Require sign-in for ${chapter.title}`
                            : `Make ${chapter.title} free`
                        }
                        className={`mt-2 mr-2 inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-65 ${
                          isFree
                            ? 'bg-teal-100/80 text-teal-800 hover:bg-teal-200/70 dark:bg-teal-950/60 dark:text-teal-300 dark:hover:bg-teal-900/60'
                            : 'bg-slate-100 text-slate-500 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'
                        }`}
                      >
                        {isFree ? (
                          <Unlock className="h-2.5 w-2.5" />
                        ) : (
                          <Lock className="h-2.5 w-2.5" />
                        )}
                        {isSole ? 'Free' : isFree ? 'Free' : 'Lock'}
                      </button>
                    );
                  })()}

                  {isReader && !chapter.isLocked && onToggleChapterRead && (
                    <button
                      type="button"
                      onClick={() => onToggleChapterRead(chapter.id, !isChapterRead)}
                      aria-label={
                        isChapterRead
                          ? `Mark ${chapter.title} as unread`
                          : `Mark ${chapter.title} as read`
                      }
                      title={isChapterRead ? 'Read — click to mark unread' : 'Mark chapter as read'}
                      className={`mt-2.5 mr-2.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-all focus-visible:opacity-100 ${
                        isChapterRead
                          ? 'bg-amber-400 text-slate-950 shadow-xs hover:bg-amber-300'
                          : 'border border-slate-300/90 text-transparent opacity-0 group-hover:opacity-100 hover:border-amber-400 hover:text-amber-500 dark:border-slate-600'
                      }`}
                    >
                      <Check className={`h-3 w-3 ${isChapterRead ? 'stroke-[3]' : 'stroke-[2.5]'}`} />
                    </button>
                  )}
                </div>

                {!isReader && (
                  <div
                    className={`flex items-center justify-end gap-0.5 px-2 pb-1.5 ${
                      isActive ? 'opacity-100' : 'opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => onMoveChapter(chapter.id, 'up')}
                      aria-label="Move chapter up"
                      title="Move up"
                      className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={index === story.chapters.length - 1}
                      onClick={() => onMoveChapter(chapter.id, 'down')}
                      aria-label="Move chapter down"
                      title="Move down"
                      className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    {story.chapters.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onOpenMergeDialog(chapter)}
                        aria-label={`Merge ${chapter.title} into another chapter`}
                        title="Merge into another chapter"
                        className="rounded p-1 text-slate-400 hover:bg-white hover:text-teal-700 dark:hover:bg-slate-800 dark:hover:text-teal-400"
                      >
                        <GitMerge className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteChapter(chapter.id, chapter.title)}
                      aria-label={`Delete ${chapter.title}`}
                      title="Delete chapter"
                      className="rounded p-1 text-slate-400 hover:bg-white hover:text-red-700 dark:hover:bg-slate-800 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>
    </aside>
  );
}
