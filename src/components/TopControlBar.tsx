import { useState } from 'react';
import type React from 'react';
import {
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Compass,
  Download,
  FastForward,
  FilePlus2,
  KeyRound,
  ListOrdered,
  Loader2,
  LogIn,
  Moon,
  Plus,
  Shuffle,
  SlidersHorizontal,
  Sun,
  UserRoundPen,
  X,
} from 'lucide-react';
import { AccountMenu } from './AccountMenu';
import type { AccountModalTab } from './AccountMenu';
import { NotificationsBell } from './NotificationsBell';
import type {
  AuthUser,
  ContinueDestination,
  GenerationAction,
  SavedPrompt,
  StoryDetail,
} from '../types';

export type WorkspaceView = 'library' | 'login' | 'reader' | 'editor' | 'admin' | 'author';

interface TopControlBarProps {
  view: WorkspaceView;
  onChangeView: (view: WorkspaceView) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenNewStory: () => void;
  activeStory: StoryDetail | null;
  openRouterConnected: boolean;
  openRouterActiveCount: number;
  onOpenOpenRouter: () => void;
  promptText: string;
  onPromptTextChange: (value: string) => void;
  savedPrompts: SavedPrompt[];
  onLoadSavedPrompt: (prompt: SavedPrompt) => void;
  onSavePrompt: () => void;
  user: AuthUser | null;
  isAdmin: boolean;
  canCreateStory: boolean;
  canEditActiveStory: boolean;
  onOpenAuth: () => void;
  onOpenAccountModal: (tab: AccountModalTab) => void;
  onLogout: () => void;
  onNavigatePath?: (path: string) => void;
  onOpenFullStorySettings: () => void;
  onOpenOutline: () => void;
  onOpenExport: () => void;
  onOpenEditorHelp: () => void;
  continueDestination: ContinueDestination;
  onContinueDestinationChange: (value: ContinueDestination) => void;
  onContinueStory: () => void;
  continuing: boolean;
  onBrainstormPaths: () => void;
  brainstorming: boolean;
  generatingAction: GenerationAction | null;
  onGenerate: (action: GenerationAction) => void;
  activeChapterTitle?: string | null;
  readerDock?: React.ReactNode;
}

