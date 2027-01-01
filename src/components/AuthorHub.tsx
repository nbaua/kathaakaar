import { useMemo, useState } from 'react';
import {
  BookOpen,
  Eye,
  LayoutDashboard,
  PenTool,
  Plus,
  Search,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type { AuthorTab, AuthUser, Story } from '../types';

interface AuthorHubProps {
  currentUser: AuthUser;
  activeTab: AuthorTab;
  onTabChange: (tab: AuthorTab) => void;
  stories: Story[];
  onCreateNew: () => void;
  onEditStory: (storyId: string) => void;
  onOpenStory: (storyId: string) => void;
  onDeleteStory: (storyId: string, title: string) => void;
}

export function AuthorHub({
  currentUser,
  activeTab,
  onTabChange,
  stories,
  onCreateNew,
  onEditStory,
  onOpenStory,
  onDeleteStory,
}: AuthorHubProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const isAdmin = currentUser.role === 'admin';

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
              ? 'Viewing all catalog stories as administrator.'
              : 'Manage your stories, drafts, and chapter revisions from one workspace.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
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
                  className={`inline-flex items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-teal-800 text-white dark:bg-teal-600 dark:text-white'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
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
                    className="text-xs font-medium text-teal-800 hover:underline dark:text-teal-400"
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
                      className="font-medium text-teal-800 hover:underline dark:text-teal-400"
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
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Read
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditStory(story.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-teal-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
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
                <table className="w-full min-w-[640px] text-left text-xs">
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
                                onClick={() => onOpenStory(story.id)}
                                className="rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                Read
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditStory(story.id)}
                                className="rounded bg-teal-800 px-2 py-1 font-medium text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteStory(story.id, story.title)}
                                aria-label={`Delete ${story.title}`}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400"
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
    </div>
  );
}
