import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCheck,
  Eye,
  LayoutDashboard,
  PenTool,
  Plus,
  Search,
  ThumbsUp,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../api';
import type {
  AuthorAnalyticsOverview,
  AuthorTab,
  AuthUser,
  ChapterReviewStatus,
  NotificationRecord,
  ScheduledChapterItem,
  Story,
} from '../types';
import { AuthorCollaboratorsModal } from './AuthorCollaboratorsModal';

interface AuthorHubProps {
  currentUser: AuthUser;
  activeTab: AuthorTab;
  onTabChange: (tab: AuthorTab) => void;
  stories: Story[];
  onCreateNew: () => void;
  onEditStory: (storyId: string) => void;
  onOpenStory: (storyId: string) => void;
  onNavigatePath?: (path: string) => void;
  onDeleteStory: (storyId: string, title: string) => void;
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function AuthorHub({
  currentUser,
  activeTab,
  onTabChange,
  stories,
  onCreateNew,
  onEditStory,
  onOpenStory,
  onNavigatePath,
  onDeleteStory,
}: AuthorHubProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [collabStory, setCollabStory] = useState<{ id: string; title: string } | null>(null);

  // Analytics state
  const [analytics, setAnalytics] = useState<AuthorAnalyticsOverview | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  // Schedule & review state
  const [scheduleItems, setScheduleItems] = useState<ScheduledChapterItem[]>([]);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [scheduleDrafts, setScheduleDrafts] = useState<Record<string, string>>({});
  const [reviewDrafts, setReviewDrafts] = useState<
    Record<string, { status: ChapterReviewStatus; notes: string }>
  >({});
  const [scheduleMessage, setScheduleMessage] = useState<string | null>(null);

  // Notifications state
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingNotifs, setLoadingNotifs] = useState(false);

  const isAdmin = currentUser.role === 'admin';

  useEffect(() => {
    if (activeTab === 'analytics') {
      let active = true;
      setLoadingAnalytics(true);
      api
        .getAuthorAnalytics()
        .then((res) => {
          if (active) setAnalytics(res.analytics);
        })
        .catch(() => null)
        .finally(() => {
          if (active) setLoadingAnalytics(false);
        });
      return () => {
        active = false;
      };
    }

    if (activeTab === 'schedule') {
      let active = true;
      setLoadingSchedule(true);
      api
        .getAuthorSchedule()
        .then((res) => {
          if (!active) return;
          setScheduleItems(res.items);
          const dates: Record<string, string> = {};
          const reviews: Record<string, { status: ChapterReviewStatus; notes: string }> = {};
          for (const item of res.items) {
            dates[item.chapterId] = toDatetimeLocalValue(item.scheduledPublishAt);
            reviews[item.chapterId] = {
              status: item.reviewStatus,
              notes: item.reviewNotes,
            };
          }
          setScheduleDrafts(dates);
          setReviewDrafts(reviews);
        })
        .catch(() => null)
        .finally(() => {
          if (active) setLoadingSchedule(false);
        });
      return () => {
        active = false;
      };
    }

    if (activeTab === 'notifications') {
      let active = true;
      setLoadingNotifs(true);
      api
        .getNotifications()
        .then((res) => {
          if (!active) return;
          setNotifications(res.items);
          setUnreadCount(res.unreadCount);
        })
        .catch(() => null)
        .finally(() => {
          if (active) setLoadingNotifs(false);
        });
      return () => {
        active = false;
      };
    }
  }, [activeTab]);

  const handleSaveSchedule = async (chapterId: string, clear = false) => {
    setScheduleMessage(null);
    try {
      const rawVal = clear ? '' : scheduleDrafts[chapterId] ?? '';
      const iso = rawVal ? new Date(rawVal).toISOString() : null;
      const { item } = await api.setChapterSchedule(chapterId, iso);
      setScheduleItems((prev) => prev.map((it) => (it.chapterId === chapterId ? item : it)));
      setScheduleDrafts((prev) => ({
        ...prev,
        [chapterId]: toDatetimeLocalValue(item.scheduledPublishAt),
      }));
      setScheduleMessage(clear ? 'Schedule cleared.' : 'Chapter schedule saved.');
    } catch (err) {
      setScheduleMessage(err instanceof Error ? err.message : 'Could not update schedule.');
    }
  };

