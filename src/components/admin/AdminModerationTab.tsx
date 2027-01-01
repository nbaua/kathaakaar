import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  EyeOff,
  Loader2,
  Search,
  XCircle,
} from 'lucide-react';
import { api } from '../../api';
import type {
  ContentReportRecord,
  PaginatedResult,
  ReportReason,
  ReportStatus,
} from '../../types';

interface AdminModerationTabProps {
  onOpenStory: (storyId: string) => void;
  onOpenCountChange: (count: number) => void;
  onStoriesChanged: () => void;
  onToast: (message: string) => void;
  onError: (message: string) => void;
  refreshToken: number;
}

const REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Spam',
  harassment: 'Harassment',
  copyright: 'Copyright',
  formatting: 'Formatting',
  other: 'Other',
};

const STATUS_TONE: Record<ReportStatus, string> = {
  open: 'text-amber-700 dark:text-amber-400',
  in_review: 'text-sky-700 dark:text-sky-400',
  resolved: 'text-teal-800 dark:text-teal-400',
  dismissed: 'text-slate-500 dark:text-slate-400',
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminModerationTab({
  onOpenStory,
  onOpenCountChange,
  onStoriesChanged,
  onToast,
  onError,
  refreshToken,
}: AdminModerationTabProps) {
  const [statusFilter, setStatusFilter] = useState<'' | ReportStatus>('');
  const [reasonFilter, setReasonFilter] = useState<'' | ReportReason>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<(PaginatedResult<ContentReportRecord> & { openCount: number }) | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAdminReports({
        status: statusFilter,
        reason: reasonFilter,
        search: search.trim() || undefined,
        page,
        pageSize: 15,
      });
      setResult(data);
      onOpenCountChange(data.openCount);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load moderation reports.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, reasonFilter, search, page, onOpenCountChange, onError]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const handleAction = async (
    report: ContentReportRecord,
    payload: {
      status?: ReportStatus;
      moderationAction?: 'none' | 'unpublish_chapter' | 'deactivate_story';
    },
    successMsg: string
  ) => {
    setBusyId(report.id);
    try {
      const res = await api.updateAdminReport(report.id, {
        ...payload,
        adminNotes: notesDraft[report.id] ?? report.adminNotes,
      });
      onOpenCountChange(res.openCount);
      if (payload.moderationAction && payload.moderationAction !== 'none') {
        onStoriesChanged();
      }
      onToast(successMsg);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update report.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161D]">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search story, reporter, or notes…"
            aria-label="Search moderation reports"
            className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter reports by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as '' | ReportStatus);
              setPage(1);
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value="in_review">In review</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>
          <select
            aria-label="Filter reports by reason"
            value={reasonFilter}
            onChange={(e) => {
              setReasonFilter(e.target.value as '' | ReportReason);
              setPage(1);
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">All reasons</option>
            <option value="spam">Spam</option>
            <option value="harassment">Harassment</option>
            <option value="copyright">Copyright</option>
            <option value="formatting">Formatting</option>
            <option value="other">Other</option>
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161D]">
        {loading && !result ? (
          <div className="flex items-center justify-center py-16 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading moderation queue…
          </div>
        ) : !result || result.items.length === 0 ? (
          <div className="px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400">
            No content reports match the current filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {result.items.map((report) => {
              const busy = busyId === report.id;
              return (
                <div key={report.id} className="space-y-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-semibold uppercase tracking-wide ${STATUS_TONE[report.status]}`}>
                          {report.status.replace('_', ' ')}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {REASON_LABELS[report.reason]}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {formatDateTime(report.createdAt)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenStory(report.storyId)}
                          className="inline-flex items-center gap-1 text-sm font-semibold text-slate-900 hover:text-teal-800 hover:underline dark:text-slate-50 dark:hover:text-teal-400"
                        >
                          {report.storyTitle || report.storyId}
                          <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                        {report.chapterTitle && (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            · Chapter: {report.chapterTitle}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Reported by {report.reporterLabel || 'Anonymous'}
                        {report.resolvedBy ? ` · Resolved by ${report.resolvedBy}` : ''}
                      </p>
                      {report.details && (
                        <p className="mt-1 rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-[#0D1218] dark:text-slate-300">
                          {report.details}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={notesDraft[report.id] ?? report.adminNotes}
                      onChange={(e) =>
                        setNotesDraft((prev) => ({ ...prev, [report.id]: e.target.value }))
                      }
                      placeholder="Internal admin note…"
                      aria-label={`Admin notes for report ${report.id}`}
                      className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      {report.chapterId && report.status !== 'resolved' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleAction(
                              report,
                              { moderationAction: 'unpublish_chapter', status: 'resolved' },
                              'Chapter unpublished and report resolved.'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                          Hide chapter
                        </button>
                      )}
                      {report.status !== 'resolved' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleAction(
                              report,
                              { moderationAction: 'deactivate_story', status: 'resolved' },
                              'Story deactivated and report resolved.'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Hide story
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleAction(report, { status: 'resolved' }, 'Report resolved.')
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-teal-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Resolve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleAction(report, { status: 'dismissed' }, 'Report dismissed.')
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {result && result.total > 0 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span>
              Page {result.page} of {result.totalPages} ({result.total} reports)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={page >= result.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
