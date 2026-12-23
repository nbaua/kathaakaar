import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { Chapter, OutlineItem, StoryDetail } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { ErrorBanner } from './ErrorBanner';

interface OutlineDrawerProps {
  story: StoryDetail;
  language: string;
  aiModel: string;
  promptText?: string;
  onDraftCreated: (
    chapter: Chapter,
    refreshedStory: StoryDetail,
    navigation: DraftNavigationChoice
  ) => void;
  onStorySynced?: (refreshedStory: StoryDetail) => void;
  onJumpToChapter: (chapterId: string) => void;
  onClose: () => void;
}

type DraftNavigationChoice = 'preview' | 'stay';

interface DraftFailureHistoryEntry {
  id: string;
  itemId: string;
  itemTitle: string;
  message: string;
  code?: string;
  occurredAt: string;
}

const normalizeTitleForMatch = (title: string): string =>
  title.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

const buildChaptersSignature = (chapters: Chapter[]): string =>
  chapters
    .map(
      (c) =>
        `${c.id}:${c.chapterOrder}:${c.title}:${c.kind}:${c.wordCount}:${c.isPublished !== false ? 1 : 0}:${c.hasUnpublishedDraft ? 1 : 0}`
    )
    .join('|');

const getDraftNavigationPreference = (storyId: string): DraftNavigationChoice | null => {
  try {
    const value = window.localStorage.getItem(`kathakaar:outline-draft-navigation:${storyId}`);
    return value === 'preview' || value === 'stay' ? value : null;
  } catch {
    return null;
  }
};

