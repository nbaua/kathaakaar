import { Eye, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { ReactionType } from '../types';

interface ReactionBarProps {
  views: number;
  likes: number;
  dislikes: number;
  userReaction: ReactionType | null;
  onReact: (reaction: ReactionType) => void;
  busy?: boolean;
  label?: string;
  compact?: boolean;
}

export function ReactionBar({
  views,
  likes,
  dislikes,
  userReaction,
  onReact,
  busy = false,
  label,
  compact = false,
}: ReactionBarProps) {
  const btnPad = compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs';

  return (
    <div className="flex flex-wrap items-center gap-2">
      {label && (
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {label}
        </span>
      )}
      <span
        title="Unique views"
        className={`inline-flex items-center gap-1 rounded-md border border-slate-200/80 bg-slate-50/80 font-mono tabular-nums text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 ${btnPad}`}
      >
        <Eye className="h-3.5 w-3.5 text-slate-400" />
        {views.toLocaleString()}
      </span>

      <button
        type="button"
        disabled={busy}
        aria-pressed={userReaction === 'like'}
        aria-label={userReaction === 'like' ? 'Remove like' : 'Like'}
        onClick={() => onReact('like')}
        className={`inline-flex items-center gap-1 rounded-md border font-mono tabular-nums transition-colors disabled:opacity-50 ${btnPad} ${
          userReaction === 'like'
            ? 'border-teal-800 bg-teal-800 text-white dark:border-teal-500 dark:bg-teal-600'
            : 'border-slate-200 bg-white text-slate-700 hover:border-teal-700/50 hover:text-teal-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-teal-500/50 dark:hover:text-teal-300'
        }`}
      >
        <ThumbsUp className="h-3.5 w-3.5" />
        {likes.toLocaleString()}
      </button>

      <button
        type="button"
        disabled={busy}
        aria-pressed={userReaction === 'dislike'}
        aria-label={userReaction === 'dislike' ? 'Remove dislike' : 'Dislike'}
        onClick={() => onReact('dislike')}
        className={`inline-flex items-center gap-1 rounded-md border font-mono tabular-nums transition-colors disabled:opacity-50 ${btnPad} ${
          userReaction === 'dislike'
            ? 'border-rose-700 bg-rose-700 text-white dark:border-rose-500 dark:bg-rose-600'
            : 'border-slate-200 bg-white text-slate-700 hover:border-rose-400/70 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-rose-500/60 dark:hover:text-rose-300'
        }`}
      >
        <ThumbsDown className="h-3.5 w-3.5" />
        {dislikes.toLocaleString()}
      </button>
    </div>
  );
}
