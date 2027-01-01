import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Crown,
  ExternalLink,
  EyeOff,
  Flag,
  LayoutDashboard,
  Loader2,
  RefreshCw,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  Ticket,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import { AdminLogsTab } from './admin/AdminLogsTab';
import { AdminModerationTab } from './admin/AdminModerationTab';
import { AdminPromosTab } from './admin/AdminPromosTab';
import { AdminSettingsTab } from './admin/AdminSettingsTab';
import { ConfirmDialog } from './ConfirmDialog';
import { formatPrice } from '../types';
import type {
  AccessTier,
  AdminOverview,
  AdminStoryRecord,
  AdminTab,
  AdminUserRecord,
  AuthUser,
  BillingPlans,
  PaginatedResult,
  SiteConfig,
  StoryStatus,
  SubscriptionPayment,
  UserRole,
} from '../types';

interface AdminDashboardProps {
  currentUser: AuthUser;
  activeTab?: AdminTab;
  onTabChange?: (tab: AdminTab) => void;
  onOpenStory: (storyId: string) => void;
  onPlansUpdated: (plans: BillingPlans) => void;
  onSiteConfigUpdated?: (config: SiteConfig) => void;
  onStoriesChanged: () => void;
  onToast: (message: string) => void;
}

const CURRENCIES = ['USD', 'INR', 'EUR', 'GBP'] as const;
const PAGE_SIZES = [10, 20, 50] as const;

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatStatusLabel(status: StoryStatus): string {
  if (status === 'published') return 'Published';
  if (status === 'inactive') return 'Inactive';
  return 'Draft';
}

function statusTone(status: StoryStatus): string {
  if (status === 'published') return 'text-teal-800 dark:text-teal-400';
  if (status === 'inactive') return 'text-rose-700 dark:text-rose-400';
  return 'text-amber-700 dark:text-amber-400';
}

function tierTone(tier: AccessTier): string {
  if (tier === 'premium') return 'text-amber-700 dark:text-amber-400';
  if (tier === 'freemium') return 'text-teal-800 dark:text-teal-400';
  return 'text-slate-600 dark:text-slate-400';
}