export function OutlineDrawer({
  story,
  language,
  aiModel,
  promptText = '',
  onDraftCreated,
  onStorySynced,
  onJumpToChapter,
  onClose,
}: OutlineDrawerProps) {
  const [items, setItems] = useState<OutlineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [chapterCount, setChapterCount] = useState(9);
  const [generating, setGenerating] = useState(false);
  const [draftingId, setDraftingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStage, setEditStage] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newStage, setNewStage] = useState('Developing');
  const [newSummary, setNewSummary] = useState('');
  const [error, setError] = useState<{ message: string; code?: string; retryable?: boolean } | null>(null);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<OutlineItem | null>(null);
  const [outlinePrompt, setOutlinePrompt] = useState(promptText);
  const [pendingDraftNavigation, setPendingDraftNavigation] = useState<{
    chapter: Chapter;
    story: StoryDetail;
  } | null>(null);
  const [rememberDraftNavigation, setRememberDraftNavigation] = useState(true);
  const [completedDraftId, setCompletedDraftId] = useState<string | null>(null);
  const [draftFailureHistory, setDraftFailureHistory] = useState<DraftFailureHistoryEntry[]>([]);
  const [pendingExistingConflict, setPendingExistingConflict] = useState<{
    item: OutlineItem;
    chapter: { id: string; title: string; chapterOrder: number; wordCount: number };
  } | null>(null);

  const chaptersSignature = buildChaptersSignature(story.chapters);
  const claimedChapterIds = new Set(
    items
      .map((it) => it.draftedChapterId)
      .filter((id): id is string => Boolean(id) && story.chapters.some((c) => c.id === id))
  );
  const resolveLinkedChapter = (item: OutlineItem): Chapter | null => {
    if (item.draftedChapterId) {
      const byId = story.chapters.find((c) => c.id === item.draftedChapterId);
      if (byId) return byId;
    }
    const norm = normalizeTitleForMatch(item.title);
    if (!norm) return null;
    const matches = story.chapters.filter((c) => {
      if (claimedChapterIds.has(c.id)) return false;
      const hasContent = c.wordCount > 0 || (c.content && c.content.trim().length > 0);
      return hasContent && normalizeTitleForMatch(c.title) === norm;
    });
    if (matches.length === 1) return matches[0];
    return matches.find((c) => c.chapterOrder === item.chapterOrder) ?? matches[0] ?? null;
  };
  const draftedCount = items.filter((item) => Boolean(resolveLinkedChapter(item))).length;
  const plannedCount = items.length - draftedCount;

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(`kathakaar:outline-draft-history:${story.id}`);
      setDraftFailureHistory(stored ? JSON.parse(stored) : []);
    } catch {
      setDraftFailureHistory([]);
    }
  }, [story.id]);

  const persistDraftFailureHistory = (entries: DraftFailureHistoryEntry[]) => {
    setDraftFailureHistory(entries);
    try {
      if (entries.length > 0) {
        window.localStorage.setItem(
          `kathakaar:outline-draft-history:${story.id}`,
          JSON.stringify(entries)
        );
      } else {
        window.localStorage.removeItem(`kathakaar:outline-draft-history:${story.id}`);
      }
    } catch {
      // Keep the in-memory history if browser storage is unavailable.
    }
  };

  const deleteDraftFailureEntry = (entryId: string) => {
    persistDraftFailureHistory(draftFailureHistory.filter((entry) => entry.id !== entryId));
  };

  const clearDraftFailureHistory = () => {
    persistDraftFailureHistory([]);
  };

  const recordDraftFailure = (item: OutlineItem, err: unknown) => {
    const apiError = err instanceof ApiError ? err : null;
    const entry: DraftFailureHistoryEntry = {
      id: `draft-failure-${Date.now()}`,
      itemId: item.id,
      itemTitle: item.title,
      message: err instanceof Error ? err.message : 'Failed to draft chapter from outline.',
      code: apiError?.code,
      occurredAt: new Date().toISOString(),
    };
    setDraftFailureHistory((current) => {
      const next = [entry, ...current].slice(0, 25);
      try {
        window.localStorage.setItem(`kathakaar:outline-draft-history:${story.id}`, JSON.stringify(next));
      } catch {
        // Keep the in-memory history if browser storage is unavailable.
      }
      return next;
    });
  };

  const completeDraftNavigation = (
    draft: { chapter: Chapter; story: StoryDetail },
    choice: DraftNavigationChoice
  ) => {
    if (rememberDraftNavigation) {
      try {
        window.localStorage.setItem(
          `kathakaar:outline-draft-navigation:${story.id}`,
          choice
        );
      } catch {
        // Navigation still works if storage is unavailable.
      }
    }
    setPendingDraftNavigation(null);
    onDraftCreated(draft.chapter, draft.story, choice);
  };

  useEffect(() => {
    setOutlinePrompt((current) => current || promptText);
  }, [promptText]);

  useEffect(() => {
    if (draftingId === null) return;
    const preventUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', preventUnload);
    return () => window.removeEventListener('beforeunload', preventUnload);
  }, [draftingId]);

  const syncNow = async (includeStory = true) => {
    setSyncing(true);
    try {
      const outlineRes = await api.syncOutline(story.id);
      setItems(outlineRes.outline);
      if (includeStory && onStorySynced) {
        if (outlineRes.story) {
          onStorySynced(outlineRes.story);
        } else {
          const storyRes = await api.getStory(story.id);
          if (storyRes?.story) {
            onStorySynced(storyRes.story);
          }
        }
      }
    } catch {
      // Keep current state if background sync fails
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    let active = true;
    setLoading((prev) => (items.length === 0 ? true : prev));
    api
      .listOutline(story.id)
      .then((res) => {
        if (!active) return;
        setItems(res.outline);
        if (
          res.story &&
          onStorySynced &&
          buildChaptersSignature(res.story.chapters) !== chaptersSignature
        ) {
          onStorySynced(res.story);
        }
      })
      .catch((err) => {
        if (active) {
          setError({
            message: err instanceof Error ? err.message : 'Unable to load outline.',
            retryable: true,
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [story.id, chaptersSignature]);

  const runGenerateOutline = async () => {
    if (!outlinePrompt.trim()) {
      setError({
        message: 'Enter a story prompt or populate blank chapter placeholders instead.',
        retryable: false,
      });
      return;
    }
    setConfirmRegen(false);
    setError(null);
    setGenerating(true);
    try {
      const res = await api.generateOutline({
        storyId: story.id,
        chapterCount,
        language,
        model: aiModel,
        prompt: outlinePrompt.trim() || undefined,
      });
      setItems(res.outline);
      if (res.story && onStorySynced) {
        onStorySynced(res.story);
      }
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Outline generation failed.',
        code: err instanceof ApiError ? err.code : undefined,
        retryable: err instanceof ApiError ? err.retryable : true,
      });
      void syncNow(true);
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerate = () => {
    if (items.length === 0 && !outlinePrompt.trim()) {
      setError({
        message: 'Enter a story prompt or populate blank chapter placeholders instead.',
        retryable: false,
      });
      return;
    }
    if (items.length > 0) {
      setConfirmRegen(true);
      return;
    }
    void runGenerateOutline();
  };

  const runDraft = async (
    item: OutlineItem,
    options?: { mode?: 'create' | 'replace' | 'append'; targetChapterId?: string }
  ) => {
    if (draftingId !== null) return;
    setPendingExistingConflict(null);
    setError(null);
    setDraftingId(item.id);
    try {
      const res = await api.draftOutlineChapter(item.id, {
        language,
        model: aiModel,
        mode: options?.mode,
        targetChapterId: options?.targetChapterId,
      });
      setItems(res.outline);
      setCompletedDraftId(item.id);
      window.setTimeout(() => setCompletedDraftId((current) => current === item.id ? null : current), 3500);
      const preference = getDraftNavigationPreference(story.id);
      if (preference) {
        onDraftCreated(res.chapter, res.story, preference);
      } else {
        setPendingDraftNavigation({ chapter: res.chapter, story: res.story });
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EXISTING_CONTENT') {
        const details = err.details as
          | { existingChapter?: { id: string; title: string; chapterOrder: number; wordCount: number } }
          | undefined;
        if (details?.existingChapter) {
          setPendingExistingConflict({ item, chapter: details.existingChapter });
          return;
        }
      }
      recordDraftFailure(item, err);
      setError({
        message: err instanceof Error ? err.message : 'Failed to draft chapter from outline.',
        code: err instanceof ApiError ? err.code : undefined,
        retryable: err instanceof ApiError ? err.retryable : true,
      });
      // Reconcile both outline and chapters with committed SQLite state after any failure/timeout
      void syncNow(true);
    } finally {
      setDraftingId(null);
    }
  };

  const handleDraft = (item: OutlineItem) => {
    if (draftingId !== null) return;
    const matched = resolveLinkedChapter(item);
    if (matched && (matched.wordCount > 0 || (matched.content && matched.content.trim().length > 0))) {
      setPendingExistingConflict({
        item,
        chapter: {
          id: matched.id,
          title: matched.title,
          chapterOrder: matched.chapterOrder,
          wordCount: matched.wordCount,
        },
      });
      return;
    }
    void runDraft(item);
  };

  const startEdit = (item: OutlineItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditStage(item.arcStage);
    setEditSummary(item.summary);
  };

  const saveEdit = async (itemId: string) => {
    try {
      const res = await api.updateOutlineItem(itemId, {
        title: editTitle.trim(),
        arcStage: editStage.trim(),
        summary: editSummary.trim(),
      });
      if (res.outline) {
        setItems(res.outline);
      } else {
        setItems((prev) => prev.map((it) => (it.id === res.item.id ? res.item : it)));
      }
      if (res.story && onStorySynced) {
        onStorySynced(res.story);
      }
      setEditingId(null);
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Could not update outline item.' });
    }
  };

  const performDelete = async (itemId: string) => {
    setConfirmDeleteItem(null);
    try {
      const res = await api.deleteOutlineItem(itemId);
      if (res.outline) {
        setItems(res.outline);
      } else {
        setItems((prev) =>
          prev
            .filter((it) => it.id !== itemId)
            .map((it, idx) => ({ ...it, chapterOrder: idx + 1 }))
        );
      }
      if (res.story && onStorySynced) {
        onStorySynced(res.story);
      }
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Could not remove outline item.' });
    }
  };

  const handleDelete = (item: OutlineItem) => {
    if (resolveLinkedChapter(item)) {
      setConfirmDeleteItem(item);
      return;
    }
    void performDelete(item.id);
  };

  const handleAdd = async () => {
    if (!newTitle.trim()) return;
    try {
      const res = await api.addOutlineItem(story.id, {
        title: newTitle.trim(),
        arcStage: newStage.trim() || 'Developing',
        summary: newSummary.trim(),
      });
      setItems(res.outline ?? [...items, res.item]);
      setNewTitle('');
      setNewSummary('');
      setAdding(false);
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Could not add outline beat.' });
    }
  };

  const handlePopulatePlaceholders = async () => {
    setError(null);
    try {
      const res = await api.populateOutlinePlaceholders(story.id, chapterCount);
      setItems(res.outline);
      if (res.story && onStorySynced) {
        onStorySynced(res.story);
      }
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Could not populate outline placeholders.' });
    }
  };

  const handleMoveOutlineItem = async (itemId: string, direction: 'up' | 'down') => {
    const index = items.findIndex((item) => item.id === itemId);
    const nextIndex = direction === 'up' ? index - 1 : index + 1;
    if (index < 0 || nextIndex < 0 || nextIndex >= items.length) return;
    const prevItems = items;
    const reordered = [...items];
    [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
    setItems(reordered);
    try {
      const res = await api.reorderOutline(story.id, reordered.map((item) => item.id));
      setItems(res.outline);
      if (res.story && onStorySynced) {
        onStorySynced(res.story);
      }
    } catch (err) {
      setItems(prevItems);
      setError({ message: err instanceof Error ? err.message : 'Could not reorder outline.' });
    }
  };

  return (
    <>
      {pendingExistingConflict && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="existing-content-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
            <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h2
                id="existing-content-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
              >
                Existing chapter content found
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Ch {String(pendingExistingConflict.chapter.chapterOrder).padStart(2, '0')} “{pendingExistingConflict.chapter.title}” already has{' '}
                <span className="font-mono font-medium">
                  {pendingExistingConflict.chapter.wordCount.toLocaleString()} words
                </span>
                . Choose how to proceed. A revision backup is automatically saved before replacing or appending.
              </p>
            </div>
            <div className="space-y-2 p-5">
              <button
                type="button"
                onClick={() =>
                  void runDraft(pendingExistingConflict.item, {
                    mode: 'append',
                    targetChapterId: pendingExistingConflict.chapter.id,
                  })
                }
                className="w-full rounded-lg border border-teal-700/40 bg-teal-50 px-4 py-2.5 text-left hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/30 dark:hover:bg-teal-950/50"
              >
                <span className="block text-sm font-semibold text-teal-900 dark:text-teal-200">
                  Append (merge) at end
                </span>
                <span className="mt-0.5 block text-xs text-teal-800/80 dark:text-teal-300/80">
                  Keep existing prose and add the new draft below a divider
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void runDraft(pendingExistingConflict.item, {
                    mode: 'replace',
                    targetChapterId: pendingExistingConflict.chapter.id,
                  })
                }
                className="w-full rounded-lg border border-amber-500/50 bg-amber-50/70 px-4 py-2.5 text-left hover:bg-amber-100/80 dark:border-amber-500/40 dark:bg-amber-950/30 dark:hover:bg-amber-950/50"
              >
                <span className="block text-sm font-semibold text-amber-950 dark:text-amber-200">
                  Overwrite / replace content
                </span>
                <span className="mt-0.5 block text-xs text-amber-900/80 dark:text-amber-300/80">
                  Replace this chapter’s text with the newly generated draft
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void runDraft(pendingExistingConflict.item, { mode: 'create' })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-left hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
              >
                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Create a separate new chapter
                </span>
                <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                  Leave the existing chapter untouched and add a new draft
                </span>
              </button>
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setPendingExistingConflict(null)}
                  className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {pendingDraftNavigation && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="draft-navigation-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
            <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h2
                id="draft-navigation-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
              >
                Chapter draft created
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Preview “{pendingDraftNavigation.chapter.title}” or stay here and continue planning the next chapter.
              </p>
            </div>
            <div className="space-y-4 p-6">
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => completeDraftNavigation(pendingDraftNavigation, 'preview')}
                  className="rounded-lg border border-teal-700/40 bg-teal-50 px-4 py-3 text-left hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/30 dark:hover:bg-teal-950/50"
                >
                  <span className="block text-sm font-semibold text-teal-900 dark:text-teal-200">Preview chapter</span>
                  <span className="mt-1 block text-xs text-teal-800/80 dark:text-teal-300/80">Open the Reader preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => completeDraftNavigation(pendingDraftNavigation, 'stay')}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-3 text-left hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                >
                  <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">Stay in outline</span>
                  <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">Continue generating chapters</span>
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={rememberDraftNavigation}
                  onChange={(e) => setRememberDraftNavigation(e.target.checked)}
                  className="rounded border-slate-300 accent-teal-700"
                />
                Remember my choice for this story
              </label>
            </div>
          </div>
        </div>
      )}
      {draftingId !== null && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px]"
          role="status"
          aria-live="polite"
          aria-label="Chapter generation in progress"
        >
          <div className="mx-4 flex max-w-sm items-center gap-3 rounded-xl border border-teal-700/30 bg-white px-5 py-4 shadow-xl dark:border-teal-500/30 dark:bg-[#12171E]">
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-teal-700 dark:text-teal-400" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Writing chapter…</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Please wait; outline controls are temporarily locked.</p>
            </div>
          </div>
        </div>
      )}
      <div
        className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="outline-drawer-title"
      >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0F141A]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="outline-drawer-title"
              className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50"
            >
              Story Outline
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {story.title}
              {items.length > 0 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {draftedCount} drafted · {plannedCount} planned
                  </span>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={draftingId !== null || syncing}
              onClick={() => void syncNow(true)}
              aria-label="Sync outline with chapters"
              title="Re-sync outline and chapters"
              className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              disabled={draftingId !== null}
              onClick={onClose}
              aria-label="Close outline"
              className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-800 dark:bg-[#0B0F14]">
          <div className="flex items-center gap-2">
            <label htmlFor="outline-count" className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Chapters
            </label>
            <select
              id="outline-count"
              value={chapterCount}
              disabled={draftingId !== null}
              onChange={(e) => setChapterCount(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {[3, 6, 9, 12, 15].map((n) => (
                <option key={n} value={n}>
                  {n === 3 ? '3 chapters' : `${n} chapters`}
                </option>
              ))}
            </select>
            {items.length > 0 && (
              <button
                type="button"
                disabled={generating || draftingId !== null}
                onClick={() => void handleGenerate()}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Regenerate Outline
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={draftingId !== null}
            onClick={() => setAdding((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Beat
          </button>
        </div>

        {/* Body */}
        <div className="studio-scroll flex-1 space-y-3 overflow-y-auto px-6 py-5">
          {error && (
            <ErrorBanner
              message={error.message}
              code={error.code}
              retryable={error.retryable}
              onRetry={() => void handleGenerate()}
              onDismiss={() => setError(null)}
            />
          )}

          {adding && (
            <div className="space-y-2.5 rounded-lg border border-teal-700/30 bg-teal-50/40 p-4 dark:border-teal-500/30 dark:bg-teal-950/20">
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Chapter title"
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={newStage}
                  onChange={(e) => setNewStage(e.target.value)}
                  placeholder="Arc stage"
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <textarea
                rows={2}
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                placeholder="Key events or turning points for this chapter…"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdding(false)}
                  className="rounded border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!newTitle.trim()}
                  onClick={() => void handleAdd()}
                  className="rounded bg-teal-800 px-3 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-teal-600"
                >
                  Save Beat
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 animate-pulse rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center dark:border-slate-700">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Start your story outline
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Enter a story prompt to generate a story outline, or populate blank chapter placeholders.
              </p>
              <textarea
                rows={8}
                value={outlinePrompt}
                onChange={(e) => setOutlinePrompt(e.target.value)}
                placeholder="Enter the story premise, desired direction, characters, or opening idea…"
                className="mx-auto mt-3 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-left text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  disabled={!outlinePrompt.trim() || generating}
                  onClick={() => void runGenerateOutline()}
                  className="rounded-md bg-teal-800 px-3 py-2 text-xs font-medium text-white disabled:opacity-50 dark:bg-teal-600"
                >
                  {generating ? 'Generating…' : 'Generate Outline'}
                </button>
                <button
                  type="button"
                  onClick={() => void handlePopulatePlaceholders()}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  Populate {chapterCount} blank chapters
                </button>
              </div>
            </div>
          ) : (
            items.map((item, index) => {
              const isEditing = editingId === item.id;
              const linkedChapter = resolveLinkedChapter(item);
              const isDrafted = Boolean(linkedChapter);

              return (
                <div
                  key={item.id}
                  className={`rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#12171E] dark:hover:border-slate-700 ${
                    completedDraftId === item.id ? 'outline-draft-complete' : ''
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="grid gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={editStage}
                          onChange={(e) => setEditStage(e.target.value)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <textarea
                        rows={3}
                        value={editSummary}
                        onChange={(e) => setEditSummary(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveEdit(item.id)}
                          className="inline-flex items-center gap-1 rounded bg-teal-800 px-3 py-1 text-xs font-medium text-white dark:bg-teal-600"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono tabular-nums">
                              Ch {String(item.chapterOrder).padStart(2, '0')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.arcStage}</span>
                            {isDrafted ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    linkedChapter?.isPublished === false || item.chapterIsPublished === false
                                      ? 'font-medium text-amber-700 dark:text-amber-400'
                                      : 'font-medium text-teal-800 dark:text-teal-400'
                                  }
                                >
                                  {linkedChapter?.isPublished === false || item.chapterIsPublished === false
                                    ? 'Draft'
                                    : 'Published'}
                                </span>
                                {!(linkedChapter?.isPublished === false || item.chapterIsPublished === false) &&
                                  (linkedChapter?.hasUnpublishedDraft || item.chapterHasUnpublishedDraft) && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-medium text-amber-700 dark:text-amber-400">
                                        Draft edits
                                      </span>
                                    </>
                                  )}
                              </>
                            ) : (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Planned</span>
                              </>
                            )}
                          </div>
                          <h3 className="mt-1 font-display text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">
                            {item.title}
                          </h3>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => void handleMoveOutlineItem(item.id, 'up')}
                            aria-label={`Move ${item.title} up`}
                            title="Move up"
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={index === items.length - 1}
                            onClick={() => void handleMoveOutlineItem(item.id, 'down')}
                            aria-label={`Move ${item.title} down`}
                            title="Move down"
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            aria-label="Edit outline beat"
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            aria-label="Delete outline beat"
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {item.summary && (
                        <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {item.summary}
                        </p>
                      )}

                      <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                        {isDrafted && linkedChapter ? (
                          <>
                            <button
                              type="button"
                              disabled={draftingId !== null}
                              onClick={() => handleDraft(item)}
                              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <RefreshCw className={`h-3 w-3 ${draftingId === item.id ? 'animate-spin' : ''}`} />
                              Rewrite / Append
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onJumpToChapter(linkedChapter.id);
                                onClose();
                              }}
                              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                              Preview Chapter
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={draftingId !== null}
                            onClick={() => handleDraft(item)}
                            className="inline-flex items-center gap-1.5 rounded bg-teal-800 px-3 py-1 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                          >
                            {draftingId === item.id && <Loader2 className="h-3 w-3 animate-spin" />}
                            Write Chapter
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
          {draftFailureHistory.length > 0 && (
            <details className="rounded-lg border border-red-200 bg-red-50/40 p-3 dark:border-red-900/60 dark:bg-red-950/20">
              <summary className="cursor-pointer text-xs font-semibold text-red-800 dark:text-red-300">
                Draft failure history ({draftFailureHistory.length})
              </summary>
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={clearDraftFailureHistory}
                  className="rounded px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-950/50"
                >
                  Clear all
                </button>
              </div>
              <div className="mt-3 space-y-3">
                {draftFailureHistory.map((entry) => (
                  <div key={entry.id} className="flex items-start gap-3 rounded border border-red-200/70 bg-white p-3 dark:border-red-900/60 dark:bg-[#12171E]">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {entry.itemTitle}
                      </p>
                      <p className="mt-1 text-xs text-red-700 dark:text-red-300">{entry.message}</p>
                      <p className="mt-1 font-mono text-[10px] text-slate-400">
                        {new Date(entry.occurredAt).toLocaleString()}
                        {entry.code ? ` · ${entry.code}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteDraftFailureEntry(entry.id)}
                      aria-label={`Delete failure for ${entry.itemTitle}`}
                      title="Delete entry"
                      className="shrink-0 rounded p-1.5 text-slate-400 hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      </div>
      </div>

      {confirmRegen && (
        <ConfirmDialog
          title="Hey, are you sure?"
          message="Replacing the outline will update your planned beats while keeping already-drafted chapters linked."
          confirmLabel="Replace Outline"
          destructive={false}
          busy={generating}
          onConfirm={() => void runGenerateOutline()}
          onCancel={() => setConfirmRegen(false)}
        />
      )}

      {confirmDeleteItem && (
        <ConfirmDialog
          title="Delete outline chapter?"
          message={`"${confirmDeleteItem.title}" is linked to a drafted chapter. Removing it will also delete that chapter from your story so the outline and chapters stay in sync.`}
          confirmLabel="Delete Both"
          destructive
          busy={false}
          onConfirm={() => void performDelete(confirmDeleteItem.id)}
          onCancel={() => setConfirmDeleteItem(null)}
        />
      )}
    </>
  );
}
