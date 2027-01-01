import React, { useEffect, useState } from 'react';
import { Flag, Loader2, X } from 'lucide-react';
import { api } from '../api';
import type { ReportReason } from '../types';

interface ReportIssueModalProps {
  storyId: string;
  storyTitle: string;
  chapterId?: string | null;
  chapterTitle?: string | null;
  onSubmitted: () => void;
  onClose: () => void;
}

export function ReportIssueModal({
  storyId,
  storyTitle,
  chapterId,
  chapterTitle,
  onSubmitted,
  onClose,
}: ReportIssueModalProps) {
  const [reason, setReason] = useState<ReportReason>('formatting');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.submitContentReport({
        storyId,
        chapterId: chapterId ?? null,
        reason,
        details: details.trim(),
      });
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-issue-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2
              id="report-issue-title"
              className="inline-flex items-center gap-2 font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              <Flag className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Report issue
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {chapterTitle ? `${storyTitle} · ${chapterTitle}` : storyTitle}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close report dialog"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-5">
          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="report-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Reason
            </label>
            <select
              id="report-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value as ReportReason)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="formatting">Formatting or typo</option>
              <option value="spam">Spam or misleading content</option>
              <option value="harassment">Harassment or abusive language</option>
              <option value="copyright">Copyright concern</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="report-details" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Details (optional)
            </label>
            <textarea
              id="report-details"
              rows={3}
              maxLength={1000}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Briefly describe what moderators should review…"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-md border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Submit report
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
