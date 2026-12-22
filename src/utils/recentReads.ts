export interface RecentReadEntry {
  storyId: string;
  chapterId: string;
  chapterOrder: number;
  chapterTitle: string;
  scrollPct: number;
  updatedAt: number;
}

export interface StoryReadState {
  readChapterIds: string[];
  manuallyRead: boolean;
  updatedAt: number;
}

export type ReadStateMap = Record<string, StoryReadState>;

export function isChapterMarkedRead(
  storyId: string,
  chapterId: string,
  readState: ReadStateMap
): boolean {
  const entry = readState[storyId];
  if (!entry) return false;
  return entry.manuallyRead || entry.readChapterIds.includes(chapterId);
}

export function getStoryReadProgress(
  story: { id: string; chapterCount: number },
  readState: ReadStateMap,
  chapterIds?: string[]
): { readCount: number; totalCount: number; isRead: boolean; pct: number } {
  const totalCount = chapterIds ? chapterIds.length : story.chapterCount;
  const entry = readState[story.id];
  if (!entry || totalCount <= 0) {
    return {
      readCount: 0,
      totalCount,
      isRead: Boolean(entry?.manuallyRead),
      pct: entry?.manuallyRead ? 100 : 0,
    };
  }
  if (entry.manuallyRead) {
    return { readCount: totalCount, totalCount, isRead: true, pct: 100 };
  }
  const readCount = chapterIds
    ? chapterIds.filter((id) => entry.readChapterIds.includes(id)).length
    : Math.min(totalCount, entry.readChapterIds.length);
  const isRead = readCount >= totalCount;
  const pct = Math.round((readCount / totalCount) * 100);
  return { readCount, totalCount, isRead, pct };
}
