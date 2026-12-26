import React, { useCallback, useEffect, useRef, useState } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import {
  Bold,
  Check,
  History,
  ImagePlus,
  Italic,
  Loader2,
  Maximize2,
  PenLine,
  RotateCcw,
  Save,
  Scissors,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { api, ApiError } from '../api';
import { countWords } from '../types';
import type {
  Chapter,
  ChapterRevision,
  ExpansionDepth,
  ParagraphToolMode,
  Story,
  StoryDetail,
} from '../types';
import { ErrorBanner } from './ErrorBanner';
import { EditorHelpGuide } from './EditorHelpGuide';

// Configure Monaco locally so it loads reliably with zero external CDN requests
if (typeof self !== 'undefined') {
  (self as unknown as { MonacoEnvironment?: unknown }).MonacoEnvironment = {
    getWorker() {
      return new editorWorker();
    },
  };
}
loader.config({ monaco });

interface SelectionSnapshot {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
  text: string;
  isCurrentParagraphFallback: boolean;
}

interface PendingReplacement {
  mode: ParagraphToolMode;
  originalText: string;
  proposedText: string;
  range: monaco.IRange;
}

interface UndoEntry {
  beforeContent: string;
  label: string;
}

interface MonacoChapterEditorProps {
  story: Story;
  chapter: Chapter;
  theme: 'light' | 'dark';
  language: string;
  aiModel: string;
  onChapterUpdated: (updated: Chapter) => void;
  onStoryUpdated?: (story: StoryDetail, notice?: string) => void;
  onOpenSvgModal: () => void;
  insertSvgRequest: { svg: string; nonce: number } | null;
  onSvgInserted: () => void;
  onRequestSplit: (startLineNumber: number, selectedText: string, content: string) => void;
  helpOpen: boolean;
  onHelpOpenChange: (open: boolean) => void;
}

export function MonacoChapterEditor({
  story,
  chapter,
  theme,
  language,
  aiModel,
  onChapterUpdated,
  onStoryUpdated,
  onOpenSvgModal,
  insertSvgRequest,
  onSvgInserted,
  onRequestSplit,
  helpOpen,
  onHelpOpenChange,
}: MonacoChapterEditorProps) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<{ chapterId: string; title: string; fallbackTitle: string; content: string } | null>(null);
  const mountedChapterIdRef = useRef<string>(chapter.id);
  const onChapterUpdatedRef = useRef(onChapterUpdated);
  onChapterUpdatedRef.current = onChapterUpdated;

  const [title, setTitle] = useState(chapter.draftTitle ?? chapter.title);
  const [content, setContent] = useState(chapter.draftContent ?? chapter.content);
  const [isPublished, setIsPublished] = useState<boolean>(chapter.isPublished !== false);
  const [hasUnpublishedDraft, setHasUnpublishedDraft] = useState<boolean>(
    Boolean(chapter.hasUnpublishedDraft)
  );
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [savingAction, setSavingAction] = useState<'draft' | 'publish' | 'unpublish' | 'discard' | null>(null);
  const [pendingUnpublishLast, setPendingUnpublishLast] = useState<{
    title: string;
    content: string;
    note?: string;
    message: string;
    omitContentIfClean?: boolean;
  } | null>(null);
  const [selectionInfo, setSelectionInfo] = useState<SelectionSnapshot | null>(null);
  const [splitHint, setSplitHint] = useState<string | null>(null);

  const [toolInstruction, setToolInstruction] = useState('');
  const [expansionDepth, setExpansionDepth] = useState<ExpansionDepth>('rich');
  const [runningTool, setRunningTool] = useState<ParagraphToolMode | null>(null);
  const [pending, setPending] = useState<PendingReplacement | null>(null);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [toolError, setToolError] = useState<{
    message: string;
    code?: string;
    retryable?: boolean;
    lastMode?: ParagraphToolMode;
  } | null>(null);

  const [showRevisions, setShowRevisions] = useState(false);
  const [revisions, setRevisions] = useState<ChapterRevision[]>([]);
  const [loadingRevisions, setLoadingRevisions] = useState(false);

  // Sync when active chapter changes (and flush any pending autosave for the previous chapter)
  useEffect(() => {
    const pendingToFlush = pendingSaveRef.current;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingToFlush && pendingToFlush.chapterId !== chapter.id) {
      pendingSaveRef.current = null;
      void api
        .updateChapter(pendingToFlush.chapterId, {
          title: pendingToFlush.title.trim() || pendingToFlush.fallbackTitle,
          content: pendingToFlush.content,
          saveAsDraft: true,
        })
        .then(({ chapter: updated }) => onChapterUpdatedRef.current(updated))
        .catch(() => {
          // best-effort flush on chapter switch
        });
    }

    mountedChapterIdRef.current = chapter.id;
    setTitle(chapter.draftTitle ?? chapter.title);
    setContent(chapter.draftContent ?? chapter.content);
    setIsPublished(chapter.isPublished !== false);
    setHasUnpublishedDraft(Boolean(chapter.hasUnpublishedDraft));
    setSaveState('saved');
    setSavingAction(null);
    setPending(null);
    setUndoStack([]);
    setToolError(null);
    setShowRevisions(false);
  }, [chapter.id]);

  // Also sync if chapter content, draft, title, or publish state changed externally
  useEffect(() => {
    const incomingTitle = chapter.draftTitle ?? chapter.title;
    const incomingContent = chapter.draftContent ?? chapter.content;
    if (saveState === 'saved' && incomingContent !== content) {
      setContent(incomingContent);
    }
    if (saveState === 'saved' && incomingTitle !== title) {
      setTitle(incomingTitle);
    }
    const nextPub = chapter.isPublished !== false;
    if (saveState === 'saved' && nextPub !== isPublished) {
      setIsPublished(nextPub);
    }
    const nextHasDraft = Boolean(chapter.hasUnpublishedDraft);
    if (saveState === 'saved' && nextHasDraft !== hasUnpublishedDraft) {
      setHasUnpublishedDraft(nextHasDraft);
    }
  }, [
    chapter.updatedAt,
    chapter.draftUpdatedAt,
    chapter.title,
    chapter.content,
    chapter.draftTitle,
    chapter.draftContent,
    chapter.isPublished,
    chapter.hasUnpublishedDraft,
  ]);

  const persistChapter = useCallback(
    async (
      nextTitle: string,
      nextContent: string,
      saveRevisionNote?: string,
      options?: { isPublished?: boolean; unpublishStory?: boolean; saveAsDraft?: boolean; omitContentIfClean?: boolean }
    ) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const hadPendingLocalEdits = Boolean(pendingSaveRef.current);
      pendingSaveRef.current = null;
      const targetChapterId = chapter.id;
      const fallbackTitle = chapter.draftTitle ?? chapter.title;

      if (options?.isPublished === true && nextContent.trim().length === 0) {
        setToolError({
          message: 'Add content to this chapter before publishing it.',
          code: 'EMPTY_CHAPTER',
          retryable: false,
        });
        return;
      }
      const action: 'draft' | 'publish' | 'unpublish' =
        options?.isPublished === true
          ? 'publish'
          : options?.isPublished === false
          ? 'unpublish'
          : 'draft';
      setSavingAction(action);
      setSaveState('saving');
      try {
        const omitBody = Boolean(options?.omitContentIfClean && !hadPendingLocalEdits);
        const res = await api.updateChapter(targetChapterId, {
          ...(omitBody
            ? {}
            : {
                title: nextTitle.trim() || fallbackTitle,
                content: nextContent,
              }),
          isPublished: options?.isPublished,
          unpublishStory: options?.unpublishStory,
          saveAsDraft: options?.isPublished !== undefined ? undefined : options?.saveAsDraft ?? true,
          saveRevisionNote,
        });
        const updated = res.chapter;
        onChapterUpdatedRef.current(updated);
        if (res.story && onStoryUpdated) {
          const notice = res.storyMovedToDraft
            ? `Moved "${updated.title}" and story to Draft.`
            : res.freemiumAdjusted
            ? 'Moved chapter to Draft. Another published chapter was set free to keep the 20% freemium minimum.'
            : undefined;
          onStoryUpdated(res.story, notice);
        }
        if (mountedChapterIdRef.current === targetChapterId) {
          setTitle(updated.draftTitle ?? updated.title);
          setContent(updated.draftContent ?? updated.content);
          setIsPublished(updated.isPublished !== false);
          setHasUnpublishedDraft(Boolean(updated.hasUnpublishedDraft));
          setSaveState('saved');
          setPendingUnpublishLast(null);
        }
      } catch (err) {
        if (mountedChapterIdRef.current === targetChapterId) {
          if (err instanceof ApiError && err.code === 'LAST_PUBLISHED_CHAPTER') {
            setSaveState('saved');
            setPendingUnpublishLast({
              title: nextTitle,
              content: nextContent,
              note: saveRevisionNote,
              message: err.message,
              omitContentIfClean: !hadPendingLocalEdits,
            });
            return;
          }
          if (hadPendingLocalEdits) {
            pendingSaveRef.current = {
              chapterId: targetChapterId,
              title: nextTitle,
              fallbackTitle,
              content: nextContent,
            };
            setSaveState('dirty');
          } else {
            setSaveState('saved');
          }
          const message = err instanceof Error ? err.message : 'Failed to save chapter.';
          setToolError({ message, code: err instanceof ApiError ? err.code : undefined, retryable: false });
        }
      } finally {
        if (mountedChapterIdRef.current === targetChapterId) {
          setSavingAction(null);
        }
      }
    },
    [chapter.id, chapter.title, chapter.draftTitle, onStoryUpdated]
  );

  const handleDiscardDraft = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingSaveRef.current = null;
    const targetChapterId = chapter.id;
    setSavingAction('discard');
    setSaveState('saving');
    try {
      const { chapter: updated } = await api.updateChapter(targetChapterId, { discardDraft: true });
      onChapterUpdatedRef.current(updated);
      if (mountedChapterIdRef.current === targetChapterId) {
        setTitle(updated.title);
        setContent(updated.content);
        setIsPublished(updated.isPublished !== false);
        setHasUnpublishedDraft(false);
        setSaveState('saved');
      }
    } catch (err) {
      if (mountedChapterIdRef.current === targetChapterId) {
        setSaveState('dirty');
        const message = err instanceof Error ? err.message : 'Could not discard draft edits.';
        setToolError({ message, code: err instanceof ApiError ? err.code : undefined, retryable: false });
      }
    } finally {
      if (mountedChapterIdRef.current === targetChapterId) {
        setSavingAction(null);
      }
    }
  }, [chapter.id]);

  const scheduleAutosave = useCallback(
    (nextTitle: string, nextContent: string) => {
      pendingSaveRef.current = {
        chapterId: chapter.id,
        title: nextTitle,
        fallbackTitle: chapter.draftTitle ?? chapter.title,
        content: nextContent,
      };
      setSaveState('dirty');
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        void persistChapter(nextTitle, nextContent, undefined, { saveAsDraft: true });
      }, 900);
    },
    [chapter.id, chapter.title, chapter.draftTitle, persistChapter]
  );

  // Flush any pending draft autosave on unmount (e.g., switching to Reader/Library or switching chapter key)
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const pendingToFlush = pendingSaveRef.current;
      if (pendingToFlush) {
        pendingSaveRef.current = null;
        void api
          .updateChapter(pendingToFlush.chapterId, {
            title: pendingToFlush.title.trim() || pendingToFlush.fallbackTitle,
            content: pendingToFlush.content,
            saveAsDraft: true,
          })
          .then(({ chapter: updated }) => onChapterUpdatedRef.current(updated))
          .catch(() => {
            // best-effort flush on unmount
          });
      }
    };
  }, []);

  // Handle inserting SVG illustration plate from modal
  useEffect(() => {
    if (!insertSvgRequest) return;
    const editor = editorRef.current;
    const block = `\n\n\`\`\`svg\n${insertSvgRequest.svg}\n\`\`\`\n\n`;
    if (editor) {
      const model = editor.getModel();
      const pos = editor.getPosition() ?? (model ? model.getFullModelRange().getEndPosition() : { lineNumber: 1, column: 1 });
      const range = new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column);
      editor.executeEdits('svg-insert', [{ range, text: block, forceMoveMarkers: true }]);
      const nextVal = editor.getValue();
      setContent(nextVal);
      void persistChapter(title, nextVal, 'Inserted SVG illustration plate', { saveAsDraft: true });
    } else {
      const nextVal = `${content}${block}`;
      setContent(nextVal);
      void persistChapter(title, nextVal, 'Inserted SVG illustration plate', { saveAsDraft: true });
    }
    onSvgInserted();
  }, [insertSvgRequest]);

  const computeSelection = useCallback((): SelectionSnapshot | null => {
    const editor = editorRef.current;
    if (!editor) return null;
    const model = editor.getModel();
    const sel = editor.getSelection();
    if (!model || !sel) return null;

    if (!sel.isEmpty()) {
      const text = model.getValueInRange(sel);
      if (text.trim()) {
        return {
          startLineNumber: sel.startLineNumber,
          startColumn: sel.startColumn,
          endLineNumber: sel.endLineNumber,
          endColumn: sel.endColumn,
          text,
          isCurrentParagraphFallback: false,
        };
      }
    }

    // Fallback: select the paragraph at the cursor line
    const lineCount = model.getLineCount();
    const cursorLine = sel.positionLineNumber;
    if (!model.getLineContent(cursorLine).trim()) return null;

    let startLine = cursorLine;
    while (startLine > 1 && model.getLineContent(startLine - 1).trim()) {
      startLine--;
    }
    let endLine = cursorLine;
    while (endLine < lineCount && model.getLineContent(endLine + 1).trim()) {
      endLine++;
    }
    const endCol = model.getLineMaxColumn(endLine);
    const range = new monaco.Range(startLine, 1, endLine, endCol);
    const text = model.getValueInRange(range);
    if (!text.trim()) return null;

    return {
      startLineNumber: startLine,
      startColumn: 1,
      endLineNumber: endLine,
      endColumn: endCol,
      text,
      isCurrentParagraphFallback: true,
    };
  }, []);

  const handleMount = (editor: monaco.editor.IStandaloneCodeEditor) => {
    editorRef.current = editor;
    editor.onDidChangeCursorSelection(() => {
      setSelectionInfo(computeSelection());
    });
    setSelectionInfo(computeSelection());
  };

  const wrapSelection = (before: string, after: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    const model = editor.getModel();
    const sel = editor.getSelection();
    if (!model || !sel) return;
    const selectedText = model.getValueInRange(sel);
    const nextText = selectedText ? `${before}${selectedText}${after}` : `${before}text${after}`;
    editor.executeEdits('format', [{ range: sel, text: nextText, forceMoveMarkers: true }]);
    const updatedVal = editor.getValue();
    setContent(updatedVal);
    scheduleAutosave(title, updatedVal);
    editor.focus();
  };

  const handleRunParagraphTool = async (mode: ParagraphToolMode) => {
    const snap = computeSelection();
    if (!snap) {
      setToolError({
        message: 'Place your cursor inside a paragraph or highlight the text you want to rewrite or expand.',
        retryable: false,
      });
      return;
    }

    setToolError(null);
    setRunningTool(mode);
    setSelectionInfo(snap);

    try {
      const result = await api.runParagraphTool({
        storyId: story.id,
        mode,
        selectedText: snap.text,
        surroundingContext: content.slice(0, 2000),
        instruction: toolInstruction,
        expansionDepth,
        language,
        model: aiModel,
      });

      setPending({
        mode,
        originalText: result.originalText,
        proposedText: result.generatedText,
        range: {
          startLineNumber: snap.startLineNumber,
          startColumn: snap.startColumn,
          endLineNumber: snap.endLineNumber,
          endColumn: snap.endColumn,
        },
      });
    } catch (err) {
      setToolError({
        message: err instanceof Error ? err.message : 'Paragraph tool failed. Please retry.',
        code: err instanceof ApiError ? err.code : undefined,
        retryable: err instanceof ApiError ? err.retryable : true,
        lastMode: mode,
      });
    } finally {
      setRunningTool(null);
    }
  };

  const handleApplyReplacement = async () => {
    if (!pending) return;
    const editor = editorRef.current;
    const beforeContent = content;

    setUndoStack((prev) => [
      {
        beforeContent,
        label: pending.mode === 'expander' ? 'Paragraph expansion' : 'Paragraph generation',
      },
      ...prev.slice(0, 14),
    ]);

    let nextContent = content;
    if (editor) {
      editor.executeEdits('ai-replace', [
        {
          range: pending.range,
          text: pending.proposedText,
          forceMoveMarkers: true,
        },
      ]);
      nextContent = editor.getValue();
    } else if (content.includes(pending.originalText)) {
      nextContent = content.replace(pending.originalText, pending.proposedText);
    }

    setContent(nextContent);
    setPending(null);
    await persistChapter(
      title,
      nextContent,
      pending.mode === 'expander' ? 'Before paragraph expansion' : 'Before paragraph generation',
      { saveAsDraft: true }
    );
  };

  const handleUndoLast = async () => {
    if (undoStack.length === 0) return;
    const [latest, ...rest] = undoStack;
    setUndoStack(rest);
    setContent(latest.beforeContent);
    await persistChapter(title, latest.beforeContent, `Undid ${latest.label.toLowerCase()}`, {
      saveAsDraft: true,
    });
  };

  const toggleRevisions = async () => {
    if (showRevisions) {
      setShowRevisions(false);
      return;
    }
    setShowRevisions(true);
    setLoadingRevisions(true);
    try {
      const { revisions: list } = await api.listRevisions(chapter.id);
      setRevisions(list);
    } catch {
      setRevisions([]);
    } finally {
      setLoadingRevisions(false);
    }
  };

  const handleRestoreRevision = async (revisionId: string) => {
    try {
      const { chapter: restored } = await api.restoreRevision(chapter.id, revisionId);
      setUndoStack((prev) => [{ beforeContent: content, label: 'Revision restore' }, ...prev.slice(0, 14)]);
      setTitle(restored.draftTitle ?? restored.title);
      setContent(restored.draftContent ?? restored.content);
      setIsPublished(restored.isPublished !== false);
      setHasUnpublishedDraft(Boolean(restored.hasUnpublishedDraft));
      onChapterUpdated(restored);
      setSaveState('saved');
      setShowRevisions(false);
    } catch (err) {
      setToolError({
        message: err instanceof Error ? err.message : 'Could not restore revision.',
        retryable: false,
      });
    }
  };

  const wordTotal = countWords(content);

  const startEditorTour = useCallback(() => {
    onHelpOpenChange(false);
    window.setTimeout(() => {
      driver({
        showProgress: true,
        smoothScroll: true,
        stagePadding: 8,
        stageRadius: 8,
        popoverClass: `kk-driver ${theme === 'dark' ? 'kk-driver-dark' : ''}`,
        steps: [
          {
            element: '#editor-export',
            popover: { title: 'Export', description: 'Export the story or chapter using the workspace export formats and options.' },
          },
          {
            element: '#editor-help-tour',
            popover: { title: 'Help & Tour', description: 'Open this detailed guide or launch the tour again at any time.' },
          },
          {
            element: '#editor-prompt-toggle',
            popover: { title: 'Story prompt panel', description: 'Show or hide the prompt, saved-prompt controls, continuation actions, and draft-from-prompt actions.' },
          },
          {
            element: '#editor-prompt-panel',
            popover: { title: 'Prompt and generation controls', description: 'Load or save prompts, continue the active chapter, brainstorm next paths, or draft a new chapter, plot twist, or character arc.' },
          },
          {
            element: '#editor-title-save',
            popover: {
              title: 'Chapter title, draft & publish',
              description: 'All edits autosave into a private draft buffer. Readers keep seeing the earlier published version until you click Publish.',
            },
          },
          {
            element: '#editor-formatting-toolbar',
            popover: {
              title: 'Formatting and illustration tools',
              description: 'Apply Markdown/HTML emphasis, embed an SVG illustration, or undo a tracked editor action.',
            },
          },
          {
            element: '#editor-embed-svg',
            popover: { title: 'Embed SVG', description: 'Open the SVG illustration workflow and insert the resulting fenced SVG block.' },
          },
          {
            element: '#editor-ai-tools',
            popover: {
              title: 'AI paragraph tools',
              description: 'Add optional direction and expansion depth, then target a selection or the paragraph under your cursor.',
            },
          },
          {
            element: '#editor-ai-direction',
            popover: { title: 'Optional direction', description: 'Add a short instruction to guide paragraph generation or expansion.' },
          },
          {
            element: '#editor-ai-depth',
            popover: { title: 'Expansion depth', description: 'Choose Gentle, Rich, or Immersive detail for paragraph expansion.' },
          },
          {
            element: '#editor-ai-generator',
            popover: { title: 'Paragraph Generator', description: 'Create a paragraph proposal for the selected text or active paragraph, ready for review.' },
          },
          {
            element: '#editor-ai-expander',
            popover: { title: 'Paragraph Expander', description: 'Expand the selected text or active paragraph at the chosen depth, with optional direction.' },
          },
          {
            element: '#editor-selection-status',
            popover: {
              title: 'Active text target',
              description: 'This status confirms whether selected text or the active paragraph will be used by the AI tools.',
            },
          },
          {
            element: '#editor-canvas',
            popover: {
              title: 'Writing canvas',
              description: 'Write or edit chapter Markdown in Monaco. Use normal editor shortcuts and place the caret to target a paragraph.',
            },
          },
          {
            element: '#editor-history',
            popover: {
              title: 'Revision history',
              description: 'Open History to browse snapshots, review their notes and dates, and restore or undo a revision.',
            },
          },
        ],
      }).drive();
    }, 120);
  }, [theme, onHelpOpenChange]);

  return (
    <div className="flex h-full min-h-[620px] flex-1 flex-col bg-white dark:bg-[#0B0F14]">
      {/* Chapter Header & Save Bar */}
      <div id="editor-title-save" className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 lg:px-6 dark:border-slate-800">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
            Ch {String(chapter.chapterOrder).padStart(2, '0')}
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              const nextTitle = e.target.value;
              setTitle(nextTitle);
              scheduleAutosave(nextTitle, content);
            }}
            aria-label="Chapter title"
            className="min-w-0 flex-1 border-b border-transparent bg-transparent font-display text-xl font-semibold text-slate-900 focus:border-teal-700 focus:outline-none dark:text-slate-50 dark:focus:border-teal-400"
          />
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span
            className={`font-medium ${
              isPublished
                ? 'text-teal-700 dark:text-teal-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {isPublished ? 'Published' : 'Draft'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{wordTotal.toLocaleString()} words</span>
          <span aria-hidden="true">·</span>
          <span
            className={
              saveState === 'saved' && hasUnpublishedDraft && isPublished
                ? 'font-medium text-amber-700 dark:text-amber-400'
                : ''
            }
          >
            {saveState === 'saving'
              ? savingAction === 'publish'
                ? 'Publishing…'
                : savingAction === 'unpublish'
                ? 'Unpublishing…'
                : savingAction === 'discard'
                ? 'Discarding…'
                : 'Saving draft…'
              : saveState === 'dirty'
              ? 'Unsaved edits'
              : hasUnpublishedDraft
              ? 'Draft saved'
              : isPublished
              ? 'Published'
              : 'Draft saved'}
          </span>
          {isPublished && hasUnpublishedDraft && (
            <button
              type="button"
              disabled={saveState === 'saving'}
              onClick={() => void handleDiscardDraft()}
              title="Revert editor back to the last published version"
              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/50"
            >
              <RotateCcw className="h-3 w-3" />
              Discard draft
            </button>
          )}
          <button
            type="button"
            disabled={saveState === 'saving'}
            onClick={() => void persistChapter(title, content, 'Saved draft', { saveAsDraft: true })}
            className="ml-1 inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Save className="h-3.5 w-3.5" />
            Save Draft
          </button>
          {(() => {
            const showPublish =
              savingAction === 'publish'
                ? true
                : savingAction === 'unpublish'
                ? false
                : !isPublished || hasUnpublishedDraft || saveState === 'dirty';
            return showPublish ? (
              <button
                type="button"
                disabled={saveState === 'saving'}
                onClick={() => void persistChapter(title, content, 'Published chapter', { isPublished: true })}
                className="inline-flex items-center gap-1 rounded bg-teal-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <Check className="h-3.5 w-3.5" />
                Publish
              </button>
            ) : (
              <button
                type="button"
                disabled={saveState === 'saving'}
                title="Hide this chapter from readers and return it to Draft"
                onClick={() =>
                  void persistChapter(title, content, 'Unpublished chapter', {
                    isPublished: false,
                    omitContentIfClean: true,
                  })
                }
                className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50 disabled:opacity-50 whitespace-nowrap dark:border-amber-700/70 dark:bg-slate-900 dark:text-amber-300 dark:hover:bg-amber-950/40"
              >
                Unpublish
              </button>
            );
          })()}
          <button
            type="button"
            onClick={toggleRevisions}
            id="editor-history"
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <History className="h-3.5 w-3.5" />
            History
          </button>
        </div>
      </div>

      {/* Formatting + Monaco AI Paragraph Toolbar */}
      <div id="editor-formatting-toolbar" className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5 lg:px-6 dark:border-slate-800 dark:bg-[#10151C]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => wrapSelection('**', '**')}
            id="editor-format-bold"
            title="Bold"
            aria-label="Bold selection"
            className="rounded p-1.5 text-slate-700 hover:bg-slate-200/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => wrapSelection('*', '*')}
            id="editor-format-italic"
            title="Italic"
            aria-label="Italic selection"
            className="rounded p-1.5 text-slate-700 hover:bg-slate-200/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => wrapSelection('<u>', '</u>')}
            id="editor-format-underline"
            title="Underline"
            aria-label="Underline selection"
            className="rounded p-1.5 text-slate-700 hover:bg-slate-200/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Underline className="h-3.5 w-3.5" />
          </button>
          <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
          <button
            type="button"
            onClick={onOpenSvgModal}
            id="editor-embed-svg"
            className="inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200/80 whitespace-nowrap dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            Embed SVG
          </button>
          <button
            type="button"
            onClick={() => {
              const snap = computeSelection();
              if (!snap) {
                setToolError({
                  message: 'Place your cursor inside a paragraph or highlight text before splitting.',
                  retryable: false,
                });
                return;
              }
              const editor = editorRef.current;
              const model = editor?.getModel();
              if (!editor || !model) return;

              const lineCount = model.getLineCount();
              const minimumStartLine = Math.floor(lineCount / 2) + 1;
              if (snap.startLineNumber < minimumStartLine) {
                editor.setPosition({ lineNumber: minimumStartLine, column: 1 });
                editor.revealLineInCenter(minimumStartLine);
                editor.focus();
                setSplitHint(
                  `Choose a start after line ${minimumStartLine - 1}; cursor moved to line ${minimumStartLine}.`
                );
                setSelectionInfo(computeSelection());
                return;
              }

              setSplitHint(`Start line ${snap.startLineNumber} is eligible for splitting.`);
              setSelectionInfo(snap);
              onRequestSplit(snap.startLineNumber, snap.text, content);
            }}
            id="editor-split-chapter"
            className="inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200/80 whitespace-nowrap dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Scissors className="h-3.5 w-3.5" />
            Split chapter
          </button>
          {undoStack.length > 0 && (
            <button
              type="button"
              onClick={() => void handleUndoLast()}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Undo ({undoStack.length})
            </button>
          )}
        </div>

        {/* AI Paragraph Generator / Expander Controls */}
        <div id="editor-ai-tools" className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            id="editor-ai-direction"
            value={toolInstruction}
            onChange={(e) => setToolInstruction(e.target.value)}
            placeholder="Optional direction (e.g., heighten tension)…"
            className="w-56 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <select
            id="editor-ai-depth"
            aria-label="Expansion depth"
            value={expansionDepth}
            onChange={(e) => setExpansionDepth(e.target.value as ExpansionDepth)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="gentle">Gentle expand</option>
            <option value="rich">Rich expand</option>
            <option value="immersive">Immersive expand</option>
          </select>
          <button
            type="button"
            id="editor-ai-generator"
            disabled={runningTool !== null}
            onClick={() => void handleRunParagraphTool('generator')}
            className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            {runningTool === 'generator' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <PenLine className="h-3.5 w-3.5" />
            )}
            Paragraph Generator
          </button>
          <button
            type="button"
            id="editor-ai-expander"
            disabled={runningTool !== null}
            onClick={() => void handleRunParagraphTool('expander')}
            className="inline-flex items-center gap-1.5 rounded bg-teal-800 px-3 py-1 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            {runningTool === 'expander' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            Paragraph Expander
          </button>
        </div>
      </div>

      {/* Selection Hint */}
      <div id="editor-selection-status" className="flex items-center justify-between border-b border-slate-100 bg-white px-4 py-1.5 text-[11px] text-slate-500 lg:px-6 dark:border-slate-800/70 dark:bg-[#0B0F14] dark:text-slate-400">
        <div className="min-w-0">
          <span>
            {selectionInfo
              ? selectionInfo.isCurrentParagraphFallback
                ? `Ready · Using active paragraph (${countWords(selectionInfo.text)} words)`
                : `Selected · ${countWords(selectionInfo.text)} words highlighted`
              : 'Highlight text or place cursor inside a paragraph to use Paragraph Generator / Expander.'}
          </span>
          {splitHint && (
            <span className="ml-2 text-teal-700 dark:text-teal-400">{splitHint}</span>
          )}
        </div>
        <span className="font-mono tabular-nums">{aiModel}</span>
      </div>

      {/* Errors */}
      {toolError && (
        <div className="px-4 pt-3 lg:px-6">
          <ErrorBanner
            message={toolError.message}
            code={toolError.code}
            retryable={toolError.retryable}
            onRetry={toolError.lastMode ? () => void handleRunParagraphTool(toolError.lastMode!) : undefined}
            onDismiss={() => setToolError(null)}
          />
        </div>
      )}

      {/* Pending Review / Edit / Apply Panel */}
      {pending && (
        <div className="mx-4 mt-3 overflow-hidden rounded-lg border border-teal-700/40 bg-teal-50/40 lg:mx-6 dark:border-teal-500/40 dark:bg-teal-950/25">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-700/20 px-4 py-2.5 dark:border-teal-500/25">
            <div className="text-xs font-medium text-teal-950 dark:text-teal-200">
              Review {pending.mode === 'expander' ? 'expanded' : 'generated'} paragraph before replacing
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPending(null)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
                Discard
              </button>
              <button
                type="button"
                onClick={() => void handleApplyReplacement()}
                className="inline-flex items-center gap-1 rounded bg-teal-800 px-3 py-1 text-xs font-medium text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <Check className="h-3.5 w-3.5" />
                Apply Replacement
              </button>
            </div>
          </div>

          <div className="grid gap-3 p-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Original ({countWords(pending.originalText)} words)
              </span>
              <div className="studio-scroll max-h-48 overflow-y-auto rounded border border-slate-200 bg-white/80 p-3 font-prose text-sm leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
                {pending.originalText}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-teal-800 dark:text-teal-300">
                Proposed — editable ({countWords(pending.proposedText)} words)
              </span>
              <textarea
                rows={6}
                value={pending.proposedText}
                onChange={(e) =>
                  setPending((prev) => (prev ? { ...prev, proposedText: e.target.value } : prev))
                }
                className="studio-scroll max-h-48 w-full resize-y rounded border border-teal-700/30 bg-white p-3 font-prose text-sm leading-relaxed text-slate-900 focus:border-teal-700 focus:outline-none dark:border-teal-500/40 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Editor + Optional Revision History Split */}
      <div id="editor-canvas" className="relative flex min-h-[460px] flex-1 overflow-hidden pt-2">
        <div className="min-w-0 flex-1">
          <Editor
            path={chapter.id}
            height="100%"
            defaultLanguage="markdown"
            theme={theme === 'dark' ? 'vs-dark' : 'vs'}
            value={content}
            onChange={(value) => {
              const nextVal = value ?? '';
              setContent(nextVal);
              scheduleAutosave(title, nextVal);
            }}
            onMount={handleMount}
            options={{
              wordWrap: 'on',
              lineNumbers: 'on',
              lineNumbersMinChars: 3,
              minimap: { enabled: false },
              fontSize: 15,
              lineHeight: 26,
              fontFamily: '"JetBrains Mono", ui-monospace, monospace',
              padding: { top: 18, bottom: 28 },
              scrollBeyondLastLine: false,
              smoothScrolling: true,
              renderLineHighlight: 'line',
              quickSuggestions: false,
              overviewRulerLanes: 0,
            }}
          />
        </div>

        {showRevisions && (
          <aside className="studio-scroll w-72 shrink-0 overflow-y-auto border-l border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0F141A]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Saved Revisions
              </h3>
              <button
                type="button"
                onClick={() => setShowRevisions(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
                aria-label="Close history"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {loadingRevisions ? (
              <p className="text-xs text-slate-500">Loading history…</p>
            ) : revisions.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                No snapshots yet. Checkpoints are created before merges, paragraph replacements, and manual saves.
              </p>
            ) : (
              <div className="space-y-2.5">
                {revisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-100">
                      {rev.note || 'Chapter snapshot'}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {new Date(rev.createdAt).toLocaleString()} · {countWords(rev.content)} w
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleRestoreRevision(rev.id)}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:underline dark:text-teal-400"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>
      <EditorHelpGuide
        open={helpOpen}
        onClose={() => onHelpOpenChange(false)}
        onStartTour={startEditorTour}
        theme={theme}
      />
      {pendingUnpublishLast && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unpublish-last-chapter-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
            <h2
              id="unpublish-last-chapter-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Last published chapter
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {pendingUnpublishLast.message}
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={savingAction === 'unpublish'}
                onClick={() => setPendingUnpublishLast(null)}
                className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Keep published
              </button>
              <button
                type="button"
                disabled={savingAction === 'unpublish'}
                onClick={() =>
                  void persistChapter(
                    pendingUnpublishLast.title,
                    pendingUnpublishLast.content,
                    pendingUnpublishLast.note ?? 'Unpublished chapter',
                    {
                      isPublished: false,
                      unpublishStory: true,
                      omitContentIfClean: pendingUnpublishLast.omitContentIfClean,
                    }
                  )
                }
                className="rounded-md bg-amber-700 px-4 py-2 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-50 dark:bg-amber-600 dark:hover:bg-amber-500"
              >
                {savingAction === 'unpublish'
                  ? 'Moving to Draft…'
                  : 'Unpublish chapter & story'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
