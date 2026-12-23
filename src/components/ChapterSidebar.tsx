import { useMemo, useState } from 'react';
import {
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
} from 'lucide-react';
import { AuthorTooltip } from './AuthorTooltip';
import { ReactionBar } from './ReactionBar';
import type { Chapter, ReactionType, Story, StoryDetail } from '../types';

interface ChapterSidebarProps {
  story: StoryDetail;
  stories: Story[];
  mode?: 'reader' | 'editor';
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
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  story.accessTier === 'premium'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : story.accessTier === 'freemium'
                      ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                      : 'bg-pink-100 text-pink-600 dark:bg-slate-800 dark:text-slate-300'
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
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  story.accessTier === 'premium'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : story.accessTier === 'freemium'
                      ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {story.accessTier}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Words: {story.totalWords.toLocaleString()}</span>
            </>
          )}
        </div>

        {isReader && onReactToStory && (
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
            <ReactionBar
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
                          aria-label="Sign in required"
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
                          <>Sign in to read · Words: {chapter.wordCount.toLocaleString()}</>
                        ) : (
                          <>Words: {chapter.wordCount.toLocaleString()}</>
                        )}
                      </p>
                    </div>
                  </button>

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
