import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Loader2,
  Search,
} from 'lucide-react';
import { api } from '../../api';
import type { AuditLogCategory, AuditLogRecord, PaginatedResult } from '../../types';

interface AdminLogsTabProps {
  onError: (message: string) => void;
  refreshToken: number;
}

const CATEGORIES: Array<{ id: '' | AuditLogCategory; label: string }> = [
  { id: '', label: 'All' },
  { id: 'auth', label: 'Auth' },
  { id: 'admin', label: 'Admin' },
  { id: 'moderation', label: 'Moderation' },
  { id: 'story', label: 'Story' },
  { id: 'billing', label: 'Billing' },
  { id: 'settings', label: 'Settings' },
  { id: 'system', label: 'System' },
];

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function csvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  return `"${raw.replace(/"/g, '""')}"`;
}

export function AdminLogsTab({ onError, refreshToken }: AdminLogsTabProps) {
  const [category, setCategory] = useState<'' | AuditLogCategory>('');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PaginatedResult<AuditLogRecord> | null>(null);
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAdminLogs({
        category,
        search: search.trim() || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
        page,
        pageSize: 20,
      });
      setResult(data);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [category, search, fromDate, toDate, page, onError]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const handleExportCsv = () => {
    if (!result || result.items.length === 0) return;
    const headers = [
      'Timestamp',
      'Category',
      'Action',
      'Actor',
      'Role',
      'Target Type',
      'Target ID',
      'Summary',
      'IP Address',
      'Metadata',
    ];
    const rows = result.items.map((item) =>
      [
        csvCell(item.createdAt),
        csvCell(item.category),
        csvCell(item.action),
        csvCell(item.actorLabel),
        csvCell(item.actorRole),
        csvCell(item.targetType),
        csvCell(item.targetId),
        csvCell(item.summary),
        csvCell(item.ipAddress),
        csvCell(item.metadata ? JSON.stringify(item.metadata) : ''),
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kathaakaar-audit-logs-p${result.page}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161D]">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Log category filter">
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id || 'all'}
                type="button"
                onClick={() => {
                  setCategory(cat.id);
                  setPage(1);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-teal-800 text-white dark:bg-teal-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search actor, action, target, or summary…"
              aria-label="Search audit logs"
              className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Logs from date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              aria-label="Logs to date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={!result || result.items.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161D]">
        {loading && !result ? (
          <div className="flex items-center justify-center py-16 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading audit logs…
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-[#0D1218] dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Time</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Summary</th>
                  <th className="px-4 py-2.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {!result || result.items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-slate-500 dark:text-slate-400">
                      No matching audit log entries found.
                    </td>
                  </tr>
                ) : (
                  result.items.map((item) => {
                    const isOpen = expandedId === item.id;
                    return (
                      <Fragment key={item.id}>
                        <tr className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {formatDateTime(item.createdAt)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5">
                            <span className="font-mono text-[11px] font-medium uppercase text-teal-800 dark:text-teal-400">
                              {item.category}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-slate-800 dark:text-slate-200">
                              {item.actorLabel || 'System'}
                            </p>
                            {item.actorRole && (
                              <p className="text-[11px] capitalize text-slate-500 dark:text-slate-400">
                                {item.actorRole}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                            <p>{item.summary}</p>
                            <p className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                              {item.action}
                            </p>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              onClick={() => setExpandedId(isOpen ? null : item.id)}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {isOpen ? (
                                <>
                                  Hide <ChevronUp className="h-3 w-3" />
                                </>
                              ) : (
                                <>
                                  Inspect <ChevronDown className="h-3 w-3" />
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-slate-50/80 dark:bg-[#0D1218]">
                            <td colSpan={5} className="px-4 py-3">
                              <div className="mb-2 flex flex-wrap gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                                <span>ID: {item.id}</span>
                                <span>Target: {item.targetType || '—'} / {item.targetId || '—'}</span>
                                <span>IP: {item.ipAddress || '—'}</span>
                              </div>
                              <pre className="max-h-56 overflow-auto rounded-md border border-slate-200 bg-white p-3 font-mono text-[11px] text-slate-800 dark:border-slate-800 dark:bg-[#11161D] dark:text-slate-200">
                                {JSON.stringify(item.metadata ?? {}, null, 2)}
                              </pre>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {result && result.total > 0 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span>
              Page {result.page} of {result.totalPages} ({result.total} entries)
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
