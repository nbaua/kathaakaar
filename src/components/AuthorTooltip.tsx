import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

interface TooltipCoords {
  top: number;
  left: number;
  maxWidth: number;
}

const TOOLTIP_WIDTH = 288; // w-72
const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 8;

export function AuthorTooltip({
  authorName,
  authorBio,
  stories,
  onOpenStory,
  className = '',
  tone = 'default',
}: AuthorTooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords>({ top: 0, left: 0, maxWidth: TOOLTIP_WIDTH });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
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

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const show = () => {
    clearCloseTimer();
    setOpen(true);
  };

  const scheduleHide = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 140);
  };

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(TOOLTIP_WIDTH, vw - VIEWPORT_MARGIN * 2);
    const tooltipHeight = tooltipRef.current?.offsetHeight || 220;

    let left = rect.left;
    if (left + width > vw - VIEWPORT_MARGIN) {
      left = vw - VIEWPORT_MARGIN - width;
    }
    if (left < VIEWPORT_MARGIN) {
      left = VIEWPORT_MARGIN;
    }

    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    let top = rect.bottom + TRIGGER_GAP;

    if (spaceBelow < tooltipHeight + TRIGGER_GAP && spaceAbove > spaceBelow) {
      top = Math.max(VIEWPORT_MARGIN, rect.top - tooltipHeight - TRIGGER_GAP);
    } else if (top + tooltipHeight > vh - VIEWPORT_MARGIN) {
      top = Math.max(VIEWPORT_MARGIN, vh - VIEWPORT_MARGIN - tooltipHeight);
    }

    setCoords({ top, left, maxWidth: width });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition, resolvedBio, topStories.length]);

  useEffect(() => {
    if (!open) return;
    const handleScroll = () => updatePosition();
    const handleResize = () => updatePosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        triggerRef.current?.contains(target) ||
        tooltipRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open, updatePosition]);

  useEffect(() => () => clearCloseTimer(), []);

  if (!authorName.trim()) return null;

  return (
    <>
      <span
        className={`relative inline-block ${className}`}
        onMouseEnter={show}
        onMouseLeave={scheduleHide}
        onFocus={show}
        onBlur={(e) => {
          const next = e.relatedTarget as Node | null;
          if (!e.currentTarget.contains(next) && !tooltipRef.current?.contains(next)) {
            scheduleHide();
          }
        }}
      >
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={open}
          onClick={(e) => {
            e.stopPropagation();
            clearCloseTimer();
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
      </span>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            role="tooltip"
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.maxWidth}px`,
            }}
            onMouseEnter={show}
            onMouseLeave={scheduleHide}
            onClick={(e) => e.stopPropagation()}
            className="z-[9999] max-h-[calc(100vh-24px)] overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 text-left shadow-2xl dark:border-[#3D4F58] dark:bg-[#112733]"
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
          </div>,
          document.body
        )}
    </>
  );
}
