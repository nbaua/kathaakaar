import {
  ArrowDown,
  ArrowUp,
  GitMerge,
  Lock,
  Plus,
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
              <span>{story.chapters.length} chapters</span>
              <span aria-hidden="true">·</span>
              <span>~{estTotalMinutes} min read</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{story.accessTier}</span>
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
              <span className="capitalize">{story.accessTier}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{story.totalWords.toLocaleString()} w</span>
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

      <nav className="studio-scroll max-h-64 flex-1 space-y-1 overflow-y-auto px-2.5 pb-4 lg:max-h-none" aria-label="Story chapters">
        {story.chapters.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {isReader
              ? 'No chapters in this story yet.'
              : 'No chapters yet. Use the prompt panel above to generate your opening chapter.'}
          </p>
        ) : (
          story.chapters.map((chapter, index) => {
            const isActive = chapter.id === activeChapterId;
            return (
              <div
                key={chapter.id}
                className={`group rounded-lg transition-colors ${
                  isActive
                    ? 'bg-teal-50/90 text-teal-950 dark:bg-teal-950/50 dark:text-teal-100'
                    : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectChapter(chapter.id)}
                  className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left"
                >
                  <span
                    className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                      isActive ? 'text-teal-800 dark:text-teal-400' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {String(chapter.chapterOrder).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-medium leading-snug">{chapter.title}</p>
                      {chapter.isLocked && (
                        <Lock
                          className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-500"
                          aria-label="Sign in required"
                        />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {chapter.isLocked ? (
                        'Sign in to read'
                      ) : (
                        <>
                          {kindLabel(chapter.kind)}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{chapter.wordCount} w</span>
                        </>
                      )}
                    </p>
                  </div>
                </button>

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
