# KathaaKaar Chapter Editor Help Guide

## Overview

The chapter editor combines chapter metadata, a Markdown-oriented Monaco writing canvas, formatting actions, AI paragraph tools, save controls, and revision history.

Edits are autosaved shortly after typing or editing the title. The save state beside the word count indicates **Saving...**, **Unsaved edits**, or **Saved**.

## Chapter Header and Save Controls

### Chapter number

Displays the chapter's position in the story. It follows story chapter ordering and is informational.

### Chapter title

The title can be edited directly in the header. An empty title is replaced with the existing saved title when persisted.

### Word count

Shows the number of words in the complete chapter content. It updates as editor content changes.

### Save state

- **Saving...**: an update is being persisted.
- **Unsaved edits**: local changes are waiting for the autosave timer or persistence failed.
- **Saved**: the most recently submitted title and content were accepted.

### Save

Persists the title and content immediately and creates a named manual checkpoint/revision.

### History

Opens the saved revisions side panel. Snapshot availability depends on actions that create checkpoints, including manual saves and supported chapter operations.

### Help & Tour

Opens the detailed in-app guide. The guide can launch the on-demand Driver.js tour.

## Formatting and Illustration Toolbar

### Bold

Wraps selected text in `**` markers. If no text is selected, `**text**` is inserted.

### Italic

Wraps selected text in `*` markers. If no text is selected, `*text*` is inserted.

### Underline

Wraps selected text in `<u>` and `</u>` HTML tags. If no text is selected, `<u>text</u>` is inserted.

### Embed SVG

Opens the SVG illustration workflow. The generated SVG is inserted as a fenced `svg` block at the editor cursor. If the Monaco instance is unavailable, it is appended to the chapter content.

### Undo (n)

Appears when tracked editor actions create undo entries, such as an applied AI replacement or revision restore. The number is the number of entries currently retained.

## AI Paragraph Tools

### Optional direction

An optional free-text instruction for generation or expansion, for example “heighten tension,” “focus on the setting,” or “make the ending ambiguous.”

### Expansion depth

- **Gentle expand**: restrained additions and modest elaboration.
- **Rich expand**: substantive expansion with more detail and scene development.
- **Immersive expand**: stronger emphasis on atmosphere, sensory detail, and emotional/scene immersion.

### Target text

If text is selected, the selected range is used exactly. Otherwise, the cursor position is used to find the paragraph containing it. The status above the editor identifies the active target.

If the cursor is not inside non-empty text, an AI tool cannot fall back to a paragraph.

### Paragraph Generator

Generates a paragraph using the active target/context and optional direction. The result is shown in a review panel and is not inserted until **Apply Replacement** is selected.

### Paragraph Expander

Expands the active target according to the selected expansion depth and optional direction. The result is shown for review rather than being applied immediately.

### Review panel

The original and proposed text are displayed side by side. The proposed text is editable.

- **Discard** closes the proposal without changing the chapter.
- **Apply Replacement** replaces the target range with the current proposed text.

AI tools require a configured and available model/service. Errors are shown in the error banner and, when supported, offer retry.

## Editor Canvas

The Monaco writing canvas supports:

- Markdown-oriented plain-text editing.
- Word wrapping.
- Line numbers.
- A local Monaco worker configuration.
- Find and standard Monaco keyboard behavior.
- Light/dark Monaco themes matched to the application theme.

The configured font is JetBrains Mono. Place the caret inside a paragraph or select text to update AI targeting and the status hint.

Common Monaco shortcuts include Ctrl/Cmd+F for find and Ctrl/Cmd+Z for undo, subject to browser and Monaco behavior.

## Revision History

The history panel displays each snapshot's note/title, date, and word count. **Restore** applies the snapshot to the active chapter and adds a tracked undo entry for the previous content.

Review snapshot details before restoring because restoration replaces the active title and content.

## Markdown and SVG

The editor is Markdown-oriented and can store Markdown structures such as headings, emphasis, lists, links, and fenced code blocks. Underline is stored using HTML tags.

SVG illustrations can be represented with:

~~~markdown
```svg
<svg><!-- illustration markup --></svg>
```
~~~

Rendered output and the raw editor text may differ because of Markdown/HTML rendering.

## Guided Tour

The on-demand tour highlights:

1. Chapter title and save status.
2. Formatting and illustration actions.
3. AI paragraph controls.
4. Selection/paragraph targeting status.
5. Writing canvas.
6. Revision history.

Start it from **Help & Tour** and the guide's **Start guided tour** button. The tour uses the current light/dark application theme and can be dismissed or navigated with the tour controls.
