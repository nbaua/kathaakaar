import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronDown,
  Eye,
  Flame,
  LogOut,
  PenTool,
  Shield,
  ThumbsDown,
  ThumbsUp,
  User,
} from 'lucide-react';
import { api } from '../api';
import type { AccountSummary, AuthUser } from '../types';

export type AccountModalTab = 'profile' | 'library' | 'stats' | 'stories';

interface AccountMenuProps {
  user: AuthUser;
  onOpenModal: (tab: AccountModalTab) => void;
  onOpenAuthor?: () => void;
  onOpenAdmin?: () => void;
  onLogout: () => void;
}

export function AccountMenu({ user, onOpenModal, onOpenAuthor, onOpenAdmin, onLogout }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const label =
    user.displayName?.trim() ||
    user.username ||
    user.email?.split('@')[0] ||
    (user.role === 'admin' ? 'Admin' : user.role === 'writer' ? 'Writer' : 'Reader');

  const isStaff = user.role === 'admin' || user.role === 'writer';

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    api
      .getAccountSummary()
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch(() => {
        // non-fatal preview
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, user.id]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
      >
        <User className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
        <span className="hidden sm:inline max-w-[130px] truncate">{label}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-[#12171E]"
        >
          {/* Identity header */}
          <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
              {label}
            </p>
            <p className="mt-0.5 truncate text-[11px] capitalize text-slate-500 dark:text-slate-400">
              {user.role}
              {user.email ? ` · ${user.email}` : user.username ? ` · @${user.username}` : ''}
            </p>
          </div>

          {/* Live stats strip */}
          <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-[#0D1218]">
            {loading && !summary ? (
              <p className="text-[11px] text-slate-400">Loading stats…</p>
            ) : isStaff ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    <Eye className="h-3 w-3 text-slate-400" />
                    {(summary?.stats.totalViews ?? 0).toLocaleString()}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">Views</p>
                </div>
                <div>
                  <p className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    <ThumbsUp className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                    {(summary?.stats.totalLikes ?? 0).toLocaleString()}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">Likes</p>
                </div>
                <div>
                  <p className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    <ThumbsDown className="h-3 w-3 text-slate-400" />
                    {(summary?.stats.totalDislikes ?? 0).toLocaleString()}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">Dislikes</p>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>Stories you liked</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {summary?.stats.likedStoriesCount ?? 0}
                </span>
              </div>
            )}
          </div>

          {/* Menu actions */}
          <div className="p-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenModal('profile');
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <User className="h-3.5 w-3.5 text-slate-400" />
              Account Profile
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenModal('library');
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Bookmark className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
              My Library
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenModal('stats');
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Flame className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              Reading Stats & Goals
            </button>

            {isStaff && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpenModal('stories');
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="inline-flex items-center gap-2.5">
                  <BookOpen className="h-3.5 w-3.5 text-slate-400" />
                  Published Stories
                </span>
                <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {summary?.stats.publishedCount ?? 0}
                </span>
              </button>
            )}

            {isStaff && onOpenAuthor && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpenAuthor();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <PenTool className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                Author Studio
              </button>
            )}

            {user.role === 'admin' && onOpenAdmin && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpenAdmin();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-teal-800 transition-colors hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950/40"
              >
                <Shield className="h-3.5 w-3.5" />
                Admin Dashboard
              </button>
            )}

            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-red-700 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
