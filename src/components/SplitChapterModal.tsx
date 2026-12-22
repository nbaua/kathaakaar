import { useState } from 'react';
import { Scissors, X } from 'lucide-react';

interface SplitChapterModalProps {
  chapterTitle: string;
  startLineNumber: number;
  selectedText: string;
  splitting: boolean;
  onConfirmSplit: (title: string) => Promise<void>;
  onClose: () => void;
}

function suggestChapterTitle(selectedText: string): string {
  const plain = selectedText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_>`-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';

  const firstSentence = plain.match(/^.{1,72}(?:[.!?](?=\s|$)|$)/)?.[0]?.trim() ?? plain.slice(0, 72).trim();
  return firstSentence.replace(/[.!?]+$/, '').trim();
}

export function SplitChapterModal({
  chapterTitle,
  startLineNumber,
  selectedText,
  splitting,
  onConfirmSplit,
  onClose,
}: SplitChapterModalProps) {
  const [title, setTitle] = useState(() => suggestChapterTitle(selectedText));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="split-modal-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h2 id="split-modal-title" className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
            Split Chapter
          </h2>
          <button type="button" onClick={onClose} aria-label="Close modal" className="rounded-md p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-6 text-sm">
          <p className="text-slate-600 dark:text-slate-300">
            Split <strong className="font-semibold text-slate-900 dark:text-slate-100">“{chapterTitle}”</strong> at line {startLineNumber}.
            The selected paragraph/text and everything after it will become a new chapter.
          </p>
          <div className="space-y-1.5">
            <label htmlFor="split-chapter-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              New chapter name
            </label>
            <input
              id="split-chapter-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              autoFocus
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          {selectedText && (
            <p className="line-clamp-3 rounded-md bg-slate-50 p-3 text-xs leading-relaxed text-slate-500 dark:bg-slate-900 dark:text-slate-400">
              {selectedText}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
          <button type="button" onClick={onClose} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800">
            Cancel
          </button>
          <button
            type="button"
            disabled={!title.trim() || splitting}
            onClick={() => void onConfirmSplit(title.trim())}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            <Scissors className="h-3.5 w-3.5" />
            {splitting ? 'Splitting…' : 'Split Chapter'}
          </button>
        </div>
      </div>
    </div>
  );
}