export function AdminDashboard({
  currentUser,
  activeTab,
  onTabChange,
  onOpenStory,
  onPlansUpdated,
  onSiteConfigUpdated,
  onStoriesChanged,
  onToast,
}: AdminDashboardProps) {
  const [internalTab, setInternalTab] = useState<AdminTab>(activeTab ?? 'overview');
  const tab = activeTab ?? internalTab;
  const setTab = (next: AdminTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [openReportsCount, setOpenReportsCount] = useState<number>(0);
  const [refreshToken, setRefreshToken] = useState<number>(0);

  const loadOpenReportsCount = useCallback(async () => {
    try {
      const res = await api.getAdminOpenReportsCount();
      setOpenReportsCount(res.openCount);
    } catch {
      // non-fatal badge lookup
    }
  }, []);

  useEffect(() => {
    void loadOpenReportsCount();
  }, [loadOpenReportsCount]);

  // Overview state
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [recentPayments, setRecentPayments] = useState<SubscriptionPayment[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);

  // Stories state
  const [storySearch, setStorySearch] = useState('');
  const [storyStatus, setStoryStatus] = useState('');
  const [storyTier, setStoryTier] = useState('');
  const [storyPage, setStoryPage] = useState(1);
  const [storyPageSize, setStoryPageSize] = useState<number>(10);
  const [storiesResult, setStoriesResult] = useState<PaginatedResult<AdminStoryRecord> | null>(null);
  const [loadingStories, setLoadingStories] = useState(false);
  const [busyStoryId, setBusyStoryId] = useState<string | null>(null);
  const [deleteStoryTarget, setDeleteStoryTarget] = useState<AdminStoryRecord | null>(null);
  const [deletingStory, setDeletingStory] = useState(false);
  const [publishDraftConfirm, setPublishDraftConfirm] = useState<{
    story: AdminStoryRecord;
    draftChapterCount: number;
    blankChapterCount: number;
  } | null>(null);
  const [publishingDrafts, setPublishingDrafts] = useState(false);

  // Users state
  const [userSearch, setUserSearch] = useState('');
  const [userRole, setUserRole] = useState('');
  const [userStatus, setUserStatus] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [userPageSize, setUserPageSize] = useState<number>(10);
  const [usersResult, setUsersResult] = useState<PaginatedResult<AdminUserRecord> | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [blockTarget, setBlockTarget] = useState<AdminUserRecord | null>(null);
  const [blockReason, setBlockReason] = useState('');
  const [blockingUser, setBlockingUser] = useState(false);

  // Pricing state
  const [monthlyInput, setMonthlyInput] = useState('19.99');
  const [yearlyInput, setYearlyInput] = useState('199.99');
  const [currencyInput, setCurrencyInput] = useState('USD');
  const [billingEnabledInput, setBillingEnabledInput] = useState(true);
  const [loadingPricing, setLoadingPricing] = useState(false);
  const [savingPricing, setSavingPricing] = useState(false);
  const [pricingError, setPricingError] = useState<string | null>(null);

  // Payments state
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentPageSize, setPaymentPageSize] = useState<number>(10);
  const [paymentsResult, setPaymentsResult] = useState<PaginatedResult<SubscriptionPayment> | null>(null);
  const [loadingPayments, setLoadingPayments] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setBannerError(null);
    try {
      const [ovRes, payRes] = await Promise.all([
        api.getAdminOverview(),
        api.getAdminPayments({ page: 1, pageSize: 5 }),
      ]);
      setOverview(ovRes.overview);
      setRecentPayments(payRes.items);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const loadStories = useCallback(async () => {
    setLoadingStories(true);
    setBannerError(null);
    try {
      const res = await api.getAdminStories({
        search: storySearch.trim() || undefined,
        status: storyStatus || undefined,
        accessTier: storyTier || undefined,
        page: storyPage,
        pageSize: storyPageSize,
      });
      setStoriesResult(res);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load stories.');
    } finally {
      setLoadingStories(false);
    }
  }, [storySearch, storyStatus, storyTier, storyPage, storyPageSize]);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    setBannerError(null);
    try {
      const res = await api.getAdminUsers({
        search: userSearch.trim() || undefined,
        role: userRole || undefined,
        status: userStatus || undefined,
        page: userPage,
        pageSize: userPageSize,
      });
      setUsersResult(res);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoadingUsers(false);
    }
  }, [userSearch, userRole, userStatus, userPage, userPageSize]);

  const loadPricing = useCallback(async () => {
    setLoadingPricing(true);
    setPricingError(null);
    try {
      const { plans } = await api.getAdminPricing();
      setMonthlyInput((plans.monthlyPriceCents / 100).toFixed(2));
      setYearlyInput((plans.yearlyPriceCents / 100).toFixed(2));
      setCurrencyInput(plans.currency || 'USD');
      setBillingEnabledInput(plans.billingEnabled);
    } catch (err) {
      setPricingError(err instanceof Error ? err.message : 'Unable to load pricing settings.');
    } finally {
      setLoadingPricing(false);
    }
  }, []);

  const loadPayments = useCallback(async () => {
    setLoadingPayments(true);
    setBannerError(null);
    try {
      const res = await api.getAdminPayments({
        page: paymentPage,
        pageSize: paymentPageSize,
      });
      setPaymentsResult(res);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load payment history.');
    } finally {
      setLoadingPayments(false);
    }
  }, [paymentPage, paymentPageSize]);

  useEffect(() => {
    if (tab === 'overview') void loadOverview();
    if (tab === 'pricing') void loadPricing();
  }, [tab, loadOverview, loadPricing]);

  useEffect(() => {
    if (tab !== 'stories') return;
    const timer = window.setTimeout(() => {
      void loadStories();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [tab, loadStories]);

  useEffect(() => {
    if (tab !== 'users') return;
    const timer = window.setTimeout(() => {
      void loadUsers();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [tab, loadUsers]);

  useEffect(() => {
    if (tab === 'payments') void loadPayments();
  }, [tab, loadPayments]);

  const handleStoryStatusChange = async (
    story: AdminStoryRecord,
    nextStatus: StoryStatus,
    publishDraftChapters = false
  ) => {
    setBusyStoryId(story.id);
    setBannerError(null);
    try {
      await api.updateStory(story.id, {
        status: nextStatus,
        isPublished: nextStatus === 'published',
        ...(publishDraftChapters ? { publishDraftChapters: true } : {}),
      });
      const label =
        nextStatus === 'published'
          ? `Published "${story.title}".`
          : nextStatus === 'inactive'
          ? `Deactivated "${story.title}".`
          : `Moved "${story.title}" to Draft.`;
      onToast(label);
      setPublishDraftConfirm(null);
      onStoriesChanged();
      await loadStories();
      if (overview) void loadOverview();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ONLY_DRAFT_CHAPTERS') {
        const details = err.details as { draftChapterCount?: number; blankChapterCount?: number } | undefined;
        setPublishDraftConfirm({
          story,
          draftChapterCount: Math.max(1, Number(details?.draftChapterCount ?? 1)),
          blankChapterCount: Number(details?.blankChapterCount ?? 0),
        });
        return;
      }
      setBannerError(err instanceof Error ? err.message : 'Unable to update story status.');
    } finally {
      setBusyStoryId(null);
    }
  };

  const handleConfirmPublishDrafts = async () => {
    if (!publishDraftConfirm) return;
    setPublishingDrafts(true);
    try {
      await handleStoryStatusChange(publishDraftConfirm.story, 'published', true);
    } finally {
      setPublishingDrafts(false);
    }
  };

  const handleStoryTierChange = async (story: AdminStoryRecord, nextTier: AccessTier) => {
    setBusyStoryId(story.id);
    setBannerError(null);
    try {
      await api.updateStory(story.id, { accessTier: nextTier });
      onToast(`Updated "${story.title}" to ${nextTier}.`);
      onStoriesChanged();
      await loadStories();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update story access tier.');
    } finally {
      setBusyStoryId(null);
    }
  };

  const handleConfirmDeleteStory = async () => {
    if (!deleteStoryTarget) return;
    setDeletingStory(true);
    setBannerError(null);
    try {
      await api.deleteStory(deleteStoryTarget.id);
      onToast(`Deleted "${deleteStoryTarget.title}".`);
      setDeleteStoryTarget(null);
      onStoriesChanged();
      await loadStories();
      if (overview) void loadOverview();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to delete story.');
      setDeleteStoryTarget(null);
    } finally {
      setDeletingStory(false);
    }
  };

  const handleUpdateUser = async (
    target: AdminUserRecord,
    payload: {
      isBlocked?: boolean;
      blockedReason?: string;
      role?: UserRole;
      subscriptionAction?: 'grant_monthly' | 'grant_yearly' | 'revoke';
    },
    successMsg: string
  ) => {
    setBusyUserId(target.id);
    setBannerError(null);
    try {
      await api.updateAdminUser(target.id, payload);
      onToast(successMsg);
      await loadUsers();
      if (overview) void loadOverview();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update user.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmBlock = async () => {
    if (!blockTarget) return;
    setBlockingUser(true);
    try {
      await handleUpdateUser(
        blockTarget,
        { isBlocked: true, blockedReason: blockReason.trim() || undefined },
        `Blocked ${blockTarget.displayName || blockTarget.email || blockTarget.username || 'user'}.`
      );
      setBlockTarget(null);
      setBlockReason('');
    } finally {
      setBlockingUser(false);
    }
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    setPricingError(null);

    const monthlyFloat = Number(monthlyInput);
    const yearlyFloat = Number(yearlyInput);
    if (!Number.isFinite(monthlyFloat) || monthlyFloat < 0.5 || monthlyFloat > 9999) {
      setPricingError('Monthly price must be between 0.50 and 9999.00.');
      return;
    }
    if (!Number.isFinite(yearlyFloat) || yearlyFloat < 0.5 || yearlyFloat > 99999) {
      setPricingError('Yearly price must be between 0.50 and 99999.00.');
      return;
    }
    const monthlyPriceCents = Math.round(monthlyFloat * 100);
    const yearlyPriceCents = Math.round(yearlyFloat * 100);
    if (yearlyPriceCents < monthlyPriceCents) {
      setPricingError('Yearly price must be equal to or higher than the monthly price.');
      return;
    }

    setSavingPricing(true);
    try {
      const { plans } = await api.updateAdminPricing({
        monthlyPriceCents,
        yearlyPriceCents,
        currency: currencyInput,
        billingEnabled: billingEnabledInput,
      });
      setMonthlyInput((plans.monthlyPriceCents / 100).toFixed(2));
      setYearlyInput((plans.yearlyPriceCents / 100).toFixed(2));
      setCurrencyInput(plans.currency);
      setBillingEnabledInput(plans.billingEnabled);
      onPlansUpdated(plans);
      onToast('Premium subscription pricing updated.');
      if (overview) void loadOverview();
    } catch (err) {
      setPricingError(err instanceof Error ? err.message : 'Unable to save pricing.');
    } finally {
      setSavingPricing(false);
    }
  };

  const refreshActiveTab = () => {
    setRefreshToken((n) => n + 1);
    void loadOpenReportsCount();
    if (tab === 'overview') void loadOverview();
    if (tab === 'stories') void loadStories();
    if (tab === 'users') void loadUsers();
    if (tab === 'pricing') void loadPricing();
    if (tab === 'payments') void loadPayments();
  };

  const parsedMonthlyCents = Math.max(0, Math.round((Number(monthlyInput) || 0) * 100));
  const parsedYearlyCents = Math.max(0, Math.round((Number(yearlyInput) || 0) * 100));
  const annualBaseline = parsedMonthlyCents * 12;
  const savingsPercent =
    annualBaseline > 0 && parsedYearlyCents < annualBaseline
      ? Math.round(((annualBaseline - parsedYearlyCents) / annualBaseline) * 100)
      : 0;

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'stories', label: 'Stories', icon: BookOpen },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'moderation', label: 'Moderation', icon: Flag, badge: openReportsCount },
    { id: 'pricing', label: 'Pricing', icon: Tag },
    { id: 'promos', label: 'Promos', icon: Ticket },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'logs', label: 'Logs', icon: ScrollText },
  ];

  const renderPagination = (
    page: number,
    totalPages: number,
    total: number,
    pageSize: number,
    onPageChange: (next: number) => void,
    onPageSizeChange: (next: number) => void
  ) => {
    const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
    const end = Math.min(total, page * pageSize);
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
        <div className="flex items-center gap-3">
          <span className="font-mono tabular-nums">
            Showing {start}–{end} of {total}
          </span>
          <label className="inline-flex items-center gap-1.5">
            <span>Rows</span>
            <select
              value={pageSize}
              onChange={(e) => {
                onPageSizeChange(Number(e.target.value));
                onPageChange(1);
              }}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>
          <span className="px-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">
            {page} / {Math.max(1, totalPages)}
          </span>
          <button
            type="button"
            disabled={page >= Math.max(1, totalPages)}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-6 lg:py-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-800 dark:text-teal-400">
            Administration
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900 lg:text-3xl dark:text-slate-50">
            Platform Control Console
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage stories, reader access, subscriptions, and pricing from one place.
          </p>
        </div>

        <button
          type="button"
          onClick={refreshActiveTab}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* Inline error */}
      {bannerError && (
        <div
          role="alert"
          className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            aria-label="Dismiss error"
            className="rounded p-1 hover:bg-rose-100 dark:hover:bg-rose-900/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Single-page workspace container */}
      <div className="mt-6 flex flex-col gap-6 lg:flex-row">
        {/* Left Navigation */}
        <aside className="lg:w-52 lg:shrink-0">
          <nav
            aria-label="Admin sections"
            className="flex flex-wrap gap-1 lg:flex-col"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center justify-between gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-teal-800 text-white dark:bg-teal-600 dark:text-white'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      data-testid={`admin-nav-badge-${item.id}`}
                      className={`inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-500/20 text-amber-800 dark:bg-amber-400/20 dark:text-amber-300'
                      }`}
                    >
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-6 hidden border-t border-slate-200 pt-4 text-xs text-slate-500 lg:block dark:border-slate-800 dark:text-slate-400">
            <p className="font-medium text-slate-700 dark:text-slate-200">
              {currentUser.displayName || currentUser.username || 'Administrator'}
            </p>
            <p className="mt-0.5 capitalize">{currentUser.role}</p>
          </div>
        </aside>

        {/* Main Panel */}
        <section className="min-w-0 flex-1">
          {/* OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              {loadingOverview && !overview ? (
                <div className="flex items-center justify-center rounded-lg border border-slate-200 bg-white py-20 text-sm text-slate-500 dark:border-slate-800 dark:bg-[#11161D] dark:text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading platform overview…
                </div>
              ) : overview ? (
                <>
                  {/* Flat single-elevation stat row */}
                  <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#11161D]">
                    <div className="p-5">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Total Users
                      </p>
                      <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {overview.totalUsers.toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {overview.blockedUsers} blocked
                      </p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Active Subscribers
                      </p>
                      <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {overview.activeSubscribers.toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {formatPrice(overview.plans.monthlyPriceCents, overview.plans.currency)} / mo
                        {' · '}
                        {formatPrice(overview.plans.yearlyPriceCents, overview.plans.currency)} / yr
                      </p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Published Stories
                      </p>
                      <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {overview.publishedStories.toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {overview.draftStories} draft · {overview.inactiveStories} inactive
                      </p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Checkout Revenue
                      </p>
                      <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {formatPrice(overview.totalRevenueCents, overview.plans.currency)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {overview.succeededPayments} succeeded payments
                      </p>
                    </div>
                  </div>

                  {/* Catalog breakdown + Quick actions */}
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                    <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-[#11161D]">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                          Catalog Access Breakdown
                        </h2>
                        <button
                          type="button"
                          onClick={() => setTab('stories')}
                          className="text-xs font-medium text-teal-800 hover:underline dark:text-teal-400"
                        >
                          Manage all stories
                        </button>
                      </div>
                      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                        <div>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">Total Stories</dt>
                          <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                            {overview.totalStories}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">Free</dt>
                          <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                            {overview.freeStories}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">Freemium</dt>
                          <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-teal-800 dark:text-teal-400">
                            {overview.freemiumStories}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">Premium</dt>
                          <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                            {overview.premiumStories}
                          </dd>
                        </div>
                      </dl>
                      <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        Total chapters across catalog:{' '}
                        <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                          {overview.totalChapters}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#11161D]">
                      <div>
                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                          Quick Actions
                        </h2>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Premium billing is currently{' '}
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {overview.plans.billingEnabled ? 'enabled' : 'paused'}
                          </span>{' '}
                        </p>
                      </div>
                      <div className="mt-4 space-y-2">
                        <button
                          type="button"
                          onClick={() => setTab('users')}
                          className="flex w-full items-center justify-between rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Manage user access
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setTab('pricing')}
                          className="flex w-full items-center justify-between rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Configure subscription pricing
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Recent Payments */}
                  <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161D]">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                        Recent Payments
                      </h2>
                      <button
                        type="button"
                        onClick={() => setTab('payments')}
                        className="text-xs font-medium text-teal-800 hover:underline dark:text-teal-400"
                      >
                        View all
                      </button>
                    </div>
                    {recentPayments.length === 0 ? (
                      <p className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                        No subscription payments recorded yet.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-[#0D1218] dark:text-slate-400">
                            <tr>
                              <th className="px-5 py-2.5">Date</th>
                              <th className="px-4 py-2.5">Reader</th>
                              <th className="px-4 py-2.5">Plan</th>
                              <th className="px-4 py-2.5">Card</th>
                              <th className="px-4 py-2.5">Status</th>
                              <th className="px-5 py-2.5 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {recentPayments.map((payment) => (
                              <tr key={payment.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                                <td className="px-5 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                  {formatShortDate(payment.createdAt)}
                                </td>
                                <td className="px-4 py-3 text-slate-800 dark:text-slate-200">
                                  {payment.userDisplayName || payment.userEmail || payment.userId}
                                </td>
                                <td className="px-4 py-3 capitalize text-slate-700 dark:text-slate-300">
                                  {payment.plan}
                                </td>
                                <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                  {payment.cardBrand} ···· {payment.cardLast4}
                                </td>
                                <td
                                  className={`px-4 py-3 font-medium capitalize ${
                                    payment.status === 'succeeded'
                                      ? 'text-teal-800 dark:text-teal-400'
                                      : payment.status === 'refunded'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-rose-700 dark:text-rose-400'
                                  }`}
                                >
                                  {payment.status}
                                </td>
                                <td className="px-5 py-3 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                  {payment.status === 'refunded' ? '−' : ''}
                                  {formatPrice(payment.amountCents, payment.currency)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          )}

          {/* STORIES */}
          {tab === 'stories' && (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161D]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
                <div className="relative min-w-[220px] flex-1 max-w-sm">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={storySearch}
                    onChange={(e) => {
                      setStorySearch(e.target.value);
                      setStoryPage(1);
                    }}
                    placeholder="Search title, author, genre…"
                    className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-teal-400"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter stories by status"
                    value={storyStatus}
                    onChange={(e) => {
                      setStoryStatus(e.target.value);
                      setStoryPage(1);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="">All statuses</option>
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="inactive">Inactive</option>
                  </select>
                  <select
                    aria-label="Filter stories by access tier"
                    value={storyTier}
                    onChange={(e) => {
                      setStoryTier(e.target.value);
                      setStoryPage(1);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="">All tiers</option>
                    <option value="free">Free</option>
                    <option value="freemium">Freemium</option>
                    <option value="premium">Premium</option>
                  </select>
                </div>
              </div>

              {loadingStories && !storiesResult ? (
                <div className="flex items-center justify-center py-16 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading stories…
                </div>
              ) : !storiesResult || storiesResult.items.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
                  No stories match your current filters.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-[#0D1218] dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-2.5">Story</th>
                          <th className="px-4 py-2.5">Chapters</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">Access Tier</th>
                          <th className="px-4 py-2.5">Updated</th>
                          <th className="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {storiesResult.items.map((story) => {
                          const isBusy = busyStoryId === story.id;
                          return (
                            <tr
                              key={story.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                            >
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() => onOpenStory(story.id)}
                                  className="inline-flex items-center gap-1.5 text-left font-medium text-slate-900 hover:text-teal-800 dark:text-slate-100 dark:hover:text-teal-400"
                                >
                                  <span>{story.title}</span>
                                  <ExternalLink className="h-3 w-3 shrink-0 opacity-50" />
                                </button>
                                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {[
                                    story.authorName || story.ownerDisplayName || story.ownerUsername || 'Unassigned',
                                    story.genre,
                                    `${story.totalWords.toLocaleString()} words`,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              </td>
                              <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {story.publishedChapterCount} / {story.chapterCount} pub
                              </td>
                              <td className={`px-4 py-3 font-medium whitespace-nowrap ${statusTone(story.status)}`}>
                                {formatStatusLabel(story.status)}
                              </td>
                              <td className="px-4 py-3">
                                <select
                                  aria-label={`Access tier for ${story.title}`}
                                  value={story.accessTier}
                                  disabled={isBusy}
                                  onChange={(e) =>
                                    void handleStoryTierChange(story, e.target.value as AccessTier)
                                  }
                                  className={`rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 ${tierTone(
                                    story.accessTier
                                  )}`}
                                >
                                  <option value="free">Free</option>
                                  <option value="freemium">Freemium</option>
                                  <option value="premium">Premium</option>
                                </select>
                              </td>
                              <td className="px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {formatShortDate(story.updatedAt)}
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {story.status !== 'published' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleStoryStatusChange(story, 'published')}
                                      className="rounded-md border border-teal-700/40 px-2.5 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50 dark:border-teal-500/40 dark:text-teal-300 dark:hover:bg-teal-950/40"
                                    >
                                      {story.status === 'inactive' ? 'Reactivate' : 'Publish'}
                                    </button>
                                  )}
                                  {story.status === 'published' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleStoryStatusChange(story, 'draft')}
                                      className="rounded-md border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                                    >
                                      Draft
                                    </button>
                                  )}
                                  {story.status !== 'inactive' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleStoryStatusChange(story, 'inactive')}
                                      title="Deactivate story (hide from readers)"
                                      className="inline-flex items-center gap-1 rounded-md border border-amber-600/35 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-50 disabled:opacity-50 dark:border-amber-500/40 dark:text-amber-300 dark:hover:bg-amber-950/40"
                                    >
                                      <EyeOff className="h-3 w-3" />
                                      Deactivate
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setDeleteStoryTarget(story)}
                                    aria-label={`Delete ${story.title}`}
                                    title="Delete story"
                                    className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination(
                    storiesResult.page,
                    storiesResult.totalPages,
                    storiesResult.total,
                    storyPageSize,
                    setStoryPage,
                    setStoryPageSize
                  )}
                </>
              )}
            </div>
          )}

          {/* USERS */}
          {tab === 'users' && (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161D]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
                <div className="relative min-w-[220px] flex-1 max-w-sm">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => {
                      setUserSearch(e.target.value);
                      setUserPage(1);
                    }}
                    placeholder="Search email, name, username…"
                    className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-teal-400"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter users by role"
                    value={userRole}
                    onChange={(e) => {
                      setUserRole(e.target.value);
                      setUserPage(1);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="">All roles</option>
                    <option value="admin">Admin</option>
                    <option value="writer">Writer</option>
                    <option value="reader">Reader</option>
                  </select>
                  <select
                    aria-label="Filter users by status"
                    value={userStatus}
                    onChange={(e) => {
                      setUserStatus(e.target.value);
                      setUserPage(1);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="">All statuses</option>
                    <option value="active">Active</option>
                    <option value="blocked">Blocked</option>
                    <option value="subscribed">Subscribed</option>
                  </select>
                </div>
              </div>

              {loadingUsers && !usersResult ? (
                <div className="flex items-center justify-center py-16 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading users…
                </div>
              ) : !usersResult || usersResult.items.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
                  No users match your current filters.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-[#0D1218] dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-2.5">Account</th>
                          <th className="px-4 py-2.5">Role</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">Membership</th>
                          <th className="px-4 py-2.5 text-right">Paid</th>
                          <th className="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {usersResult.items.map((u) => {
                          const isSelf = u.id === currentUser.id;
                          const isBusy = busyUserId === u.id;
                          const label = u.displayName || u.username || u.email || u.id;
                          return (
                            <tr
                              key={u.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                            >
                              <td className="px-4 py-3">
                                <p className="font-medium text-slate-900 dark:text-slate-100">
                                  {label}
                                  {isSelf && (
                                    <span className="ml-1.5 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                      (you)
                                    </span>
                                  )}
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {[
                                    u.email,
                                    u.username ? `@${u.username}` : null,
                                    u.storyCount > 0 ? `${u.storyCount} stories` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              </td>
                              <td className="px-4 py-3">
                                <select
                                  aria-label={`Role for ${label}`}
                                  value={u.role}
                                  disabled={isSelf || isBusy}
                                  onChange={(e) =>
                                    void handleUpdateUser(
                                      u,
                                      { role: e.target.value as UserRole },
                                      `Updated ${label}'s role to ${e.target.value}.`
                                    )
                                  }
                                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs capitalize text-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                >
                                  <option value="reader">Reader</option>
                                  <option value="writer">Writer</option>
                                  <option value="admin">Admin</option>
                                </select>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span
                                  className={`font-medium ${
                                    u.isBlocked
                                      ? 'text-rose-700 dark:text-rose-400'
                                      : 'text-teal-800 dark:text-teal-400'
                                  }`}
                                >
                                  {u.isBlocked ? 'Blocked' : 'Active'}
                                </span>
                                {u.isBlocked && u.blockedReason && (
                                  <p className="mt-0.5 max-w-[160px] truncate text-[11px] text-slate-500 dark:text-slate-400" title={u.blockedReason}>
                                    {u.blockedReason}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                {u.hasActivePremium ? (
                                  <div>
                                    <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                      <Crown className="h-3 w-3" />
                                      Premium ({u.subscriptionTier || 'active'})
                                    </span>
                                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                                      {u.subscriptionStatus === 'cancelled' ? 'Ends ' : 'Renews '}
                                      {formatShortDate(u.subscriptionExpiresAt)}
                                    </p>
                                  </div>
                                ) : (
                                  <span className="text-slate-500 dark:text-slate-400">Standard</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {formatPrice(u.totalPaidCents, overview?.plans.currency || currencyInput)}
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <select
                                    aria-label={`Subscription action for ${label}`}
                                    defaultValue=""
                                    disabled={isBusy}
                                    onChange={(e) => {
                                      const action = e.target.value as
                                        | ''
                                        | 'grant_monthly'
                                        | 'grant_yearly'
                                        | 'revoke';
                                      e.target.value = '';
                                      if (!action) return;
                                      const msg =
                                        action === 'grant_monthly'
                                          ? `Granted 1 month of Premium to ${label}.`
                                          : action === 'grant_yearly'
                                          ? `Granted 1 year of Premium to ${label}.`
                                          : `Revoked Premium access for ${label}.`;
                                      void handleUpdateUser(
                                        u,
                                        { subscriptionAction: action },
                                        msg
                                      );
                                    }}
                                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                  >
                                    <option value="">Gift / Plan…</option>
                                    <option value="grant_monthly">Gift 1 Month Premium</option>
                                    <option value="grant_yearly">Gift 1 Year Premium</option>
                                    {u.hasActivePremium && (
                                      <option value="revoke">Revoke Premium</option>
                                    )}
                                  </select>

                                  {u.isBlocked ? (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        void handleUpdateUser(
                                          u,
                                          { isBlocked: false },
                                          `Unblocked ${label}.`
                                        )
                                      }
                                      className="inline-flex items-center gap-1 rounded-md border border-teal-700/40 px-2.5 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50 dark:border-teal-500/40 dark:text-teal-300 dark:hover:bg-teal-950/40"
                                    >
                                      <ShieldCheck className="h-3 w-3" />
                                      Unblock
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isSelf || isBusy}
                                      onClick={() => {
                                        setBlockTarget(u);
                                        setBlockReason('');
                                      }}
                                      title={isSelf ? 'You cannot block your own account' : 'Block user'}
                                      className="inline-flex items-center gap-1 rounded-md border border-rose-600/35 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-rose-500/40 dark:text-rose-400 dark:hover:bg-rose-950/40"
                                    >
                                      <Ban className="h-3 w-3" />
                                      Block
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination(
                    usersResult.page,
                    usersResult.totalPages,
                    usersResult.total,
                    userPageSize,
                    setUserPage,
                    setUserPageSize
                  )}
                </>
              )}
            </div>
          )}

          {/* PRICING */}
          {tab === 'pricing' && (
            <div className="max-w-2xl rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#11161D]">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
                Premium Subscription Pricing
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Changes take effect immediately on the reader paywall and inside the Stripe checkout flow.
                Amounts are always validated and billed from these server-side settings.
              </p>

              {loadingPricing ? (
                <div className="flex items-center py-10 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading pricing…
                </div>
              ) : (
                <form onSubmit={(e) => void handleSavePricing(e)} className="mt-6 space-y-5">
                  {pricingError && (
                    <div
                      role="alert"
                      className="rounded-md border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200"
                    >
                      {pricingError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="admin-monthly-price"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        Monthly price
                      </label>
                      <input
                        id="admin-monthly-price"
                        type="number"
                        step="0.01"
                        min="0.50"
                        max="9999"
                        required
                        value={monthlyInput}
                        onChange={(e) => setMonthlyInput(e.target.value)}
                        className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-teal-400"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-yearly-price"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        Yearly price
                      </label>
                      <input
                        id="admin-yearly-price"
                        type="number"
                        step="0.01"
                        min="0.50"
                        max="99999"
                        required
                        value={yearlyInput}
                        onChange={(e) => setYearlyInput(e.target.value)}
                        className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-teal-400"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-currency"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        Currency
                      </label>
                      <select
                        id="admin-currency"
                        value={currencyInput}
                        onChange={(e) => setCurrencyInput(e.target.value)}
                        className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-teal-400"
                      >
                        {CURRENCIES.map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Live preview */}
                  <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#0D1218] dark:text-slate-300">
                    <p>
                      Readers will see{' '}
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatPrice(parsedMonthlyCents, currencyInput)}/month
                      </span>{' '}
                      and{' '}
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatPrice(parsedYearlyCents, currencyInput)}/year
                      </span>
                      {savingsPercent > 0 ? (
                        <span className="ml-1.5 text-teal-800 dark:text-teal-400">
                          (saves {savingsPercent}% annually)
                        </span>
                      ) : null}
                      .
                    </p>
                  </div>

                  <label className="flex items-start gap-3 rounded-md border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                    <input
                      type="checkbox"
                      checked={billingEnabledInput}
                      onChange={(e) => setBillingEnabledInput(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-800 focus:ring-teal-700 dark:border-slate-600 dark:bg-slate-900"
                    />
                    <span>
                      <span className="block font-medium text-slate-900 dark:text-slate-100">
                        Enable Premium checkout
                      </span>
                      <span className="mt-0.5 block text-slate-500 dark:text-slate-400">
                        When unchecked, new checkouts are temporarily paused while existing active subscribers retain access.
                      </span>
                    </span>
                  </label>

                  <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                    <button
                      type="submit"
                      disabled={savingPricing}
                      className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                    >
                      {savingPricing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Save pricing
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* PAYMENTS */}
          {tab === 'payments' && (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161D]">
              <div className="border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  Subscription Payment Ledger
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Stripe records only card brand and last four digits — raw card numbers and CVC are never stored.
                </p>
              </div>

              {loadingPayments && !paymentsResult ? (
                <div className="flex items-center justify-center py-16 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading payment history…
                </div>
              ) : !paymentsResult || paymentsResult.items.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
                  No subscription payments recorded yet.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-[#0D1218] dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-2.5">Date</th>
                          <th className="px-4 py-2.5">User</th>
                          <th className="px-4 py-2.5">Plan</th>
                          <th className="px-4 py-2.5">Card</th>
                          <th className="px-4 py-2.5">Session ID</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {paymentsResult.items.map((p) => (
                          <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                            <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {formatDateTime(p.createdAt)}
                            </td>
                            <td className="px-4 py-3 text-slate-800 dark:text-slate-200">
                              <span className="font-medium">
                                {p.userDisplayName || p.userEmail || p.userId}
                              </span>
                              {p.userDisplayName && p.userEmail && (
                                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                  {p.userEmail}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 capitalize text-slate-700 dark:text-slate-300">
                              {p.plan}
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {p.cardBrand} ···· {p.cardLast4}
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {p.providerSessionId}
                            </td>
                            <td
                              className={`px-4 py-3 font-medium capitalize ${
                                p.status === 'succeeded'
                                  ? 'text-teal-800 dark:text-teal-400'
                                  : p.status === 'refunded'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {p.status}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {p.status === 'refunded' ? '−' : ''}
                              {formatPrice(p.amountCents, p.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination(
                    paymentsResult.page,
                    paymentsResult.totalPages,
                    paymentsResult.total,
                    paymentPageSize,
                    setPaymentPage,
                    setPaymentPageSize
                  )}
                </>
              )}
            </div>
          )}

          {/* MODERATION */}
          {tab === 'moderation' && (
            <AdminModerationTab
              onOpenStory={onOpenStory}
              onOpenCountChange={setOpenReportsCount}
              onStoriesChanged={onStoriesChanged}
              onToast={onToast}
              onError={setBannerError}
              refreshToken={refreshToken}
            />
          )}

          {/* PROMOS */}
          {tab === 'promos' && (
            <AdminPromosTab
              onToast={onToast}
              onError={setBannerError}
              refreshToken={refreshToken}
            />
          )}

          {/* SETTINGS */}
          {tab === 'settings' && (
            <AdminSettingsTab
              onConfigUpdated={(cfg) => onSiteConfigUpdated?.(cfg)}
              onToast={onToast}
              onError={setBannerError}
              refreshToken={refreshToken}
            />
          )}

          {/* LOGS */}
          {tab === 'logs' && (
            <AdminLogsTab
              onError={setBannerError}
              refreshToken={refreshToken}
            />
          )}
        </section>
      </div>

      {/* Block user modal */}
      {blockTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="block-user-title"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-[#111820]">
            <h3
              id="block-user-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              Block user account?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Blocking{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {blockTarget.displayName || blockTarget.email || blockTarget.username}
              </span>{' '}
              immediately ends all active sessions and prevents future sign-ins until unblocked.
            </p>
            <div className="mt-4">
              <label
                htmlFor="block-reason-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Reason (optional)
              </label>
              <input
                id="block-reason-input"
                type="text"
                maxLength={200}
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="e.g., Terms violation or suspicious activity"
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-rose-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={blockingUser}
                onClick={() => {
                  setBlockTarget(null);
                  setBlockReason('');
                }}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={blockingUser}
                onClick={() => void handleConfirmBlock()}
                className="rounded-md bg-rose-700 px-4 py-2 text-xs font-medium text-white hover:bg-rose-800 disabled:opacity-50 dark:bg-rose-600 dark:hover:bg-rose-500"
              >
                {blockingUser ? 'Blocking…' : 'Block account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Publish draft chapters confirmation */}
      {publishDraftConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-publish-drafts-title"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-[#111820]">
            <h3
              id="admin-publish-drafts-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              Publish draft chapters too?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {publishDraftConfirm.draftChapterCount} chapter
              {publishDraftConfirm.draftChapterCount === 1 ? ' with content is' : 's with content are'}{' '}
              still in Draft inside{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                “{publishDraftConfirm.story.title}”
              </span>
              . Publish them together with the story?
              {publishDraftConfirm.blankChapterCount > 0 && (
                <span className="text-amber-700 dark:text-amber-400">
                  {' '}
                  ({publishDraftConfirm.blankChapterCount} blank chapter
                  {publishDraftConfirm.blankChapterCount === 1 ? '' : 's'} will stay in Draft.)
                </span>
              )}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={publishingDrafts}
                onClick={() => setPublishDraftConfirm(null)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={publishingDrafts}
                onClick={() => void handleConfirmPublishDrafts()}
                className="rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {publishingDrafts ? 'Publishing…' : 'Publish chapters & story'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete story confirm */}
      {deleteStoryTarget && (
        <ConfirmDialog
          title="Delete story permanently?"
          message={`This will permanently delete "${deleteStoryTarget.title}" along with all chapters, revisions, and outlines from SQLite.`}
          confirmLabel="Delete Story"
          busy={deletingStory}
          onConfirm={() => void handleConfirmDeleteStory()}
          onCancel={() => {
            if (!deletingStory) setDeleteStoryTarget(null);
          }}
        />
      )}
    </div>
  );
}