export function TopControlBar({
  view,
  onChangeView,
  theme,
  onToggleTheme,
  onOpenNewStory,
  activeStory,
  openRouterConnected,
  openRouterActiveCount,
  onOpenOpenRouter,
  promptText,
  onPromptTextChange,
  savedPrompts,
  onLoadSavedPrompt,
  onSavePrompt,
  user,
  isAdmin,
  canCreateStory,
  canEditActiveStory,
  onOpenAuth,
  onOpenAccountModal,
  onLogout,
  onNavigatePath,
  onOpenFullStorySettings,
  onOpenOutline,
  onOpenExport,
  onOpenEditorHelp,
  continueDestination,
  onContinueDestinationChange,
  onContinueStory,
  continuing,
  onBrainstormPaths,
  brainstorming,
  generatingAction,
  onGenerate,
  activeChapterTitle,
  readerDock,
}: TopControlBarProps) {
  const [panelOpen, setPanelOpen] = useState(false);
  const isGenerating = generatingAction !== null || continuing || brainstorming;
  const hasPrompt = promptText.trim().length >= 3;

  return (
    <div className="no-print border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141A]">
      {/* Strict 3-Zone Top Bar */}
      <header className="flex h-14 items-center justify-between gap-1.5 px-2.5 sm:gap-8 sm:px-4 lg:px-6">
        <button
          type="button"
          onClick={() => onChangeView('library')}
          className="font-display text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 sm:text-xl dark:text-slate-50"
        >
          KathaaKaar
        </button>

        <nav className="flex items-center gap-2 text-xs font-medium sm:gap-6 sm:text-sm" aria-label="Workspace views">
          <button
            type="button"
            onClick={() => onChangeView('library')}
            className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
              view === 'library'
                ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Library
          </button>
          <button
            type="button"
            disabled={!activeStory}
            onClick={() => onChangeView('reader')}
            className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              view === 'reader'
                ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Reader
          </button>
          {canEditActiveStory && (
            <button
              type="button"
              disabled={!activeStory}
              onClick={() => onChangeView('editor')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                view === 'editor'
                  ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Editor
            </button>
          )}
          {canCreateStory && (
            <button
              type="button"
              onClick={() => onChangeView('author')}
              className={`hidden sm:inline-flex whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                view === 'author'
                  ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Author
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => onChangeView('admin')}
              className={`hidden sm:inline-flex whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                view === 'admin'
                  ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Admin
            </button>
          )}
        </nav>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {isAdmin && view !== 'reader' && (
            <button
              type="button"
              onClick={onOpenOpenRouter}
              aria-label="Configure AI providers"
              title={
                openRouterConnected
                  ? `AI provider settings · OpenRouter connected (${openRouterActiveCount} free models active)`
                  : 'Configure AI providers'
              }
              className="hidden sm:inline-flex rounded-md p-1.5 sm:p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
            >
              <KeyRound
                className={`h-4 w-4 ${
                  openRouterConnected ? 'text-teal-700 dark:text-teal-400' : ''
                }`}
              />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            className="rounded-md p-1.5 sm:p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {user && <NotificationsBell userId={user.id} onNavigatePath={onNavigatePath} />}

          {user ? (
            <AccountMenu
              user={user}
              onOpenModal={onOpenAccountModal}
              onOpenAuthor={canCreateStory ? () => onChangeView('author') : undefined}
              onOpenAdmin={isAdmin ? () => onChangeView('admin') : undefined}
              onLogout={onLogout}
            />
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 sm:gap-1.5 sm:px-3 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span className="hidden min-[360px]:inline">Sign in</span>
            </button>
          )}

          {canCreateStory && view !== 'reader' && (
            <button
              type="button"
              onClick={onOpenNewStory}
              aria-label="New Story"
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-teal-900 whitespace-nowrap shrink-0 sm:px-3.5 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New Story</span>
            </button>
          )}
        </div>
      </header>

      {/* Centered Reader Accessibility & Navigation Dock (Reader mode only) */}
      {activeStory && view === 'reader' && readerDock}

      {/* Streamlined Editor Top Strip (single home for Options, Outline, Export & Prompt bar) */}
      {activeStory && view === 'editor' && canEditActiveStory && (
        <div className="border-t border-slate-200 bg-slate-50/75 dark:border-[#3D4F58] dark:bg-[#001E2B]/95">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 lg:px-6">
            <div className="flex min-w-0 items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                {activeStory.title}
              </span>
              <span aria-hidden="true">·</span>
              <span className="hidden truncate sm:inline">
                {[activeStory.genre, activeStory.language, activeStory.writingStyle]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="capitalize text-teal-800 dark:text-teal-400">
                {activeStory.accessTier}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenOutline}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ListOrdered className="h-3.5 w-3.5" />
                Outline
              </button>
              <button
                type="button"
                onClick={onOpenFullStorySettings}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Story Context & Options
              </button>
              <button
                type="button"
                onClick={onOpenExport}
                id="editor-export"
                disabled={
                  !activeStory ||
                  activeStory.chapters.length === 0 ||
                  !activeStory.chapters.some((chapter) => chapter.content.trim().length > 0)
                }
                title={
                  activeStory &&
                  (activeStory.chapters.length === 0 ||
                    !activeStory.chapters.some((chapter) => chapter.content.trim().length > 0))
                    ? 'Add chapter content before exporting'
                    : 'Export story'
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export
              </button>
              {view === 'editor' && (
                <button
                  type="button"
                  onClick={onOpenEditorHelp}
                  id="editor-help-tour"
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <CircleHelp className="h-3.5 w-3.5" />
                  Help & Tour
                </button>
              )}
              <span className="mx-0.5 hidden h-4 w-px bg-slate-300 sm:inline-block dark:bg-slate-700" aria-hidden="true" />
              <button
                type="button"
                id="editor-prompt-toggle"
                onClick={() => setPanelOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/70 whitespace-nowrap dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {panelOpen ? 'Hide prompt' : 'Show prompt'}
                {panelOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {panelOpen && (
            <div
              id="editor-prompt-panel"
              className="studio-scroll max-h-[45vh] space-y-3 overflow-y-auto border-t border-slate-200/80 px-4 py-3.5 lg:px-6 dark:border-slate-800/80"
            >
              {/* Row 1: Prompt label & Saved Prompt controls */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <label
                  htmlFor="story-prompt-input"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Story prompt
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="saved-prompts"
                      className="sr-only"
                    >
                      Load saved prompt
                    </label>
                    <select
                      id="saved-prompts"
                      defaultValue=""
                      onChange={(e) => {
                        const found = savedPrompts.find((p) => p.id === e.target.value);
                        if (found) onLoadSavedPrompt(found);
                        e.target.value = '';
                      }}
                      className="w-52 max-w-[60vw] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 transition-colors hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                    >
                      <option value="">
                        Load saved prompt ({savedPrompts.length})
                      </option>
                      {savedPrompts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={!hasPrompt}
                    onClick={onSavePrompt}
                    title="Save this prompt for reuse"
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    Save prompt
                  </button>

                  {promptText.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onPromptTextChange('')}
                      title="Clear prompt text"
                      aria-label="Clear prompt text"
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 whitespace-nowrap dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      <X className="h-3.5 w-3.5" />
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Row 2: Full-width Prompt Textarea */}
              <textarea
                id="story-prompt-input"
                rows={2}
                value={promptText}
                onChange={(e) => onPromptTextChange(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isGenerating) {
                    e.preventDefault();
                    onContinueStory();
                  }
                }}
                placeholder={
                  activeChapterTitle
                    ? `Describe what happens next after “${activeChapterTitle}” — or write a prompt for a new chapter, twist, or character arc…`
                    : 'Describe the opening scene, a turning point, or a character arc…'
                }
                className="w-full resize-none rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-colors focus:border-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-teal-400"
              />

              {/* Row 3: Two balanced action groups */}
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                {/* Group A: Continue from active chapter */}
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Continuation target"
                    className="inline-flex rounded-md border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <button
                      type="button"
                      disabled
                      title={
                        activeChapterTitle
                          ? `Append seamlessly to "${activeChapterTitle}"`
                          : 'Append to the active chapter'
                      }
                      className="rounded bg-white px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50"
                    >
                      Append
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={isGenerating || !hasPrompt}
                    onClick={onContinueStory}
                    title={hasPrompt ? 'Expand the active chapter from the exact ending using this prompt' : 'Enter a prompt first'}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md bg-teal-800 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-teal-900 disabled:opacity-50 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    {continuing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FastForward className="h-3.5 w-3.5" />
                    )}
                    Continue Story
                  </button>

                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={onBrainstormPaths}
                    title="Suggest 3 distinct directions from where you left off"
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {brainstorming ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Compass className="h-3.5 w-3.5" />
                    )}
                    3 Next Paths
                  </button>
                </div>

                {/* Hairline separator on desktop */}
                <span className="hidden h-5 w-px bg-slate-200 lg:inline-block dark:bg-slate-800" aria-hidden="true" />

                {/* Group B: Draft new entry from prompt */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Draft from prompt:
                  </span>
                  <button
                    type="button"
                    disabled={isGenerating || !hasPrompt}
                    onClick={() => onGenerate('chapter')}
                    title={hasPrompt ? 'Generate a new chapter from your prompt' : 'Enter a short prompt first'}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    {generatingAction === 'chapter' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FilePlus2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    )}
                    New Chapter
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating || !hasPrompt}
                    onClick={() => onGenerate('plot_twist')}
                    title={hasPrompt ? 'Generate a plot twist chapter from your prompt' : 'Enter a short prompt first'}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    {generatingAction === 'plot_twist' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Shuffle className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    )}
                    Plot Twist
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating || !hasPrompt}
                    onClick={() => onGenerate('character_arc')}
                    title={hasPrompt ? 'Generate a character arc chapter from your prompt' : 'Enter a short prompt first'}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    {generatingAction === 'character_arc' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserRoundPen className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    )}
                    Character Arc
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
