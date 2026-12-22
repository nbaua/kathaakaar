export interface RecentReadEntry {
  storyId: string;
  chapterId: string;
  chapterOrder: number;
  chapterTitle: string;
  scrollPct: number;
  updatedAt: number;
}

const STORAGE_KEY = 'kathaakaar-recent-reads';
const MAX_ENTRIES = 6;

export function loadRecentReads(): RecentReadEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentReadEntry =>
          item &&
          typeof item.storyId === 'string' &&
          typeof item.chapterId === 'string' &&
          typeof item.chapterOrder === 'number' &&
          typeof item.chapterTitle === 'string' &&
          typeof item.scrollPct === 'number' &&
          typeof item.updatedAt === 'number'
      )
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function saveRecentRead(entry: Omit<RecentReadEntry, 'updatedAt'>): void {
  try {
    const existing = loadRecentReads().filter((item) => item.storyId !== entry.storyId);
    const next: RecentReadEntry[] = [
      { ...entry, scrollPct: Math.max(0, Math.min(100, Math.round(entry.scrollPct))), updatedAt: Date.now() },
      ...existing,
    ].slice(0, MAX_ENTRIES);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}
