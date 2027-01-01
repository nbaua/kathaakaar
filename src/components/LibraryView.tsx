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
  Flame,
  Heart,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { AuthorTooltip } from './AuthorTooltip';
import { CoverImage } from './CoverImage';
import { getStoryReadProgress } from '../utils/recentReads';
import type { ReadStateMap, RecentReadEntry } from '../utils/recentReads';
import type { AccessTier, BookshelfType, ReadingStats, Story, StoryStatus } from '../types';

interface LibraryViewProps {
  stories: Story[];
  loading: boolean;
  canCreateStory: boolean;
  canManageStory: (story: Story) => boolean;
  isAdmin?: boolean;
  isAuthenticated: boolean;
  recentReads?: RecentReadEntry[];
  readState?: ReadStateMap;
  bookshelves?: Record<string, BookshelfType>;
  readingStats?: ReadingStats | null;
  onToggleStoryRead?: (storyId: string, nextIsRead: boolean) => void;
  onRequestSignIn?: (reason?: string) => void;
  onOpenStory: (storyId: string, chapterId?: string) => void;
  onCreateNew: () => void;
  onDeleteStory: (storyId: string, title: string) => void;
  onSetStoryStatus?: (storyId: string, title: string, nextStatus: StoryStatus) => void;
  featuredCount?: number;
  rotationSeconds?: number;
  currentUserId?: string | null;
  enableFollows?: boolean;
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
  bookshelves = {},
  readingStats = null,
  onToggleStoryRead,
  onRequestSignIn,
  onOpenStory,
  onCreateNew,
  onDeleteStory,
  onSetStoryStatus,
  featuredCount = 5,
  rotationSeconds = 12,
  currentUserId = null,
  enableFollows = false,
}: LibraryViewProps) {
  const safeFeaturedCount = Math.max(1, Math.min(12, Math.floor(featuredCount || 5)));
  const safeRotationMs = Math.max(3, Math.min(60, Number(rotationSeconds || 12))) * 1000;
  const [featuredId, setFeaturedId] = useState<string | null>(null);
  const [heroPaused, setHeroPaused] = useState(false);
  const [featuredOrder, setFeaturedOrder] = useState<string[]>([]);

  const candidatePool = useMemo(() => {
    const published = stories.filter((s) => s.status === 'published');
    const source = published.length > 0 ? published : stories;
    const withCover = source.filter((s) => Boolean(s.coverImage));
    return withCover.length > 0 ? withCover : source;
  }, [stories]);

  // Pick a random sample of up to safeFeaturedCount stories stably per session load
  useEffect(() => {
    if (candidatePool.length === 0) {
      setFeaturedOrder([]);
      setFeaturedId(null);
      return;
    }
    setFeaturedOrder((prev) => {
      const validExisting = prev.filter((id) => candidatePool.some((s) => s.id === id));
      if (
        validExisting.length > 0 &&
        validExisting.length === Math.min(safeFeaturedCount, candidatePool.length)
      ) {
        return validExisting;
      }
      const shuffled = [...candidatePool];
      for (let i = shuffled.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      return shuffled.slice(0, safeFeaturedCount).map((s) => s.id);
    });
  }, [candidatePool, safeFeaturedCount]);

  const featuredPool = useMemo(() => {
    const byId = new Map(candidatePool.map((s) => [s.id, s]));
    const picked = featuredOrder.map((id) => byId.get(id)).filter((s): s is Story => Boolean(s));
    return picked.length > 0 ? picked : candidatePool.slice(0, safeFeaturedCount);
  }, [candidatePool, featuredOrder, safeFeaturedCount]);

  useEffect(() => {
    if (featuredPool.length === 0) {
      setFeaturedId(null);
      return;
    }
    setFeaturedId((prev) =>
      prev && featuredPool.some((s) => s.id === prev) ? prev : featuredPool[0].id
    );
  }, [featuredPool]);

  // Calm automatic rotation driven by site settings (pauses on hover/focus)
  useEffect(() => {
    if (featuredPool.length <= 1 || heroPaused) return;
    const timer = window.setInterval(() => {
      setFeaturedId((prev) => {
        const currentIdx = featuredPool.findIndex((s) => s.id === prev);
        const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % featuredPool.length : 0;
        return featuredPool[nextIdx].id;
      });
    }, safeRotationMs);
    return () => window.clearInterval(timer);
  }, [featuredPool, heroPaused, safeRotationMs]);

  const featuredStory = useMemo(
    () => featuredPool.find((s) => s.id === featuredId) ?? featuredPool[0] ?? null,
    [featuredPool, featuredId]
  );

  // Search, filters & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('');
  const [languageFilter, setLanguageFilter] = useState('');
  const [tierFilter, setTierFilter] = useState<'' | AccessTier>('');
  const [publicationFilter, setPublicationFilter] = useState<'' | StoryStatus>('');
  const [readFilter, setReadFilter] = useState<ReadFilterOption>('');
  const [shelfFilter, setShelfFilter] = useState<'' | BookshelfType>('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [page, setPage] = useState(1);

  const hasNonPublishedStories = useMemo(
    () => stories.some((s) => s.status !== 'published'),
    [stories]
  );

  useEffect(() => {
    if (!isAuthenticated) {
      setReadFilter('');
      setShelfFilter('');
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
      if (isAuthenticated && shelfFilter) {
        if (bookshelves[s.id] !== shelfFilter) return false;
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
    shelfFilter,
    bookshelves,
    readState,
    sortBy,
  ]);

  const hasFilters = Boolean(
    searchQuery.trim() ||
      genreFilter ||
      languageFilter ||
      tierFilter ||
      publicationFilter ||
      (isAuthenticated && readFilter) ||
      (isAuthenticated && shelfFilter)
  );

  useEffect(() => {
    setPage(1);
  }, [searchQuery, genreFilter, languageFilter, tierFilter, publicationFilter, readFilter, shelfFilter, sortBy]);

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
    setShelfFilter('');
    setSortBy('newest');
    setPage(1);
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10 lg:px-10">
      {/* Split Editorial Hero with auto-rotating featured story and integrated overlay CTA */}
      <section className="grid items-stretch gap-8 lg:grid-cols-12">
        <div className="kk-hero-enter flex flex-col justify-center gap-6 lg:col-span-5 lg:py-4">
          <div className="space-y-4">
            <h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-tight text-slate-900 text-balance sm:text-5xl dark:text-slate-50">
              Read full novels, with twists, and living chapters.
            </h1>
            <p className="max-w-[46ch] font-prose text-lg leading-relaxed text-slate-600 dark:text-slate-300">
              Step into serialized worlds where quiet mysteries unfold, unexpected turns reshape every
              promise, and every chapter picks up seamlessly where your evening left off.
            </p>
          </div>

          {canCreateStory && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onCreateNew}
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                New Story
              </button>
            </div>
          )}
        </div>

        {/* Featured Story Hero Image with translucent overlay & Start Reading CTA */}
        <div
          className="kk-hero-enter min-w-0 lg:col-span-7"
          style={{ animationDelay: '90ms' }}
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
          onFocusCapture={() => setHeroPaused(true)}
          onBlurCapture={() => setHeroPaused(false)}
        >
          {featuredStory ? (
            <div className="group relative flex h-[340px] w-full min-w-0 flex-col justify-end rounded-xl border border-slate-200 bg-slate-900 sm:h-[380px] lg:h-[400px] dark:border-slate-800">
              <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
                <CoverImage
                  key={featuredStory.id}
                  src={featuredStory.coverImage}
                  alt={`Cover artwork for ${featuredStory.title}`}
                  crop={featuredStory.coverCrop}
                  title={featuredStory.title}
                  imgClassName="kk-hero-drift"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/50 via-slate-950/10 to-transparent" />
              </div>

              {/* Translucent overlay anchored at bottom directly over full-bleed cover art */}
              <div className="relative z-10 min-w-0 p-3.5 sm:p-5">
                <div
                  key={featuredStory.id}
                  className="kk-hero-enter min-w-0 flex flex-col gap-3 rounded-xl border border-white/15 bg-slate-950/32 px-4 py-4 sm:px-5 backdrop-blur-[1.5px]"
                >
                  {/* Top row inside overlay: metadata label left, 5-story carousel indicators right */}
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-medium tracking-wide text-teal-400 [text-shadow:0_1px_6px_rgba(0,0,0,0.6)]">
                      {[
                        'Featured today',
                        featuredStory.genre,
                        featuredStory.language,
                        `${featuredStory.chapterCount} ch`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {featuredPool.length > 1 && (
                      <div className="flex shrink-0 items-center gap-1.5" role="tablist" aria-label="Featured stories">
                        {featuredPool.map((item) => {
                          const isActive = item.id === featuredStory.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              role="tab"
                              aria-selected={isActive}
                              aria-label={`Feature ${item.title}`}
                              onClick={() => setFeaturedId(item.id)}
                              className={`h-1 rounded-full transition-all duration-300 ${
                                isActive
                                  ? 'w-7 bg-teal-400'
                                  : 'w-3 bg-white/50 hover:bg-white/80'
                              }`}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Bottom row inside overlay: title/author/synopsis left, Start Reading button right */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-5">
                    <div className="min-w-0 flex-1 space-y-1 [text-shadow:0_1px_8px_rgba(0,0,0,0.65)]">
                      <h2 className="truncate font-display text-xl font-semibold leading-tight text-white sm:text-2xl">
                        {featuredStory.title}
                      </h2>
                      {featuredStory.authorName && (
                        <div className="text-xs text-slate-100/95">
                          by{' '}
                          <AuthorTooltip
                            authorName={featuredStory.authorName}
                            authorBio={featuredStory.authorBio}
                            authorId={featuredStory.ownerId}
                            currentUserId={currentUserId}
                            enableFollows={enableFollows}
                            isAuthenticated={isAuthenticated}
                            onRequireSignIn={onRequestSignIn}
                            stories={stories}
                            onOpenStory={onOpenStory}
                            tone="light"
                          />
                        </div>
                      )}
                      {featuredStory.synopsis && (
                        <p className="line-clamp-1 max-w-[56ch] text-xs text-slate-100/90">
                          {featuredStory.synopsis}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenStory(featuredStory.id)}
                      className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-lg bg-teal-800 px-5 py-2.5 text-sm font-semibold text-[#001E2B] shadow-md transition-colors hover:bg-teal-900 whitespace-nowrap sm:self-end"
                    >
                      Start Reading
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex h-[340px] w-full flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-100 sm:h-[380px] lg:h-[400px] dark:border-slate-800 dark:bg-slate-900">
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
          {readingStats && (
            <div
              className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-[#11161D]"
              data-testid="library-streak-strip"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                <Flame className="h-3.5 w-3.5" />
                {readingStats.currentStreak} day streak
              </span>
              <span className="text-slate-600 dark:text-slate-300">
                <strong className="font-mono">{readingStats.monthlyChaptersRead}</strong> /{' '}
                <strong className="font-mono">{readingStats.monthlyGoal}</strong> chapters this month
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {readingStats.totalWordsRead.toLocaleString()} words read
              </span>
            </div>
          )}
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

            {isAuthenticated && (
              <select
                value={shelfFilter}
                onChange={(e) => setShelfFilter(e.target.value as '' | BookshelfType)}
                aria-label="Filter by bookshelf"
                data-testid="library-shelf-filter"
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">All shelves</option>
                <option value="want_to_read">Want to Read</option>
                <option value="reading">Reading</option>
                <option value="favorites">Favorites</option>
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
                        ) : story.accessTier === 'premium' ? (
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
                        className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          story.accessTier === 'premium'
                            ? 'border-[#996515] bg-[#FFF2C7] text-[#996515] dark:border-[#B08D57] dark:bg-[#4A3820]/70 dark:text-[#F0D58A]'
                            : story.accessTier === 'freemium'
                            ? 'border-[#297d78] bg-[#CCFAF0] text-[#297d78] dark:border-[#53A69F] dark:bg-[#173F3C]/70 dark:text-[#A7E6DE]'
                            : 'border-[#F400A1] bg-[#FFB6C1]/70 text-[#B00068] dark:border-[#F400A1] dark:bg-[#542039]/70 dark:text-[#FF9BCB]'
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
                          authorId={story.ownerId}
                          currentUserId={currentUserId}
                          enableFollows={enableFollows}
                          isAuthenticated={isAuthenticated}
                          onRequireSignIn={onRequestSignIn}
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
