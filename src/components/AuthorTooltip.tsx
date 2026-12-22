import { useMemo, useRef, useState } from 'react';
import { Eye, Heart } from 'lucide-react';
import type { Story } from '../types';

interface AuthorTooltipProps {
  authorName: string;
  authorBio?: string;
  stories: Story[];
  onOpenStory: (storyId: string) => void;
  className?: string;
  tone?: 'default' | 'light';
}

export function AuthorTooltip({
  authorName,
  authorBio,
  stories,
  onOpenStory,
  className = '',
  tone = 'default',
}: AuthorTooltipProps) {
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const normalized = authorName.trim().toLowerCase();

  const { resolvedBio, topStories } = useMemo(() => {
    const byAuthor = stories.filter(
      (s) => s.authorName?.trim().toLowerCase() === normalized
    );
    const sorted = [...byAuthor].sort((a, b) => {
      const scoreA = (a.viewCount ?? 0) + (a.likeCount ?? 0) * 3;
      const scoreB = (b.viewCount ?? 0) + (b.likeCount ?? 0) * 3;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.totalWords - a.totalWords;
    });
    const fallbackBio =
      authorBio?.trim() ||
      byAuthor.find((s) => s.authorBio?.trim())?.authorBio?.trim() ||
      '';
    return {
      resolvedBio: fallbackBio,
      topStories: sorted.slice(0, 3),
    };
  }, [stories, normalized, authorBio]);

  const show = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpen(true);
  };

  const scheduleHide = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 120);
  };

  if (!authorName.trim()) return null;

  return (
    <span
      className={`relative inline-block ${className}`}
      onMouseEnter={show}
      onMouseLeave={scheduleHide}
      onFocus={show}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`underline decoration-dotted underline-offset-4 transition-colors focus-visible:rounded-xs ${
          tone === 'light'
            ? 'text-slate-100 decoration-slate-300/70 hover:text-white'
            : 'text-slate-600 decoration-slate-400/80 hover:text-teal-800 dark:text-slate-300 dark:decoration-slate-500 dark:hover:text-teal-300'
        }`}
      >
        {authorName}
      </button>

      {open && (
        <div
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-full left-0 z-40 mb-2 w-72 rounded-lg border border-slate-200 bg-white p-4 text-left shadow-xl dark:border-slate-700 dark:bg-[#141A23]"
        >
          <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
            {authorName}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {resolvedBio || 'KathaaKaar storyteller.'}
          </p>

          {topStories.length > 0 && (
            <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Top {topStories.length} {topStories.length === 1 ? 'story' : 'stories'} by {authorName.split(' ')[0]}
              </p>
              <ul className="mt-1.5 space-y-1.5">
                {topStories.map((st) => (
                  <li key={st.id}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(false);
                        onOpenStory(st.id);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-xs transition-colors hover:bg-slate-100 dark:hover:bg-slate-800/80"
                    >
                      <span className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-100">
                        {st.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-2 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-0.5">
                          <Eye className="h-2.5 w-2.5" />
                          {st.viewCount ?? 0}
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Heart className="h-2.5 w-2.5" />
                          {st.likeCount ?? 0}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </span>
  );
}
