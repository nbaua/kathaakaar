import { useState } from 'react';
import { BookOpen, Play, X } from 'lucide-react';

interface EditorHelpGuideProps {
  open: boolean;
  onClose: () => void;
  onStartTour: () => void;
  theme: 'light' | 'dark';
}

const TABS = [
  'Overview',
  'Header & save',
  'Formatting',
  'AI tools',
  'Canvas & history',
  'Markdown & SVG',
];

export function EditorHelpGuide({
  open,
  onClose,
  onStartTour,
  theme,
}: EditorHelpGuideProps) {
  const [activeTab, setActiveTab] = useState(0);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-help-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#111820]">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5 py-4 dark:border-slate-700 dark:bg-[#111820]">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h2 id="editor-help-title" className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
                Chapter Editor Guide
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Writing, AI tools, revisions, and keyboard workflows</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onStartTour}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3 py-2 text-xs font-medium text-white hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              <Play className="h-3.5 w-3.5" />
              Start guided tour
            </button>
            <button type="button" onClick={onClose} className="rounded p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800" aria-label="Close editor guide">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav aria-label="Editor guide sections" className="grid shrink-0 grid-cols-3 gap-1 border-b border-slate-200 bg-slate-50/70 px-3 py-2.5 sm:grid-cols-6 sm:px-5 dark:border-slate-800 dark:bg-[#0D1218]">
          {TABS.map((tab, index) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(index)}
              className={`flex min-h-10 items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-center text-[11px] font-medium transition-colors ${
                activeTab === index
                  ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-50 dark:ring-slate-700'
                  : 'text-slate-600 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] ${activeTab === index ? 'bg-teal-800 text-white dark:bg-teal-500 dark:text-slate-950' : 'border border-slate-300 text-slate-500 dark:border-slate-700'}`}>
                {index + 1}
              </span>
              <span className="hidden sm:block">{tab}</span>
            </button>
          ))}
        </nav>

        <article className="studio-scroll flex-1 space-y-6 overflow-y-auto p-5 text-sm leading-7 text-slate-700 dark:text-slate-300">
          {activeTab === 0 && (
            <section>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">Overview</h3>
              <p>The chapter editor combines the chapter title, Markdown-oriented writing canvas, formatting actions, AI paragraph tools, save controls, revision history, and the story prompt/action strip above it.</p>
              <p>Edits autosave after a short pause. The save state appears beside the word count. Use Help &amp; Tour from the workspace controls for an on-demand guided walkthrough.</p>
            </section>
          )}
          {activeTab === 1 && (
            <section className="space-y-3">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">Chapter header and save</h3>
              <p><strong>Chapter number:</strong> informational position of the chapter in the story.</p>
              <p><strong>Chapter title:</strong> edit directly; autosave uses the existing title if the field is emptied.</p>
              <p><strong>Word count:</strong> updates from the full editor content.</p>
              <p><strong>Save state:</strong> Saving draft…, Publishing…, Unsaved edits, Draft saved, or Published.</p>
              <p><strong>Autosave &amp; Save Draft:</strong> save edits into a chapter-wise draft buffer. For published chapters, readers continue seeing the earlier published version until you click Publish.</p>
              <p><strong>Discard draft:</strong> reverts pending draft edits back to the last published version.</p>
              <p><strong>Publish:</strong> promotes the draft edits live for readers and records a revision snapshot.</p>
              <p><strong>History:</strong> opens saved revisions, snapshot details, restore (into draft), and undo.</p>
            </section>
          )}
          {activeTab === 2 && (
            <section className="space-y-3">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">Formatting toolbar</h3>
              <p><strong>Bold / Italic / Underline:</strong> wrap selected text in <code>**text**</code>, <code>*text*</code>, or <code>&lt;u&gt;text&lt;/u&gt;</code>. With no selection, placeholder text is inserted.</p>
              <p><strong>Embed SVG:</strong> opens illustration creation and inserts a fenced <code>svg</code> block at the cursor.</p>
              <p><strong>Undo (n):</strong> appears for tracked actions such as AI replacement or revision restore.</p>
            </section>
          )}
          {activeTab === 3 && (
            <section className="space-y-3">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">AI paragraph tools</h3>
              <p><strong>Optional direction:</strong> guide generation or expansion with a short instruction.</p>
              <p><strong>Expansion depth:</strong> Gentle is restrained, Rich adds substantive detail, and Immersive emphasizes atmosphere and sensory/scene development.</p>
              <p><strong>Target text:</strong> a selection is used exactly; otherwise, the paragraph under the cursor is used.</p>
              <p><strong>Paragraph Generator / Expander:</strong> produce a proposal for review, then edit or discard it. Apply Replacement commits the proposal.</p>
            </section>
          )}
          {activeTab === 4 && (
            <section className="space-y-3">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">Editor canvas</h3>
              <p>The Monaco canvas supports Markdown-oriented editing, word wrap, line numbers, find, standard Monaco shortcuts, and matched light/dark themes.</p>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">Revision history</h3>
              <p>History shows snapshot notes, dates, and word counts. Restore replaces the active chapter and creates a tracked undo entry for the previous content.</p>
            </section>
          )}
          {activeTab === 5 && (
            <section className="space-y-3">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">Markdown and SVG</h3>
              <p>Use Markdown headings, emphasis, lists, links, and fenced code blocks. SVG illustrations may be inserted as fenced <code>svg</code> blocks. Underline is stored as HTML.</p>
            </section>
          )}
          <p className="rounded-lg border border-teal-700/30 bg-teal-50 p-3 text-xs text-teal-950 dark:border-teal-500/30 dark:bg-teal-950/30 dark:text-teal-200">
            Current theme: {theme}. The guided tour follows the same app theme.
          </p>
        </article>
      </div>
    </div>
  );
}
