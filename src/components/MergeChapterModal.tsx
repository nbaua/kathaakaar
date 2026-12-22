import { useState } from 'react';
import { GitMerge, X } from 'lucide-react';
import type { Chapter } from '../types';

interface MergeChapterModalProps {
  sourceChapter: Chapter;
  chapters: Chapter[];
  merging: boolean;
  onConfirmMerge: (targetChapterId: string, deleteSource: boolean) => Promise<void>;
  onClose: () => void;
}

export function MergeChapterModal({
  sourceChapter,
  chapters,
  merging,
  onConfirmMerge,
  onClose,
}: MergeChapterModalProps) {
  const candidates = chapters.filter((c) => c.id !== sourceChapter.id);
  const [targetId, setTargetId] = useState(candidates[0]?.id ?? '');
  const [deleteSource, setDeleteSource] = useState(true);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="merge-modal-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h2 id="merge-modal-title" className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
            Merge Chapter Content
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-6 text-sm">
          <p className="text-slate-600 dark:text-slate-300">
            Append <strong className="font-semibold text-slate-900 dark:text-slate-100">“{sourceChapter.title}”</strong> into an existing chapter. A revision snapshot of the target chapter is saved first so you can undo anytime.
          </p>

          <div className="space-y-1.5">
            <label htmlFor="merge-target-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Destination chapter
            </label>
            <select
              id="merge-target-select"
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {candidates.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  Ch {String(ch.chapterOrder).padStart(2, '0')} — {ch.title} ({ch.wordCount} w)
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={deleteSource}
              onChange={(e) => setDeleteSource(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
            />
            Remove “{sourceChapter.title}” after merging
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!targetId || merging}
            onClick={() => void onConfirmMerge(targetId, deleteSource)}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            <GitMerge className="h-3.5 w-3.5" />
            {merging ? 'Merging…' : 'Merge Content'}
          </button>
        </div>
      </div>
    </div>
  );
}