  const handleSaveReview = async (chapterId: string) => {
    setScheduleMessage(null);
    const draft = reviewDrafts[chapterId];
    if (!draft) return;
    try {
      const { item } = await api.updateChapterReview(chapterId, {
        reviewStatus: draft.status,
        reviewNotes: draft.notes,
      });
      setScheduleItems((prev) => prev.map((it) => (it.chapterId === chapterId ? item : it)));
      setScheduleMessage(`Editorial status updated to "${draft.status.replace('_', ' ')}".`);
    } catch (err) {
      setScheduleMessage(err instanceof Error ? err.message : 'Could not update review status.');
    }
  };

  const handleMarkNotifRead = async (n: NotificationRecord) => {
    try {
      if (!n.isRead) {
        await api.markNotificationRead(n.id);
        setNotifications((prev) =>
          prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
      if (n.linkPath && onNavigatePath) {
        onNavigatePath(n.linkPath);
      }
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const myStories = useMemo(
    () =>
      isAdmin
        ? stories
        : stories.filter((s) => Boolean(s.ownerId) && s.ownerId === currentUser.id),
    [stories, currentUser.id, isAdmin]
  );

  const stats = useMemo(() => {
    let published = 0;
    let drafts = 0;
    let words = 0;
    let views = 0;
    let likes = 0;
    for (const s of myStories) {
      if (s.status === 'published') published += 1;
      else drafts += 1;
      words += s.totalWords ?? 0;
      views += s.viewCount ?? 0;
      likes += s.likeCount ?? 0;
    }
    return { total: myStories.length, published, drafts, words, views, likes };
  }, [myStories]);

  const filteredStories = useMemo(() => {
    const q = query.trim().toLowerCase();
    return myStories.filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        (s.genre ?? '').toLowerCase().includes(q) ||
        s.language.toLowerCase().includes(q)
      );
    });
  }, [myStories, query, statusFilter]);

  const recentStories = useMemo(
    () => [...myStories].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 5),
    [myStories]
  );

