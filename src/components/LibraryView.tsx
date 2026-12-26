import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Heart,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { AuthorTooltip } from './AuthorTooltip';
import { CoverImage } from './CoverImage';
import { getStoryReadProgress } from '../utils/recentReads';
import type { ReadStateMap, RecentReadEntry } from '../utils/recentReads';
import type { AccessTier, Story, StoryStatus } from '../types';

interface LibraryViewProps {
  stories: Story[];
  loading: boolean;
  canCreateStory: boolean;
  canManageStory: (story: Story) => boolean;
  isAdmin?: boolean;
  isAuthenticated: boolean;
  recentReads?: RecentReadEntry[];
  readState?: ReadStateMap;
  onToggleStoryRead?: (storyId: string, nextIsRead: boolean) => void;
  onRequestSignIn?: (reason?: string) => void;
  onOpenStory: (storyId: string, chapterId?: string) => void;
  onCreateNew: () => void;
  onDeleteStory: (storyId: string, title: string) => void;
  onSetStoryStatus?: (storyId: string, title: string, nextStatus: StoryStatus) => void;
}

type SortOption = 'newest' | 'unread' | 'views' | 'likes' | 'longest' | 'title';
type ReadFilterOption = '' | 'unread' | 'read';

const PAGE_SIZE = 6;

function formatUpdatedDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function LibraryView({
  stories,
  loading,
  canCreateStory,
  canManageStory,
  isAdmin = false,
  isAuthenticated,
  recentReads = [],
  readState = {},
  onToggleStoryRead,
  onRequestSignIn,
  onOpenStory,
  onCreateNew,
  onDeleteStory,
  onSetStoryStatus,
}: LibraryViewProps) {
  // Featured random story chosen stably per session load (prefers published stories)
  const [featuredId, setFeaturedId] = useState<string | null>(null);
  const featuredPool = useMemo(() => {
    const published = stories.filter((s) => s.status === 'published');
    return published.length > 0 ? published : stories;
  }, [stories]);

  useEffect(() => {
    if (featuredPool.length === 0) {
      setFeaturedId(null);
      return;
    }
    setFeaturedId((prev) => {
      if (prev && featuredPool.some((s) => s.id === prev)) return prev;
      const withCover = featuredPool.filter((s) => Boolean(s.coverImage));
      const pool = withCover.length > 0 ? withCover : featuredPool;
      return pool[Math.floor(Math.random() * pool.length)].id;
    });
  }, [featuredPool]);

  const featuredStory = useMemo(
    () => featuredPool.find((s) => s.id === featuredId) ?? featuredPool[0] ?? null,
    [featuredPool, featuredId]
  );

  const shuffleFeatured = () => {
    if (featuredPool.length <= 1) return;
    const others = featuredPool.filter((s) => s.id !== featuredStory?.id);
    const next = others[Math.floor(Math.random() * others.length)];
    if (next) setFeaturedId(next.id);
  };

  // Search, filters & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('');
  const [languageFilter, setLanguageFilter] = useState('');
  const [tierFilter, setTierFilter] = useState<'' | AccessTier>('');
  const [publicationFilter, setPublicationFilter] = useState<'' | StoryStatus>('');
  const [readFilter, setReadFilter] = useState<ReadFilterOption>('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [page, setPage] = useState(1);

  const hasNonPublishedStories = useMemo(
    () => stories.some((s) => s.status !== 'published'),
    [stories]
  );

  useEffect(() => {
    if (!isAuthenticated) {
      setReadFilter('');
      setSortBy((prev) => (prev === 'unread' ? 'newest' : prev));
    }
  }, [isAuthenticated]);

  const resumeItems = useMemo(() => {
    if (!isAuthenticated) return [];
    const storyMap = new Map(stories.map((s) => [s.id, s]));
    const items: Array<{
      story: Story;
      entry: RecentReadEntry | null;
      readCount: number;
      totalCount: number;
      pct: number;
      updatedAt: number;
    }> = [];
    const seen = new Set<string>();

    for (const entry of recentReads) {
      const story = storyMap.get(entry.storyId);
      if (!story || seen.has(story.id)) continue;
      const progress = getStoryReadProgress(story, readState);
      if (progress.isRead) continue;
      const hasStarted =
        entry.scrollPct > 0 || entry.chapterOrder > 1 || progress.readCount > 0;
      if (!hasStarted) continue;
      seen.add(story.id);
      items.push({
        story,
        entry,
        readCount: progress.readCount,
        totalCount: progress.totalCount,
        pct: progress.readCount > 0 ? progress.pct : entry.scrollPct,
        updatedAt: entry.updatedAt,
      });
    }

    for (const story of stories) {
      if (seen.has(story.id)) continue;
      const entryState = readState[story.id];
      if (!entryState) continue;
      const progress = getStoryReadProgress(story, readState);
      if (progress.readCount > 0 && !progress.isRead) {
        seen.add(story.id);
        items.push({
          story,
          entry: null,
          readCount: progress.readCount,
          totalCount: progress.totalCount,
          pct: progress.pct,
          updatedAt: entryState.updatedAt,
        });
      }
    }

    return items.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3);
  }, [isAuthenticated, recentReads, stories, readState]);

  const availableGenres = useMemo(
    () =>
      Array.from(new Set(stories.map((s) => s.genre?.trim()).filter(Boolean))).sort() as string[],
    [stories]
  );
  const availableLanguages = useMemo(
    () =>
      Array.from(new Set(stories.map((s) => s.language?.trim()).filter(Boolean))).sort() as string[],
    [stories]
  );

  const filteredStories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = stories.filter((s) => {
      if (genreFilter && s.genre !== genreFilter) return false;
      if (languageFilter && s.language !== languageFilter) return false;
      if (tierFilter && s.accessTier !== tierFilter) return false;
      if (publicationFilter && s.status !== publicationFilter) return false;
      if (isAuthenticated && readFilter) {
        const read = getStoryReadProgress(s, readState).isRead;
        if (readFilter === 'read' && !read) return false;
        if (readFilter === 'unread' && read) return false;
      }
      if (q) {
        const hay = `${s.title} ${s.authorName ?? ''} ${s.synopsis} ${s.genre ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...matched];
    switch (sortBy) {
      case 'unread':
        if (isAuthenticated) {
          sorted.sort((a, b) => {
            const aRead = getStoryReadProgress(a, readState).isRead ? 1 : 0;
            const bRead = getStoryReadProgress(b, readState).isRead ? 1 : 0;
            if (aRead !== bRead) return aRead - bRead;
            return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
          });
        } else {
          sorted.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        }
        break;
      case 'views':
        sorted.sort((a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0));
        break;
      case 'likes':
        sorted.sort((a, b) => (b.likeCount ?? 0) - (a.likeCount ?? 0));
        break;
      case 'longest':
        sorted.sort((a, b) => b.totalWords - a.totalWords);
        break;
      case 'title':
        sorted.sort((a, b) => a.title.localeCompare(b.title));
        break;
      case 'newest':
      default:
        sorted.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        break;
    }
    return sorted;
  }, [
    isAuthenticated,
    stories,
    searchQuery,
    genreFilter,
    languageFilter,
    tierFilter,
    publicationFilter,
    readFilter,
    readState,
    sortBy,
  ]);

  const hasFilters = Boolean(
    searchQuery.trim() ||
      genreFilter ||
      languageFilter ||
      tierFilter ||
      publicationFilter ||
      (isAuthenticated && readFilter)
  );

  useEffect(() => {
    setPage(1);
  }, [searchQuery, genreFilter, languageFilter, tierFilter, publicationFilter, readFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredStories.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedStories = useMemo(
    () => filteredStories.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredStories, safePage]
  );

  const clearFilters = () => {
    setSearchQuery('');
    setGenreFilter('');
    setLanguageFilter('');
    setTierFilter('');
    setPublicationFilter('');
    setReadFilter('');
    setSortBy('newest');
    setPage(1);
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10 lg:px-10">
      {/* Split Editorial Hero featuring a random story */}
      <section className="grid items-stretch gap-8 lg:grid-cols-12">
        <div className="kk-hero-enter flex flex-col justify-between gap-8 lg:col-span-6 lg:py-4">
          <div className="space-y-4">
            <h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-tight text-slate-900 text-balance sm:text-5xl dark:text-slate-50">
              Read full novels, with twists, and living chapters.
            </h1>
            <p className="max-w-[54ch] font-prose text-lg leading-relaxed text-slate-600 dark:text-slate-300">
              Step into serialized worlds where quiet mysteries unfold, unexpected turns reshape every
              promise, and every chapter picks up seamlessly where your evening left off.
            </p>
          </div>

          <div className="space-y-4">
            {featuredStory && (
              <div className="border-t border-slate-200/90 pt-4 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-teal-800 dark:text-teal-400">
                    Featured today
                    {featuredStory.genre ? ` · ${featuredStory.genre}` : ''}
                  </span>
                  {stories.length > 1 && (
                    <button
                      type="button"
                      onClick={shuffleFeatured}
                      title="Show another featured story"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                    >
                      <Shuffle className="h-3 w-3" />
                      Another
                    </button>
                  )}
                </div>
                <p className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {featuredStory.title}
                </p>
                {featuredStory.authorName && (
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    by{' '}
                    <AuthorTooltip
                      authorName={featuredStory.authorName}
                      authorBio={featuredStory.authorBio}
                      stories={stories}
                      onOpenStory={onOpenStory}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {featuredStory && (
                <button
                  type="button"
                  onClick={() => onOpenStory(featuredStory.id)}
                  className="inline-flex items-center gap-2 rounded-md bg-teal-800 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-900 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  Start reading
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
              {canCreateStory && (
                <button
                  type="button"
                  onClick={onCreateNew}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                  New Story
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Featured Story Hero Image (compact height + continuous gentle shifting animation) */}
        <div className="kk-hero-enter lg:col-span-6" style={{ animationDelay: '90ms' }}>
          {featuredStory ? (
            <button
              type="button"
              onClick={() => onOpenStory(featuredStory.id)}
              className="group relative block h-56 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-200 text-left sm:h-72 lg:h-[310px] dark:border-slate-800 dark:bg-slate-900"
            >
              <CoverImage
                key={featuredStory.id}
                src={featuredStory.coverImage}
                alt={`Cover artwork for ${featuredStory.title}`}
                crop={featuredStory.coverCrop}
                title={featuredStory.title}
                imgClassName="kk-hero-drift"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
                <p className="text-xs font-medium tracking-wide text-teal-200/95">
                  {[
                    featuredStory.genre,
                    featuredStory.language,
                    `${featuredStory.chapterCount} chapters`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <h2 className="mt-1 font-display text-2xl font-semibold leading-tight text-white text-balance sm:text-3xl">
                  {featuredStory.title}
                </h2>
                {featuredStory.synopsis && (
                  <p className="mt-1.5 line-clamp-2 max-w-[48ch] text-xs leading-relaxed text-slate-200/90 sm:text-sm">
                    {featuredStory.synopsis}
                  </p>
                )}
              </div>
            </button>
          ) : (
            <div className="flex h-56 w-full flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-100 sm:h-72 lg:h-[310px] dark:border-slate-800 dark:bg-slate-900">
              <BookOpen className="h-8 w-8 text-slate-400" />
            </div>
          )}
        </div>
      </section>

      {/* Continue Reading Shelf (signed-in users) or subtle sign-in hint */}
      {isAuthenticated && resumeItems.length > 0 ? (
        <section className="mt-10 border-t border-slate-200/80 pt-8 dark:border-slate-800">
          <div className="mb-4 flex items-center gap-2">
            <Clock className="h-4 w-4 text-teal-800 dark:text-teal-400" />
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Continue Reading
            </h2>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {resumeItems.map(({ entry, story, readCount, totalCount, pct }) => (
              <button
                key={story.id}
                type="button"
                onClick={() => onOpenStory(story.id, entry?.chapterId)}
                className="group flex items-center gap-3.5 rounded-xl border border-slate-200 bg-white p-3 text-left transition-all hover:border-teal-700/50 hover:shadow-sm dark:border-slate-800 dark:bg-[#12171E] dark:hover:border-teal-500/50"
              >
                <div className="relative h-14 w-12 shrink-0 overflow-hidden rounded-md bg-slate-200 dark:bg-slate-800">
                  <CoverImage
                    src={story.coverImage}
                    alt={story.title}
                    crop={story.coverCrop}
                    title={story.title}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-sm font-semibold text-slate-900 group-hover:text-teal-800 dark:text-slate-100 dark:group-hover:text-teal-400">
                    {story.title}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {readCount > 0 && totalCount > 0
                      ? `${readCount}/${totalCount} chapters read${entry ? ` · Ch ${entry.chapterOrder}` : ''}`
                      : entry
                      ? `Ch ${entry.chapterOrder} · ${entry.chapterTitle}`
                      : 'In progress'}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          readCount > 0 ? 'bg-amber-400' : 'bg-teal-700 dark:bg-teal-400'
                        }`}
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                      {pct}%
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : !isAuthenticated && stories.length > 0 ? (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white/70 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#11161D]/70 dark:text-slate-400">
          <span className="inline-flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 shrink-0 text-teal-800 dark:text-teal-400" />
            Sign in to save your reading progress and continue stories across sessions.
          </span>
          {onRequestSignIn && (
            <button
              type="button"
              onClick={() => onRequestSignIn('Sign in to save your reading progress and pick up where you left off.')}
              className="font-medium text-teal-800 transition-colors hover:text-teal-950 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
            >
              Sign in
            </button>
          )}
        </div>
      ) : null}

      {/* Our Latest Stories + Search / Filter Controls */}
      <section className="mt-12 border-t border-slate-200/80 pt-10 dark:border-slate-800">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-50">
              Our Latest Stories
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {filteredStories.length === stories.length
                ? `${stories.length} ${stories.length === 1 ? 'story' : 'stories'}`
                : `Showing ${filteredStories.length} of ${stories.length} stories`}
            </p>
          </div>

          {/* Clean Search & Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-56 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or author…"
                aria-label="Search stories by title or author"
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            {availableGenres.length > 0 && (
              <select
                value={genreFilter}
                onChange={(e) => setGenreFilter(e.target.value)}
                aria-label="Filter by genre"
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">All genres</option>
                {availableGenres.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            )}

            {availableLanguages.length > 0 && (
              <select
                value={languageFilter}
                onChange={(e) => setLanguageFilter(e.target.value)}
                aria-label="Filter by language"
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">All languages</option>
                {availableLanguages.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            )}

            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value as '' | AccessTier)}
              aria-label="Filter by access tier"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">All access</option>
              <option value="free">Free</option>
              <option value="freemium">Freemium</option>
              <option value="premium">Premium</option>
            </select>

            {(canCreateStory || hasNonPublishedStories) && (
              <select
                value={publicationFilter}
                onChange={(e) => setPublicationFilter(e.target.value as '' | StoryStatus)}
                aria-label="Filter by publication status"
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">All publication</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                {isAdmin && <option value="inactive">Inactive</option>}
              </select>
            )}

            {isAuthenticated && (
              <select
                value={readFilter}
                onChange={(e) => setReadFilter(e.target.value as ReadFilterOption)}
                aria-label="Filter by read status"
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">All status</option>
                <option value="unread">Unread</option>
                <option value="read">Read</option>
              </select>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort stories"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="newest">Sort: Newest</option>
              {isAuthenticated && <option value="unread">Sort: Unread first</option>}
              <option value="views">Sort: Most viewed</option>
              <option value="likes">Sort: Most liked</option>
              <option value="longest">Sort: Longest</option>
              <option value="title">Sort: Title A–Z</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/40"
              >
                <RotateCcw className="h-3 w-3" />
                Clear
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-80 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
        ) : stories.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-[#11161D]">
            <BookOpen className="h-8 w-8 text-slate-400 dark:text-slate-500" />
            <h3 className="mt-4 font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
              Your shelf is quiet
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {canCreateStory
                ? 'Create your first story with character details, setting, and style preferences to begin.'
                : 'No published stories are available yet. Please check back soon.'}
            </p>
            {canCreateStory && (
              <button
                type="button"
                onClick={onCreateNew}
                className="mt-6 inline-flex items-center gap-2 rounded-md bg-teal-800 px-4 py-2 text-sm font-medium text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <Plus className="h-4 w-4" />
                Create first story
              </button>
            )}
          </div>
        ) : pagedStories.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-[#11161D]">
            <Search className="h-6 w-6 text-slate-400" />
            <h3 className="mt-3 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              No stories match those filters
            </h3>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 rounded-md border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <>
            <div
              key={`${safePage}-${searchQuery}-${genreFilter}-${languageFilter}-${tierFilter}-${readFilter}-${sortBy}`}
              className="grid gap-6 md:grid-cols-2 lg:grid-cols-3"
            >
              {pagedStories.map((story, idx) => {
                const progress = getStoryReadProgress(story, readState);
                const isRead = progress.isRead;
                return (
                <article
                  key={story.id}
                  style={{ animationDelay: `${Math.min(idx * 65, 360)}ms` }}
                  className="kk-card-enter group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-all duration-300 hover:-translate-y-1 hover:border-teal-700/50 hover:shadow-lg dark:border-slate-800 dark:bg-[#12171E] dark:hover:border-teal-500/50 dark:hover:shadow-black/40"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => onOpenStory(story.id)}
                      className="block h-full w-full text-left"
                    >
                      <CoverImage
                        src={story.coverImage}
                        alt={`Cover illustration for ${story.title}`}
                        crop={story.coverCrop}
                        title={story.title}
                        imgClassName={`transition-transform duration-500 ease-out group-hover:scale-[1.05] ${
                          story.status === 'inactive' ? 'opacity-65 grayscale-[30%]' : ''
                        }`}
                      />
                    </button>
                    {isAuthenticated && progress.readCount > 0 && !isRead && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-slate-950/35"
                      >
                        <div
                          className="h-full bg-amber-400 transition-[width] duration-300"
                          style={{ width: `${Math.max(4, progress.pct)}%` }}
                        />
                      </div>
                    )}
                    {isAuthenticated && onToggleStoryRead ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleStoryRead(story.id, !isRead);
                        }}
                        aria-label={isRead ? `Mark ${story.title} as unread` : `Mark ${story.title} as read`}
                        title={isRead ? 'Read — click to mark unread' : 'Mark as read'}
                        className={`absolute top-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-full shadow-md transition-all focus-visible:opacity-100 ${
                          isRead
                            ? 'bg-amber-400 text-slate-950 ring-2 ring-white/85 hover:bg-amber-300 dark:ring-slate-950/75'
                            : 'bg-slate-950/45 text-white/90 opacity-0 ring-1 ring-white/45 backdrop-blur-sm group-hover:opacity-100 hover:bg-amber-400 hover:text-slate-950 hover:ring-amber-200'
                        }`}
                      >
                        <Check className={`h-4 w-4 ${isRead ? 'stroke-[3]' : 'stroke-[2.25]'}`} />
                      </button>
                    ) : isAuthenticated && isRead ? (
                      <span
                        aria-label="Read"
                        title="Read"
                        className="pointer-events-none absolute top-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-md ring-2 ring-white/85 dark:ring-slate-950/75"
                      >
                        <Check className="h-4 w-4 stroke-[3]" />
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {story.genre && <span>{story.genre}</span>}
                      {story.genre && <span aria-hidden="true">·</span>}
                      <span>{story.language}</span>
                      <span aria-hidden="true">·</span>
                       {story.accessTier === 'freemium' ? (
                          <Star
                            fill="#CCFAF0"
                            stroke="#297d78"
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        ) : story.accessTier === 'premium' && !isAuthenticated ? (
                          <Crown
                            fill="#FFF2C7"
                            stroke="#996515"
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        ) : (
                          <Heart
                            fill="#FFB6C1"
                            stroke="#F400A1"
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        )}
                        <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          story.accessTier === 'premium'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : story.accessTier === 'freemium'
                            ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                            : 'bg-pink-100 text-pink-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {story.accessTier}
                      </span>
                      {story.status !== 'published' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              story.status === 'inactive'
                                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {story.status === 'inactive' ? 'Inactive' : 'Draft'}
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenStory(story.id)}
                      className="mt-2 text-left"
                    >
                      <h3 className="font-display text-xl font-semibold leading-snug text-slate-900 transition-colors group-hover:text-teal-800 dark:text-slate-100 dark:group-hover:text-teal-400">
                        {story.title}
                      </h3>
                    </button>

                    {story.authorName && (
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        by{' '}
                        <AuthorTooltip
                          authorName={story.authorName}
                          authorBio={story.authorBio}
                          stories={stories}
                          onOpenStory={onOpenStory}
                        />
                      </div>
                    )}

                    {story.synopsis && (
                      <p className="mt-2 line-clamp-2 flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        {story.synopsis}
                      </p>
                    )}

                    {/* Views, Likes & Dislikes above chapter/word line */}
                    <div className="mt-4 flex items-center gap-3.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1" title="Unique views">
                        <Eye className="h-3.5 w-3.5 text-slate-400" />
                        {(story.viewCount ?? 0).toLocaleString()}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Likes">
                        <ThumbsUp
                          className={`h-3.5 w-3.5 ${
                            story.userReaction === 'like'
                              ? 'text-teal-700 dark:text-teal-400'
                              : 'text-slate-400'
                          }`}
                        />
                        {(story.likeCount ?? 0).toLocaleString()}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Dislikes">
                        <ThumbsDown
                          className={`h-3.5 w-3.5 ${
                            story.userReaction === 'dislike'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-400'
                          }`}
                        />
                        {(story.dislikeCount ?? 0).toLocaleString()}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        {story.chapterCount} ch · {story.totalWords.toLocaleString()} w · ~{Math.max(1, Math.round(story.totalWords / 220))}m · {formatUpdatedDate(story.updatedAt)}
                        {isAuthenticated && progress.readCount > 0 && !isRead && (
                          <span className="ml-1.5 text-amber-700 dark:text-amber-400">
                            · {progress.readCount}/{progress.totalCount} read
                          </span>
                        )}
                      </span>
                      {canManageStory(story) && (
                        <div className="flex items-center gap-1">
                          {isAdmin && onSetStoryStatus && (
                            <button
                              type="button"
                              onClick={() =>
                                onSetStoryStatus(
                                  story.id,
                                  story.title,
                                  story.status === 'published' ? 'inactive' : 'published'
                                )
                              }
                              title={
                                story.status === 'published'
                                  ? 'Make inactive (hide from readers)'
                                  : story.status === 'inactive'
                                  ? 'Reactivate and publish story'
                                  : 'Publish story'
                              }
                              aria-label={
                                story.status === 'published'
                                  ? `Make ${story.title} inactive`
                                  : `Publish ${story.title}`
                              }
                              className="rounded p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            >
                              {story.status === 'published' ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Check className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteStory(story.id, story.title)}
                            aria-label={`Delete ${story.title}`}
                            className="rounded p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
                );
              })}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <nav
                aria-label="Stories pagination"
                className="mt-10 flex items-center justify-center gap-1.5 border-t border-slate-200/80 pt-6 dark:border-slate-800"
              >
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    aria-current={n === safePage ? 'page' : undefined}
                    className={`min-w-[2rem] rounded-md px-2.5 py-1.5 font-mono text-xs tabular-nums transition-colors ${
                      n === safePage
                        ? 'bg-teal-800 font-medium text-white dark:bg-teal-600'
                        : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </div>
  );
}
