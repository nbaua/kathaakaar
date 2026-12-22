import { useEffect, useRef, useState } from 'react';
import {
  Accessibility,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Maximize2,
  Minimize2,
  Pause,
  RotateCcw,
  Square,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEFAULT_READER_PREFS,
  FONT_SCALE_STEPS,
  SPEECH_RATES,
} from '../hooks/useReadAloud';
import type { ReadAloudStatus, ReaderPreferences } from '../hooks/useReadAloud';

interface ReaderDockProps {
  prefs: ReaderPreferences;
  onChangePrefs: (next: ReaderPreferences) => void;
  readAloudSupported: boolean;
  readAloudStatus: ReadAloudStatus;
  readAloudRate: number;
  onToggleReadAloud: () => void;
  onStopReadAloud: () => void;
  onChangeRate: (rate: number) => void;
  canPrev: boolean;
  canNext: boolean;
  onFirstChapter: () => void;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onLastChapter: () => void;
  chapterLabel: string;
  scrollProgress: number;
  chapterWordCount?: number;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
}

export function ReaderDock({
  prefs,
  onChangePrefs,
  readAloudSupported,
  readAloudStatus,
  readAloudRate,
  onToggleReadAloud,
  onStopReadAloud,
  onChangeRate,
  canPrev,
  canNext,
  onFirstChapter,
  onPrevChapter,
  onNextChapter,
  onLastChapter,
  chapterLabel,
  scrollProgress,
  chapterWordCount = 0,
  focusMode = false,
  onToggleFocusMode,
}: ReaderDockProps) {
  const [helpersOpen, setHelpersOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!helpersOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setHelpersOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHelpersOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [helpersOpen]);

  const scaleIdx = FONT_SCALE_STEPS.indexOf(
    prefs.fontScale as (typeof FONT_SCALE_STEPS)[number]
  );
  const canZoomOut = scaleIdx > 0;
  const canZoomIn = scaleIdx >= 0 && scaleIdx < FONT_SCALE_STEPS.length - 1;

  const zoomOut = () => {
    if (!canZoomOut) return;
    onChangePrefs({ ...prefs, fontScale: FONT_SCALE_STEPS[scaleIdx - 1] });
  };

  const zoomIn = () => {
    if (!canZoomIn) return;
    onChangePrefs({ ...prefs, fontScale: FONT_SCALE_STEPS[scaleIdx + 1] });
  };

  const clampedProgress = Math.max(0, Math.min(100, Math.round(scrollProgress)));
  const totalMinutes = chapterWordCount > 0 ? Math.max(1, Math.round(chapterWordCount / 220)) : 0;
  const remainingMinutes =
    totalMinutes > 0
      ? clampedProgress >= 96
        ? 0
        : Math.max(1, Math.round(totalMinutes * (1 - clampedProgress / 100)))
      : 0;

  return (
    <div className="relative border-t border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-[#0B0F14]/90">
      <div className="flex min-h-[44px] flex-wrap items-center justify-center gap-1.5 px-4 py-1.5 sm:gap-2">
        {/* Chapter Quick Nav */}
        <div className="flex items-center gap-0.5" aria-label="Chapter navigation">
          <button
            type="button"
            disabled={!canPrev}
            onClick={onFirstChapter}
            title="Beginning of book"
            aria-label="Jump to first chapter"
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-50"
          >
            <ChevronsLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canPrev}
            onClick={onPrevChapter}
            title="Previous chapter"
            aria-label="Previous chapter"
            className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[4.25rem] px-1 text-center font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
            {chapterLabel}
          </span>
          <button
            type="button"
            disabled={!canNext}
            onClick={onNextChapter}
            title="Next chapter"
            aria-label="Next chapter"
            className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!canNext}
            onClick={onLastChapter}
            title="End of book"
            aria-label="Jump to last chapter"
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-50"
          >
            <ChevronsRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />

        {/* Read Aloud Controls */}
        <div className="flex items-center gap-0.5" aria-label="Read aloud controls">
          <button
            type="button"
            disabled={!readAloudSupported}
            onClick={onToggleReadAloud}
            title={
              !readAloudSupported
                ? 'Read aloud is not supported in this browser'
                : readAloudStatus === 'playing'
                ? 'Pause read aloud'
                : readAloudStatus === 'paused'
                ? 'Resume read aloud'
                : 'Read chapter aloud'
            }
            aria-label={
              readAloudStatus === 'playing'
                ? 'Pause read aloud'
                : readAloudStatus === 'paused'
                ? 'Resume read aloud'
                : 'Read chapter aloud'
            }
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              readAloudStatus === 'playing'
                ? 'bg-teal-800 text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500'
                : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            {readAloudStatus === 'playing' ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {readAloudStatus === 'playing'
                ? 'Pause'
                : readAloudStatus === 'paused'
                ? 'Resume'
                : 'Listen'}
            </span>
          </button>

          {readAloudStatus !== 'idle' && (
            <button
              type="button"
              onClick={onStopReadAloud}
              title="Stop reading aloud"
              aria-label="Stop reading aloud"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
          )}

          <select
            value={readAloudRate}
            disabled={!readAloudSupported}
            onChange={(event) => onChangeRate(Number(event.target.value))}
            title="Reading speed"
            aria-label={`Reading speed ${readAloudRate}x`}
            className="rounded-md border-0 bg-transparent px-1 py-1 font-mono text-[11px] tabular-nums text-slate-600 outline-none hover:bg-slate-200/70 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            {SPEECH_RATES.map((speed) => (
              <option key={speed} value={speed}>
                {speed}×
              </option>
            ))}
          </select>
        </div>

        <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />

        {/* Magnify Reading Controls */}
        <div className="flex items-center gap-0.5" aria-label="Text magnification">
          <button
            type="button"
            disabled={!canZoomOut}
            onClick={zoomOut}
            title="Decrease reading size"
            aria-label="Decrease reading size"
            className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[2.75rem] text-center font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
            {prefs.fontScale}%
          </span>
          <button
            type="button"
            disabled={!canZoomIn}
            onClick={zoomIn}
            title="Magnify reading size"
            aria-label="Magnify reading size"
            className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>

        <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />

        {/* Reading Time Remaining */}
        {totalMinutes > 0 && (
          <>
            <span
              className="hidden px-1 font-mono text-[11px] tabular-nums text-slate-500 md:inline dark:text-slate-400"
              title={`${clampedProgress}% of chapter read`}
            >
              {remainingMinutes === 0 ? 'Done' : `~${remainingMinutes}m left`}
            </span>
            <span className="mx-1 hidden h-4 w-px bg-slate-200 md:inline-block dark:bg-slate-800" aria-hidden="true" />
          </>
        )}

        {/* Focus / Zen Reading Toggle */}
        {onToggleFocusMode && (
          <>
            <button
              type="button"
              onClick={onToggleFocusMode}
              title={focusMode ? 'Show chapter sidebar (F)' : 'Distraction-free focus mode (F)'}
              aria-label={focusMode ? 'Exit focus mode' : 'Enter focus mode'}
              aria-pressed={focusMode}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                focusMode
                  ? 'bg-teal-800 text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500'
                  : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {focusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{focusMode ? 'Exit focus' : 'Focus'}</span>
            </button>
            <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />
          </>
        )}

        {/* Reading Helpers & Accessibility Popover */}
        <div className="relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setHelpersOpen((o) => !o)}
            aria-expanded={helpersOpen}
            aria-label="Reading helpers and accessibility options"
            title="Reading helpers & accessibility"
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              helpersOpen
                ? 'bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-slate-50'
                : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Accessibility className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reading</span>
          </button>

          {helpersOpen && (
            <div className="fixed left-1/2 top-28 z-40 w-[min(92vw,310px)] -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-4 shadow-xl sm:absolute sm:top-full sm:mt-2 dark:border-slate-700 dark:bg-[#12171E]">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Reading Helpers
                </h3>
                <button
                  type="button"
                  onClick={() => onChangePrefs(DEFAULT_READER_PREFS)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>

              <div className="space-y-3.5 text-xs">
                {/* Font family */}
                <div>
                  <span className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Typeface
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: 'serif', label: 'Serif' },
                      { id: 'sans', label: 'Sans' },
                      { id: 'spaced', label: 'Spaced' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangePrefs({ ...prefs, fontFamily: opt.id })}
                        className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                          prefs.fontFamily === opt.id
                            ? 'border-teal-800 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950/50 dark:text-teal-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Line spacing */}
                <div>
                  <span className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Line spacing
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: 'normal', label: 'Normal' },
                      { id: 'relaxed', label: 'Relaxed' },
                      { id: 'airy', label: 'Airy' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangePrefs({ ...prefs, lineSpacing: opt.id })}
                        className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                          prefs.lineSpacing === opt.id
                            ? 'border-teal-800 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950/50 dark:text-teal-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Page width */}
                <div>
                  <span className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Column width
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: 'narrow', label: 'Narrow' },
                      { id: 'standard', label: 'Standard' },
                      { id: 'wide', label: 'Wide' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangePrefs({ ...prefs, measure: opt.id })}
                        className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                          prefs.measure === opt.id
                            ? 'border-teal-800 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950/50 dark:text-teal-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Paper tint */}
                <div>
                  <span className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Page surface
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: 'theme', label: 'Theme' },
                      { id: 'sepia', label: 'Sepia' },
                      { id: 'ink', label: 'Night ink' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangePrefs({ ...prefs, paperTone: opt.id })}
                        className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                          prefs.paperTone === opt.id
                            ? 'border-teal-800 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950/50 dark:text-teal-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Literary Drop Caps */}
                <label className="flex cursor-pointer items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  <span>
                    <span className="block font-medium text-slate-800 dark:text-slate-100">
                      Drop caps
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Book-style opening letter
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={prefs.dropCaps}
                    onChange={(e) => onChangePrefs({ ...prefs, dropCaps: e.target.checked })}
                    className="h-4 w-4 accent-teal-700"
                  />
                </label>

                {/* Reading Focus Ruler */}
                <label className="flex cursor-pointer items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  <span>
                    <span className="block font-medium text-slate-800 dark:text-slate-100">
                      Reading ruler
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Soft line guide follows pointer
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={prefs.focusRuler}
                    onChange={(e) => onChangePrefs({ ...prefs, focusRuler: e.target.checked })}
                    className="h-4 w-4 accent-teal-700"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Subtle hairline reading progress indicator */}
      <div className="h-0.5 w-full bg-slate-200/70 dark:bg-slate-800/80" aria-hidden="true">
        <div
          className="h-full bg-teal-700 transition-[width] duration-150 dark:bg-teal-400"
          style={{ width: `${clampedProgress}%` }}
        />
      </div>
    </div>
  );
}
