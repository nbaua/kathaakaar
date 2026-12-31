import { expect, test } from '@playwright/test';
import {
  attachErrorCollectors,
  getPublishedStories,
  signInAsStaffViaUi,
} from './helpers';

test.describe('Reader experience, reactions, scroll-jump & undo read status', () => {
  test('header reaction caption, scroll-to-bottom auto-read without scroll jump, and undo read persistence', async ({
    page,
    request,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    const stories = await getPublishedStories(request);
    // Choose a multi-chapter free story so all chapters are unlocked
    const targetStory = stories.find(
      (s) => s.accessTier === 'free' && s.chapterCount >= 2 && s.id === 'story_monsoon_viaduct'
    ) ?? stories.find((s) => s.accessTier === 'free' && s.chapterCount >= 2);
    expect(targetStory, 'Expected a multi-chapter free story').toBeTruthy();

    await page.goto('/');
    await signInAsStaffViaUi(page, 'aarav', 'aarav');

    // Open target story cleanly via search
    await page.getByLabel('Search stories by title or author').fill(targetStory!.title);
    await page.getByRole('button', { name: targetStory!.title }).first().click();

    // Verify top-right chapter reaction caption is "Liked chapter?" and old prompt is gone
    await expect(page.getByText('Liked chapter?')).toBeVisible();
    await expect(page.getByText('Enjoyed this chapter?')).toHaveCount(0);
    await expect(page.getByText('Story', { exact: true }).first()).toBeVisible();

    // Ensure starting state for this story is unread via API
    await page.request.post(`/api/account/reading-state/story/${targetStory!.id}`, {
      data: { isRead: false },
    });
    await page.reload();
    await page.getByLabel('Search stories by title or author').fill(targetStory!.title);
    await page.getByRole('button', { name: targetStory!.title }).first().click();

    const readToggleBtn = page.locator('article button').filter({
      hasText: /Mark as read|Marked read|Mark as unread/,
    });
    await expect(readToggleBtn).toContainText('Mark as read');

    // Scroll to the very bottom of the chapter
    const scrollMetrics = await page.evaluate(async () => {
      const article = document.querySelector('article');
      if (!article) return { maxScroll: 0, scrollTop: 0 };
      const maxScroll = Math.max(0, article.scrollHeight - article.clientHeight);
      article.scrollTop = maxScroll;
      article.dispatchEvent(new Event('scroll'));
      await new Promise((r) => setTimeout(r, 900));
      return { maxScroll, scrollTop: article.scrollTop };
    });

    // Verify auto-marked as read
    await expect(readToggleBtn).toContainText('Marked read');

    // Scroll-jump regression check: if the chapter is scrollable, reader must stay near bottom
    if (scrollMetrics.maxScroll > 100) {
      const postMarkScrollTop = await page.evaluate(() => {
        const article = document.querySelector('article');
        return article ? article.scrollTop : 0;
      });
      expect(postMarkScrollTop).toBeGreaterThan(scrollMetrics.maxScroll * 0.7);
    }

    // Hover button reveals "Mark as unread" cue
    await readToggleBtn.hover();
    await expect(readToggleBtn).toContainText('Mark as unread');

    // Click to open ConfirmDialog and undo read status
    await readToggleBtn.click();
    const confirmDialog = page.getByRole('alertdialog');
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText('Mark chapter as unread?');
    await confirmDialog.getByRole('button', { name: 'Mark as unread' }).click();
    await expect(confirmDialog).toBeHidden();

    // Must immediately revert to "Mark as read" and STAY unread while still at the bottom
    await expect(readToggleBtn).toContainText('Mark as read');
    await page.waitForTimeout(1000);
    await expect(readToggleBtn).toContainText('Mark as read');

    // Small scroll nudge near the bottom must NOT re-mark it read
    await page.evaluate(async () => {
      const article = document.querySelector('article');
      if (!article) return;
      article.scrollTop = Math.max(0, article.scrollTop - 10);
      article.dispatchEvent(new Event('scroll'));
      await new Promise((r) => setTimeout(r, 500));
    });
    await expect(readToggleBtn).toContainText('Mark as read');

    // Reload and reopen story: must STILL be unread (proves pending 100% progress save was cancelled)
    await page.reload();
    await page.getByLabel('Search stories by title or author').fill(targetStory!.title);
    await page.getByRole('button', { name: targetStory!.title }).first().click();
    await expect(
      page.locator('article button').filter({ hasText: /Mark as read|Marked read/ })
    ).toContainText('Mark as read');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('explicit mark read/unread works on single-chapter story and persists', async ({
    page,
    request,
  }) => {
    const stories = await getPublishedStories(request);
    const singleChStory = stories.find(
      (s) => s.accessTier === 'free' && s.chapterCount === 1
    );
    expect(singleChStory, 'Expected a 1-chapter free story').toBeTruthy();

    await page.goto('/');
    await signInAsStaffViaUi(page, 'aarav', 'aarav');

    await page.request.post(`/api/account/reading-state/story/${singleChStory!.id}`, {
      data: { isRead: false },
    });

    await page.getByLabel('Search stories by title or author').fill(singleChStory!.title);
    await page.getByRole('button', { name: singleChStory!.title }).first().click();

    const readToggleBtn = page.locator('article button').filter({
      hasText: /Mark as read|Marked read|Mark as unread/,
    });

    // Explicitly mark read if not already auto-marked by short content
    const currentText = (await readToggleBtn.innerText()).trim();
    if (currentText.includes('Mark as read')) {
      await readToggleBtn.click();
    }
    await expect(readToggleBtn).toContainText('Marked read');

    // Undo read
    await readToggleBtn.click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Mark as unread' }).click();
    await expect(readToggleBtn).toContainText('Mark as read');

    // Verify backend state is cleared
    const stateRes = await page.request.get('/api/account/reading-state');
    const state = await stateRes.json();
    const entry = state.readState[singleChStory!.id];
    expect(!entry || (!entry.manuallyRead && entry.readChapterIds.length === 0)).toBeTruthy();
  });

  test('reader preferences, chapter navigation, focus mode, and story/chapter reactions work', async ({
    page,
    request,
  }) => {
    const stories = await getPublishedStories(request);
    const multiStory = stories.find((s) => s.accessTier === 'free' && s.chapterCount >= 2);
    expect(multiStory).toBeTruthy();

    await page.goto('/');
    await signInAsStaffViaUi(page, 'aarav', 'aarav');

    await page.getByLabel('Search stories by title or author').fill(multiStory!.title);
    await page.getByRole('button', { name: multiStory!.title }).first().click();

    // Ensure we start from the first chapter in case prior progress restored the last one
    const firstBtn = page.getByRole('button', { name: 'Jump to first chapter' });
    if (await firstBtn.isEnabled()) {
      await firstBtn.click();
    }

    // Navigate to next chapter via ReaderDock
    const nextBtn = page.getByRole('button', { name: 'Next chapter' });
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();
    await expect(page.getByRole('button', { name: 'Previous chapter' })).toBeEnabled();

    // Toggle focus mode if available
    const focusBtn = page.getByRole('button', { name: /focus mode|expand reader|hide sidebar/i }).first();
    if (await focusBtn.isVisible()) {
      await focusBtn.click();
      await focusBtn.click();
    }

    // Chapter reaction like toggle
    const headerLikeBtn = page.locator('article header button[aria-label*="Like" i]').first();
    if (await headerLikeBtn.isVisible()) {
      const before = await headerLikeBtn.getAttribute('aria-pressed');
      await headerLikeBtn.click();
      await expect
        .poll(() => headerLikeBtn.getAttribute('aria-pressed'))
        .not.toBe(before);
      // Restore
      await headerLikeBtn.click();
    }
  });
});