  const navItems: Array<{ id: AuthorTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'stories', label: 'My Stories', icon: BookOpen },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'schedule', label: 'Schedule', icon: CalendarClock },
    { id: 'notifications', label: 'Activity', icon: Bell },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-teal-800 dark:text-teal-400">
            Author Studio
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-50">
            Welcome back, {currentUser.displayName || currentUser.username || 'Author'}
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isAdmin
              ? 'Viewing all catalog stories, analytics, and schedules as administrator.'
              : 'Manage your stories, analytics, schedules, and collaborators from one workspace.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Story
        </button>
      </div>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row">
        <aside className="lg:w-52 lg:shrink-0">
          <nav aria-label="Author sections" className="flex flex-wrap gap-1 lg:flex-col">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`inline-flex items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-teal-800 text-white dark:bg-teal-600 dark:text-white'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                  {item.id === 'notifications' && unreadCount > 0 && (
                    <span className="ml-auto rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <section className="min-w-0 flex-1 space-y-6">
          {activeTab === 'dashboard' ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161D]">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Stories
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                    {stats.total}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {stats.published} published · {stats.drafts} draft
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161D]">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Total Words
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                    {stats.words.toLocaleString()}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Across chapters
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161D]">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Total Views
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                    {stats.views.toLocaleString()}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Unique readers
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161D]">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Total Likes
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                    {stats.likes.toLocaleString()}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Reader reactions
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161D]">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                    Recently Updated
                  </h2>
                  <button
                    type="button"
                    onClick={() => onTabChange('stories')}
                    className="text-xs font-medium text-teal-800 hover:underline dark:text-teal-400 cursor-pointer"
                  >
                    View all
                  </button>
                </div>

                {recentStories.length === 0 ? (
                  <div className="px-5 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                    You haven&apos;t created any stories yet. Start your first draft with{' '}
                    <button
                      type="button"
                      onClick={onCreateNew}
                      className="font-medium text-teal-800 hover:underline dark:text-teal-400 cursor-pointer"
                    >
                      New Story
                    </button>
                    .
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {recentStories.map((story) => (
                      <div
                        key={story.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                            {story.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="capitalize">{story.status}</span> · {story.language} ·{' '}
                            {story.chapterCount} {story.chapterCount === 1 ? 'chapter' : 'chapters'} ·{' '}
                            {(story.totalWords ?? 0).toLocaleString()} words
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenStory(story.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Read
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditStory(story.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-teal-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 cursor-pointer"
                          >
                            <PenTool className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : activeTab === 'analytics' ? (
            <div className="space-y-6" data-testid="author-analytics-panel">
              {loadingAnalytics ? (
                <p className="text-xs text-slate-500 py-8">Loading analytics…</p>
              ) : !analytics ? (
                <p className="text-xs text-slate-500 py-8">Analytics unavailable right now.</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161D]">
                      <p className="text-[11px] font-medium text-slate-500">Total Views</p>
                      <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50">
                        {analytics.totalViews.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161D]">
                      <p className="text-[11px] font-medium text-slate-500">Completion Rate</p>
                      <p className="mt-1 font-mono text-2xl font-semibold text-teal-800 dark:text-teal-300">
                        {analytics.overallCompletionRatePct}%
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161D]">
                      <p className="text-[11px] font-medium text-slate-500">Likes / Dislikes</p>
                      <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50">
                        {analytics.totalLikes} / {analytics.totalDislikes}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161D]">
                      <p className="text-[11px] font-medium text-slate-500">Followers</p>
                      <p className="mt-1 font-mono text-2xl font-semibold text-amber-600 dark:text-amber-400">
                        {analytics.followersCount}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {analytics.stories.slice(0, 8).map((st) => (
                      <div
                        key={st.storyId}
                        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#11161D]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                          <div>
                            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                              {st.title}
                            </h3>
                            <p className="text-[11px] text-slate-500">
                              {st.totalViews} views · {st.totalLikes} likes · {st.avgCompletionRatePct}% avg completion
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 space-y-2.5">
                          {st.chapters.map((ch) => (
                            <div key={ch.chapterId} className="grid grid-cols-12 items-center gap-2 text-xs">
                              <span className="col-span-5 sm:col-span-4 truncate text-slate-700 dark:text-slate-300">
                                Ch {ch.chapterOrder}: {ch.title}
                              </span>
                              <div className="col-span-4 sm:col-span-5 h-2 rounded-full bg-slate-100 overflow-hidden dark:bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-teal-700 dark:bg-teal-500"
                                  style={{ width: `${Math.max(ch.views > 0 ? 4 : 0, ch.completionRatePct)}%` }}
                                />
                              </div>
                              <span className="col-span-3 text-right font-mono text-[11px] text-slate-500 tabular-nums">
                                {ch.views}v · {ch.completionRatePct}%
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : activeTab === 'schedule' ? (
            <div className="space-y-4" data-testid="author-schedule-panel">
              {scheduleMessage && (
                <div className="rounded-md border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-medium text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200">
                  {scheduleMessage}
                </div>
              )}
              <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161D]">
                <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                    Scheduled Publishing & Editorial Review
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Schedule draft chapters to auto-publish or track editor review decisions.
                  </p>
                </div>
                {loadingSchedule ? (
                  <p className="px-5 py-8 text-xs text-slate-500">Loading schedule…</p>
                ) : scheduleItems.length === 0 ? (
                  <p className="px-5 py-8 text-xs text-slate-500">No chapters available yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {scheduleItems.slice(0, 40).map((item) => {
                      const draftReview = reviewDrafts[item.chapterId] ?? {
                        status: item.reviewStatus,
                        notes: item.reviewNotes,
                      };
                      return (
                        <div key={item.chapterId} className="p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {item.storyTitle} — Ch {item.chapterOrder}: {item.title}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {item.isPublished ? 'Published' : 'Draft'}
                                {item.scheduledPublishAt
                                  ? ` · Scheduled for ${new Date(item.scheduledPublishAt).toLocaleString()}`
                                  : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="datetime-local"
                              aria-label={`Schedule ${item.title}`}
                              value={scheduleDrafts[item.chapterId] ?? ''}
                              onChange={(e) =>
                                setScheduleDrafts((prev) => ({
                                  ...prev,
                                  [item.chapterId]: e.target.value,
                                }))
                              }
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveSchedule(item.chapterId, false)}
                              className="rounded-md bg-teal-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-900 cursor-pointer"
                            >
                              Save schedule
                            </button>
                            {item.scheduledPublishAt && (
                              <button
                                type="button"
                                onClick={() => handleSaveSchedule(item.chapterId, true)}
                                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 cursor-pointer dark:border-slate-700 dark:text-slate-300"
                              >
                                Clear
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <select
                              aria-label={`Review status for ${item.title}`}
                              value={draftReview.status}
                              onChange={(e) =>
                                setReviewDrafts((prev) => ({
                                  ...prev,
                                  [item.chapterId]: {
                                    ...draftReview,
                                    status: e.target.value as ChapterReviewStatus,
                                  },
                                }))
                              }
                              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            >
                              <option value="none">No review</option>
                              <option value="in_review">In review</option>
                              <option value="changes_requested">Changes requested</option>
                              <option value="approved">Approved</option>
                            </select>
                            <input
                              type="text"
                              value={draftReview.notes}
                              onChange={(e) =>
                                setReviewDrafts((prev) => ({
                                  ...prev,
                                  [item.chapterId]: { ...draftReview, notes: e.target.value },
                                }))
                              }
                              placeholder="Editorial notes..."
                              className="min-w-[160px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveReview(item.chapterId)}
                              className="rounded-md border border-teal-700/40 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-900 hover:bg-teal-100 cursor-pointer dark:border-teal-500/40 dark:bg-teal-950/50 dark:text-teal-200"
                            >
                              Update review
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : activeTab === 'notifications' ? (
            <div
              className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161D]"
              data-testid="author-notifications-panel"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  Activity & Alerts ({unreadCount} unread)
                </h2>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:underline cursor-pointer dark:text-teal-400"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}
              </div>
              {loadingNotifs ? (
                <p className="px-5 py-8 text-xs text-slate-500">Loading alerts…</p>
              ) : notifications.length === 0 ? (
                <p className="px-5 py-10 text-center text-xs text-slate-500">
                  You&apos;re all caught up — no recent notifications.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {notifications.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => handleMarkNotifRead(n)}
                        className={`w-full px-5 py-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer ${
                          n.isRead ? '' : 'bg-teal-50/40 dark:bg-teal-950/20'
                        }`}
                      >
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {n.title}
                        </p>
                        {n.body && (
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {n.body}
                          </p>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161D]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
                <div className="relative min-w-[220px] flex-1 max-w-sm">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter my stories…"
                    aria-label="Filter author stories"
                    className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <select
                  aria-label="Filter author stories by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="">All statuses</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-[#0D1218] dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Title</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Tier</th>
                      <th className="px-4 py-2.5 text-right">Words</th>
                      <th className="px-4 py-2.5 text-right">Views</th>
                      <th className="px-4 py-2.5 text-right">Likes</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredStories.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-4 py-10 text-center text-slate-500 dark:text-slate-400"
                        >
                          No matching stories found.
                        </td>
                      </tr>
                    ) : (
                      filteredStories.map((story) => (
                        <tr key={story.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                          <td className="max-w-[260px] px-4 py-3">
                            <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {story.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {story.language} · {story.chapterCount} ch
                            </p>
                          </td>
                          <td className="px-4 py-3 capitalize text-slate-700 dark:text-slate-300">
                            {story.status}
                          </td>
                          <td className="px-4 py-3 capitalize text-slate-700 dark:text-slate-300">
                            {story.accessTier}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {(story.totalWords ?? 0).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {(story.viewCount ?? 0).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            <span className="inline-flex items-center gap-1">
                              <ThumbsUp className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                              {(story.likeCount ?? 0).toLocaleString()}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setCollabStory({ id: story.id, title: story.title })}
                                aria-label={`Manage collaborators for ${story.title}`}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Users className="h-3 w-3" />
                                Team
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenStory(story.id)}
                                className="rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Read
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditStory(story.id)}
                                className="rounded bg-teal-800 px-2 py-1 font-medium text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteStory(story.id, story.title)}
                                aria-label={`Delete ${story.title}`}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>

      {collabStory && (
        <AuthorCollaboratorsModal
          storyId={collabStory.id}
          storyTitle={collabStory.title}
          onClose={() => setCollabStory(null)}
        />
      )}
    </div>
  );
}
