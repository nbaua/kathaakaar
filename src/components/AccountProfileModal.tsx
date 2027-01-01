import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookOpen,
  Crown,
  Eye,
  Flame,
  Highlighter,
  Loader2,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { api } from '../api';
import { formatPrice } from '../types';
import type {
  AccountSummary,
  AuthUser,
  BillingPlans,
  BookshelfEntry,
  BookshelfType,
  CancellationQuote,
  ReadingStats,
  SubscriptionPayment,
  UserBookmark,
  UserHighlight,
} from '../types';
import type { AccountModalTab } from './AccountMenu';

interface AccountProfileModalProps {
  initialTab?: AccountModalTab;
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onOpenStory: (storyId: string, chapterId?: string) => void;
  onOpenSubscription?: () => void;
  onShelfUpdated?: (storyId: string, shelf: BookshelfType | null) => void;
  onStatsUpdated?: (stats: ReadingStats) => void;
  onClose: () => void;
}

export function AccountProfileModal({
  initialTab = 'profile',
  user,
  onUserUpdated,
  onOpenStory,
  onOpenSubscription,
  onShelfUpdated,
  onStatsUpdated,
  onClose,
}: AccountProfileModalProps) {
  const isStaff = user.role === 'admin' || user.role === 'writer';
  const [tab, setTab] = useState<AccountModalTab>(
    !isStaff && initialTab === 'stories' ? 'profile' : initialTab
  );
  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [plans, setPlans] = useState<BillingPlans | null>(null);
  const [payments, setPayments] = useState<SubscriptionPayment[]>([]);
  const [cancelQuote, setCancelQuote] = useState<CancellationQuote | null>(null);
  const [cancelWarningOpen, setCancelWarningOpen] = useState(false);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [loading, setLoading] = useState(true);

  const [bookshelves, setBookshelves] = useState<BookshelfEntry[]>([]);
  const [bookmarks, setBookmarks] = useState<UserBookmark[]>([]);
  const [highlights, setHighlights] = useState<UserHighlight[]>([]);
  const [readingStats, setReadingStats] = useState<ReadingStats | null>(null);
  const [goalInput, setGoalInput] = useState('10');
  const [savingGoal, setSavingGoal] = useState(false);
  const [shelfFilter, setShelfFilter] = useState<BookshelfType>('want_to_read');

  const [displayName, setDisplayName] = useState(user.displayName ?? '');
  const [bio, setBio] = useState(user.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      api.getAccountSummary(),
      api.getSubscription().catch(() => null),
      api.getBookshelf().catch(() => ({ entries: [] })),
      api.getBookmarks().catch(() => ({ bookmarks: [] })),
      api.getHighlights().catch(() => ({ highlights: [] })),
      api.getReadingStats().catch(() => null),
    ])
      .then(([res, sub, shelfRes, bmRes, hlRes, statsRes]) => {
        if (!active) return;
        setSummary(res);
        setDisplayName(res.user.displayName ?? '');
        setBio(res.user.bio ?? '');
        if (sub) {
          setPlans(sub.plans);
          setPayments(sub.payments);
          setCancelQuote(sub.cancellationQuote ?? null);
        }
        setBookshelves(shelfRes.entries);
        setBookmarks(bmRes.bookmarks);
        setHighlights(hlRes.highlights);
        if (statsRes?.stats) {
          setReadingStats(statsRes.stats);
          setGoalInput(String(statsRes.stats.monthlyGoal));
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load account details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.id, user.subscriptionStatus, user.subscriptionExpiresAt]);

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(goalInput, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 300) {
      setError('Enter a monthly goal between 1 and 300 chapters.');
      return;
    }
    setSavingGoal(true);
    setError(null);
    setSavedNotice(null);
    try {
      const res = await api.updateReadingGoal(parsed);
      setReadingStats(res.stats);
      setGoalInput(String(res.monthlyGoal));
      onStatsUpdated?.(res.stats);
      setSavedNotice('Monthly reading goal updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update reading goal.');
    } finally {
      setSavingGoal(false);
    }
  };

  const handleRemoveFromShelf = async (storyId: string) => {
    try {
      await api.removeStoryShelf(storyId);
      setBookshelves((prev) => prev.filter((e) => e.storyId !== storyId));
      onShelfUpdated?.(storyId, null);
    } catch {
      // ignore
    }
  };

  const handleDeleteBookmark = async (id: string) => {
    try {
      await api.deleteBookmark(id);
      setBookmarks((prev) => prev.filter((b) => b.id !== id));
    } catch {
      // ignore
    }
  };

  const handleDeleteHighlight = async (id: string) => {
    try {
      await api.deleteHighlight(id);
      setHighlights((prev) => prev.filter((h) => h.id !== id));
    } catch {
      // ignore
    }
  };

  const handleOpenCancelWarning = async () => {
    setError(null);
    setSavedNotice(null);
    setCancelWarningOpen(true);
    setLoadingQuote(true);
    try {
      const res = await api.getCancellationPreview();
      setCancelQuote(res.quote);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not calculate refund estimate.');
    } finally {
      setLoadingQuote(false);
    }
  };

  const handleCancelSubscription = async () => {
    setCancelling(true);
    setError(null);
    setSavedNotice(null);
    try {
      const res = await api.cancelSubscription();
      onUserUpdated(res.user);
      setCancelWarningOpen(false);
      setCancelQuote(null);
      if (res.refundPayment) {
        setPayments((prev) => [res.refundPayment!, ...prev]);
        setSavedNotice(
          `Subscription cancelled. A refund of ${formatPrice(
            res.refundPayment.amountCents,
            res.refundPayment.currency
          )} has been recorded and Premium access has ended.`
        );
      } else {
        setSavedNotice('Subscription cancelled. Premium access has ended.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel subscription.');
    } finally {
      setCancelling(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [saving, onClose]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Display name cannot be empty.');
      return;
    }
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const res = await api.updateAccountProfile(
        isStaff
          ? { displayName: displayName.trim(), bio: bio.trim() }
          : { displayName: displayName.trim() }
      );
      onUserUpdated(res.user);
      setSummary((prev) => (prev ? { ...prev, user: res.user } : prev));
      setSavedNotice('Profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
        <div className="flex shrink-0 items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="account-modal-title"
              className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50"
            >
              {user.displayName || user.username || user.email?.split('@')[0] || 'Account'}
            </h2>
            <p className="mt-0.5 text-xs capitalize text-slate-500 dark:text-slate-400">
              {user.role} account
              {user.email ? ` · ${user.email}` : user.username ? ` · @${user.username}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-6 pt-2 dark:border-slate-800 dark:bg-[#0D1218]">
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2.5 pt-1 text-xs font-medium transition-colors cursor-pointer ${
              tab === 'profile'
                ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Profile
          </button>
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2.5 pt-1 text-xs font-medium transition-colors cursor-pointer ${
              tab === 'library'
                ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            My Library ({bookshelves.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('stats')}
            className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2.5 pt-1 text-xs font-medium transition-colors cursor-pointer ${
              tab === 'stats'
                ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            Stats & Goals
          </button>
          {isStaff && (
            <button
              type="button"
              onClick={() => setTab('stories')}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2.5 pt-1 text-xs font-medium transition-colors cursor-pointer ${
                tab === 'stories'
                  ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Stories ({summary?.stats.publishedCount ?? 0})
            </button>
          )}
        </div>

        <div className="studio-scroll flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading account…
            </div>
          ) : tab === 'profile' ? (
            <div className="space-y-6">
              {/* Statistics overview */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {isStaff ? (
                  <>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                      <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {(summary?.stats.publishedCount ?? 0).toLocaleString()}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Published</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                      <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {(summary?.stats.totalViews ?? 0).toLocaleString()}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Total views</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                      <p className="font-mono text-lg font-semibold tabular-nums text-teal-800 dark:text-teal-400">
                        {(summary?.stats.totalLikes ?? 0).toLocaleString()}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Total likes</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                      <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {(summary?.stats.totalDislikes ?? 0).toLocaleString()}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Dislikes</p>
                    </div>
                  </>
                ) : (
                  <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                    <p className="font-mono text-lg font-semibold tabular-nums text-teal-800 dark:text-teal-400">
                      {(summary?.stats.likedStoriesCount ?? 0).toLocaleString()}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Stories liked</p>
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
                  {error}
                </div>
              )}

              {savedNotice && (
                <div className="rounded-md border border-teal-700/25 bg-teal-50/70 px-3.5 py-2 text-xs font-medium text-teal-900 dark:border-teal-500/30 dark:bg-teal-950/40 dark:text-teal-200">
                  {savedNotice}
                </div>
              )}

              {/* Membership status */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#0D1218]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Crown className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                      Premium Membership
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      {user.role === 'admin'
                        ? 'Included with your Administrator account.'
                        : user.hasActivePremium
                        ? `${user.subscriptionTier === 'yearly' ? 'Yearly' : 'Monthly'} plan · ${
                            user.subscriptionStatus === 'cancelled' ? 'Cancels on' : 'Renews until'
                          } ${
                            user.subscriptionExpiresAt
                              ? new Date(user.subscriptionExpiresAt).toLocaleDateString()
                              : 'active'
                          }`
                        : plans
                        ? `No active plan · ${formatPrice(plans.monthlyPriceCents, plans.currency)}/mo or ${formatPrice(plans.yearlyPriceCents, plans.currency)}/yr`
                        : 'No active Premium subscription.'}
                    </p>
                  </div>
                  {user.role !== 'admin' && (
                    <div className="flex items-center gap-2">
                      {user.hasActivePremium && user.subscriptionStatus === 'active' && !cancelWarningOpen && (
                        <button
                          type="button"
                          disabled={cancelling}
                          onClick={() => void handleOpenCancelWarning()}
                          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Cancel plan
                        </button>
                      )}
                      {onOpenSubscription && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSubscription();
                          }}
                          className="rounded-md bg-teal-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-900 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          {user.hasActivePremium ? 'Extend plan' : 'Upgrade'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {cancelWarningOpen && user.hasActivePremium && (
                  <div
                    role="alertdialog"
                    aria-labelledby="cancel-plan-warning-title"
                    className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-amber-100"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                      <div className="min-w-0 flex-1 space-y-2.5">
                        <div>
                          <p
                            id="cancel-plan-warning-title"
                            className="font-semibold text-amber-950 dark:text-amber-100"
                          >
                            Cancel your {user.subscriptionTier === 'yearly' ? 'Yearly' : 'Monthly'} Premium plan?
                          </p>
                          <p className="mt-1 leading-relaxed text-amber-900 dark:text-amber-200">
                            {user.subscriptionTier === 'yearly'
                              ? 'Cancelling a yearly plan refunds the remaining month(s) minus a 10% cancellation charge (rounded to the nearest whole unit). Your Premium access will end immediately.'
                              : 'Cancelling a monthly plan refunds only 50% of your plan payment (50% is retained as a cancellation fee). Your Premium access will end immediately.'}
                          </p>
                        </div>

                        {loadingQuote && !cancelQuote ? (
                          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Calculating refund breakdown…
                          </div>
                        ) : cancelQuote ? (
                          <div className="space-y-1.5 rounded-md border border-amber-200 bg-white/80 p-3 font-mono text-[11px] tabular-nums text-slate-800 dark:border-amber-800/60 dark:bg-[#11161D]/80 dark:text-slate-200">
                            {cancelQuote.policy === 'no_payment' ? (
                              <p className="font-sans text-xs text-slate-700 dark:text-slate-300">
                                {cancelQuote.explanation}
                              </p>
                            ) : cancelQuote.policy === 'monthly_50' ? (
                              <>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-sans text-slate-600 dark:text-slate-400">
                                    Amount paid (monthly)
                                  </span>
                                  <span>{formatPrice(cancelQuote.paidAmountCents, cancelQuote.currency)}</span>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-sans text-slate-600 dark:text-slate-400">
                                    Retained (50%)
                                  </span>
                                  <span className="text-rose-700 dark:text-rose-400">
                                    −{formatPrice(cancelQuote.cancellationFeeCents, cancelQuote.currency)}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-1.5 font-semibold text-teal-800 dark:border-slate-700 dark:text-teal-400">
                                  <span className="font-sans">Refund to {cancelQuote.cardBrand} ···· {cancelQuote.cardLast4}</span>
                                  <span>{formatPrice(cancelQuote.refundAmountCents, cancelQuote.currency)}</span>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-sans text-slate-600 dark:text-slate-400">
                                    Amount paid (yearly)
                                  </span>
                                  <span>{formatPrice(cancelQuote.paidAmountCents, cancelQuote.currency)}</span>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-sans text-slate-600 dark:text-slate-400">
                                    Elapsed / remaining months
                                  </span>
                                  <span>
                                    {cancelQuote.elapsedMonths} used · {cancelQuote.remainingMonths} remaining
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-sans text-slate-600 dark:text-slate-400">
                                    {cancelQuote.remainingMonths}-month refund (rounded)
                                  </span>
                                  <span>{formatPrice(cancelQuote.grossRefundCents, cancelQuote.currency)}</span>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-sans text-slate-600 dark:text-slate-400">
                                    Less 10% cancellation charge
                                  </span>
                                  <span className="text-rose-700 dark:text-rose-400">
                                    −{formatPrice(cancelQuote.cancellationFeeCents, cancelQuote.currency)}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-1.5 font-semibold text-teal-800 dark:border-slate-700 dark:text-teal-400">
                                  <span className="font-sans">Refund to {cancelQuote.cardBrand} ···· {cancelQuote.cardLast4}</span>
                                  <span>{formatPrice(cancelQuote.refundAmountCents, cancelQuote.currency)}</span>
                                </div>
                              </>
                            )}
                          </div>
                        ) : null}

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            disabled={cancelling}
                            onClick={() => setCancelWarningOpen(false)}
                            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            Keep plan
                          </button>
                          <button
                            type="button"
                            disabled={cancelling || loadingQuote}
                            onClick={() => void handleCancelSubscription()}
                            className="inline-flex items-center gap-1.5 rounded-md bg-rose-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-800 disabled:opacity-50 dark:bg-rose-600 dark:hover:bg-rose-500"
                          >
                            {cancelling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            {cancelling ? 'Cancelling…' : 'Confirm cancel & refund'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {payments.length > 0 && (
                  <div className="mt-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                    <p className="mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Recent payments
                    </p>
                    <div className="space-y-1">
                      {payments.slice(0, 4).map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300"
                        >
                          <span className="capitalize">
                            {new Date(p.createdAt).toLocaleDateString()} · {p.plan} · {p.cardBrand} ···· {p.cardLast4}
                          </span>
                          <span
                            className={`font-mono tabular-nums ${
                              p.status === 'refunded'
                                ? 'text-amber-700 dark:text-amber-400'
                                : p.status === 'failed'
                                ? 'text-rose-700 dark:text-rose-400'
                                : ''
                            }`}
                          >
                            {p.status === 'refunded' ? '−' : ''}
                            {formatPrice(p.amountCents, p.currency)} · {p.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-display-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Display Name
                  </label>
                  <input
                    id="profile-display-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                {isStaff && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="profile-bio"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Bio <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <textarea
                      id="profile-bio"
                      rows={3}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Share a short bio about yourself or your writing..."
                      className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {saving ? 'Saving…' : 'Save Profile'}
                  </button>
                </div>
              </form>
            </div>
          ) : tab === 'library' ? (
            <div className="space-y-6" data-testid="account-library-panel">
              {/* Bookshelves */}
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Bookshelves
                  </h3>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'want_to_read', label: 'Want to Read' },
                        { id: 'reading', label: 'Reading' },
                        { id: 'favorites', label: 'Favorites' },
                      ] as Array<{ id: BookshelfType; label: string }>
                    ).map((s) => {
                      const cnt = bookshelves.filter((e) => e.shelf === s.id).length;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setShelfFilter(s.id)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                            shelfFilter === s.id
                              ? 'bg-teal-800 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {s.label} ({cnt})
                        </button>
                      );
                    })}
                  </div>
                </div>
                {bookshelves.filter((e) => e.shelf === shelfFilter).length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500 dark:border-slate-800">
                    No stories on this shelf yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {bookshelves
                      .filter((e) => e.shelf === shelfFilter)
                      .map((entry) => (
                        <div
                          key={entry.storyId}
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0E1319]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenStory(entry.storyId);
                            }}
                            className="min-w-0 text-left cursor-pointer"
                          >
                            <p className="truncate font-display text-sm font-semibold text-slate-900 hover:text-teal-700 dark:text-slate-100">
                              {entry.storyTitle}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {entry.authorName || 'Unknown'} · {entry.language}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveFromShelf(entry.storyId)}
                            aria-label={`Remove ${entry.storyTitle} from shelf`}
                            className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Bookmarks */}
              <div>
                <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <Bookmark className="h-3.5 w-3.5 text-teal-700" />
                  Bookmarks ({bookmarks.length})
                </h3>
                {bookmarks.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500 dark:border-slate-800">
                    No bookmarks saved yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {bookmarks.map((bm) => (
                      <div
                        key={bm.id}
                        className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0E1319]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenStory(bm.storyId, bm.chapterId);
                          }}
                          className="min-w-0 text-left cursor-pointer"
                        >
                          <p className="truncate text-xs font-semibold text-slate-900 hover:text-teal-700 dark:text-slate-100">
                            {bm.storyTitle} · Ch {bm.chapterOrder}: {bm.chapterTitle}
                          </p>
                          {bm.snippet && (
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                              {bm.snippet}
                            </p>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBookmark(bm.id)}
                          aria-label="Delete bookmark"
                          className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Highlights */}
              <div>
                <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <Highlighter className="h-3.5 w-3.5 text-amber-600" />
                  Highlights ({highlights.length})
                </h3>
                {highlights.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500 dark:border-slate-800">
                    No highlights saved yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {highlights.map((hl) => {
                      const tint =
                        hl.color === 'amber'
                          ? 'border-l-amber-400'
                          : hl.color === 'teal'
                          ? 'border-l-teal-400'
                          : hl.color === 'rose'
                          ? 'border-l-rose-400'
                          : 'border-l-sky-400';
                      return (
                        <div
                          key={hl.id}
                          className={`flex items-start justify-between gap-3 rounded-lg border border-slate-200 border-l-4 ${tint} bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0E1319]`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenStory(hl.storyId, hl.chapterId);
                            }}
                            className="min-w-0 text-left cursor-pointer"
                          >
                            <p className="text-xs text-slate-800 dark:text-slate-200">
                              “{hl.text}”
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500">
                              {hl.storyTitle} · Ch {hl.chapterOrder}
                              {hl.note ? ` — ${hl.note}` : ''}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteHighlight(hl.id)}
                            aria-label="Delete highlight"
                            className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'stats' ? (
            <div className="space-y-6" data-testid="account-stats-panel">
              {error && (
                <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}
              {savedNotice && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {savedNotice}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                  <p className="font-mono text-lg font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                    {readingStats?.currentStreak ?? 0}d
                  </p>
                  <p className="text-[11px] text-slate-500">Current streak</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                  <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                    {readingStats?.longestStreak ?? 0}d
                  </p>
                  <p className="text-[11px] text-slate-500">Longest streak</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                  <p className="font-mono text-lg font-semibold tabular-nums text-teal-800 dark:text-teal-300">
                    {readingStats?.monthlyChaptersRead ?? 0} / {readingStats?.monthlyGoal ?? 10}
                  </p>
                  <p className="text-[11px] text-slate-500">This month</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                  <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                    {(readingStats?.totalWordsRead ?? 0).toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-500">Words read</p>
                </div>
              </div>

              {/* Monthly goal progress bar & editor */}
              <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0E1319]">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    Monthly reading goal
                  </span>
                  <span className="font-mono text-slate-500">
                    {Math.min(
                      100,
                      Math.round(
                        ((readingStats?.monthlyChaptersRead ?? 0) /
                          Math.max(1, readingStats?.monthlyGoal ?? 10)) *
                          100
                      )
                    )}
                    %
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-teal-700 transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          ((readingStats?.monthlyChaptersRead ?? 0) /
                            Math.max(1, readingStats?.monthlyGoal ?? 10)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>

                <form onSubmit={handleSaveGoal} className="mt-4 flex flex-wrap items-end gap-2">
                  <div>
                    <label
                      htmlFor="monthly-goal-input"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Chapters per month
                    </label>
                    <input
                      id="monthly-goal-input"
                      type="number"
                      min={1}
                      max={300}
                      value={goalInput}
                      onChange={(e) => setGoalInput(e.target.value)}
                      className="mt-1 w-28 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingGoal}
                    className="rounded-md bg-teal-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-900 disabled:opacity-50 cursor-pointer"
                  >
                    {savingGoal ? 'Saving…' : 'Save goal'}
                  </button>
                </form>
              </div>

              {/* Top genres & languages */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0E1319]">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Top Genres
                  </h4>
                  {!readingStats || readingStats.topGenres.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-400">Read chapters to see trends.</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5 text-xs">
                      {readingStats.topGenres.map((g) => (
                        <li key={g.label} className="flex justify-between text-slate-700 dark:text-slate-300">
                          <span>{g.label}</span>
                          <span className="font-mono text-slate-500">{g.count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0E1319]">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Top Languages
                  </h4>
                  {!readingStats || readingStats.topLanguages.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-400">Read chapters to see trends.</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5 text-xs">
                      {readingStats.topLanguages.map((l) => (
                        <li key={l.label} className="flex justify-between text-slate-700 dark:text-slate-300">
                          <span>{l.label}</span>
                          <span className="font-mono text-slate-500">{l.count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {!summary || summary.stories.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No stories created yet.
                </p>
              ) : (
                summary.stories.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenStory(st.id);
                    }}
                    className="flex w-full items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-700/50 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0E1319] dark:hover:border-teal-500/50 dark:hover:bg-slate-800/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {st.title}
                      </p>
                      <p className="mt-0.5 text-[11px] capitalize text-slate-500 dark:text-slate-400">
                        {st.accessTier} · {st.isPublished ? 'Published' : 'Draft'} · {st.chapterCount} ch · {st.totalWords.toLocaleString()} words
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1" title="Unique views">
                        <Eye className="h-3.5 w-3.5 text-slate-400" />
                        {st.viewCount ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Likes">
                        <ThumbsUp className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                        {st.likeCount ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Dislikes">
                        <ThumbsDown className="h-3.5 w-3.5 text-slate-400" />
                        {st.dislikeCount ?? 0}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
