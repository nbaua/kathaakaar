import { expect, test } from '@playwright/test';
import {
  attachErrorCollectors,
  getPublishedStories,
  loginViaApi,
  logoutViaApi,
} from './helpers';

async function loginReaderOtp(request: import('@playwright/test').APIRequestContext, email: string) {
  const reqRes = await request.post('/api/auth/request-code', {
    data: { email },
  });
  expect(reqRes.ok()).toBeTruthy();
  const verRes = await request.post('/api/auth/verify-code', {
    data: { email, code: '1111' },
  });
  expect(verRes.ok()).toBeTruthy();
}

test.describe('Phase 2 Reader Experience: Shelves, Bookmarks, Highlights, Comments, Stats & Translation', () => {
  test('bookshelf save + library filter, bookmark & highlight CRUD, and jump from My Library', async ({
    page,
    request,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    const stories = await getPublishedStories(request);
    const freeStory = stories.find((s) => s.accessTier === 'free') ?? stories[0];
    expect(freeStory?.id).toBeTruthy();

    await loginReaderOtp(page.request, 'phase2-reader1@example.com');
    await page.goto(`/story/${freeStory.id}`);

    // Save story to Favorites shelf
    const shelfSelect = page.getByTestId('reader-shelf-select');
    await expect(shelfSelect).toBeVisible();
    await shelfSelect.selectOption('favorites');
    await expect(shelfSelect).toHaveValue('favorites');

    // Toggle bookmark on
    const bmBtn = page.getByTestId('reader-bookmark-btn');
    await expect(bmBtn).toBeVisible();
    await bmBtn.click();
    await expect(bmBtn).toContainText('Bookmarked');

    // Save a highlight via inline form
    await page.getByTestId('reader-highlight-btn').click();
    await page
      .getByPlaceholder('Select text in the chapter or paste a quote here...')
      .fill('A quiet lantern swayed above the harbour steps.');
    await page.getByPlaceholder('Optional note').fill('Lovely opening image');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('A quiet lantern swayed above the harbour steps.')).toBeVisible();

    // Check Library shelf filter shows the story
    await page.goto('/');
    const libraryShelfFilter = page.getByTestId('library-shelf-filter');
    await expect(libraryShelfFilter).toBeVisible();
    await libraryShelfFilter.selectOption('favorites');
    await expect(page.getByText(freeStory.title).first()).toBeVisible();

    // Open Account menu -> My Library
    await page.getByRole('button', { name: /phase2-reader1/i }).click();
    await page.getByRole('menuitem', { name: 'My Library' }).click();
    const libPanel = page.getByTestId('account-library-panel');
    await expect(libPanel).toBeVisible();
    await libPanel.getByRole('button', { name: /Favorites/i }).click();
    await expect(libPanel.getByText(freeStory.title).first()).toBeVisible();
    await expect(
      libPanel.getByText('A quiet lantern swayed above the harbour steps.')
    ).toBeVisible();

    // Clean up bookmark/highlight/shelf via UI buttons
    await libPanel.getByRole('button', { name: 'Delete highlight' }).first().click();
    await libPanel.getByRole('button', { name: 'Delete bookmark' }).first().click();
    await libPanel
      .getByRole('button', { name: new RegExp(`Remove ${freeStory.title} from shelf`) })
      .first()
      .click();

    await logoutViaApi(page.request);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('chapter comment, reply, moderation report into admin queue, and delete', async ({
    page,
    request,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    const stories = await getPublishedStories(request);
    const freeStory = stories.find((s) => s.accessTier === 'free') ?? stories[0];

    await loginReaderOtp(page.request, 'phase2-commenter@example.com');
    await page.goto(`/story/${freeStory.id}`);

    const commentsPanel = page.getByTestId('chapter-comments-panel');
    await expect(commentsPanel).toBeVisible();
    await commentsPanel
      .getByPlaceholder('Share a thought on this chapter...')
      .fill('This pacing feels wonderfully deliberate.');
    await commentsPanel.getByRole('button', { name: 'Post comment' }).click();
    await expect(commentsPanel.getByText('This pacing feels wonderfully deliberate.')).toBeVisible();

    // Post a reply
    await commentsPanel.getByRole('button', { name: 'Reply to comment' }).first().click();
    await commentsPanel
      .getByPlaceholder(/Reply to/i)
      .fill('Totally agree — especially the closing beat.');
    await commentsPanel.getByRole('button', { name: 'Post reply' }).click();
    await expect(commentsPanel.getByText('Totally agree — especially the closing beat.')).toBeVisible();

    // Switch to a second reader to report the comment
    await logoutViaApi(page.request);
    await loginReaderOtp(page.request, 'phase2-reporter@example.com');
    await page.goto(`/story/${freeStory.id}`);
    await expect(commentsPanel.getByText('This pacing feels wonderfully deliberate.')).toBeVisible();
    await commentsPanel.getByRole('button', { name: 'Report comment' }).first().click();
    await commentsPanel.getByPlaceholder('Optional note for moderators').fill('Flagging for E2E test');
    await commentsPanel.getByRole('button', { name: 'Submit report' }).click();
    await expect(commentsPanel.getByText('Comment reported to moderators.')).toBeVisible();

    // Admin sees the reported comment in /admin/moderation
    await logoutViaApi(page.request);
    await loginViaApi(page.request, 'admin', 'admin');
    await page.goto('/admin/moderation');
    await expect(page.getByText(/Flagging for E2E test/).first()).toBeVisible();

    // Admin deletes the comment from the chapter page
    await page.goto(`/story/${freeStory.id}`);
    await commentsPanel.getByRole('button', { name: 'Delete comment' }).first().click();
    await expect(
      commentsPanel.getByText('This pacing feels wonderfully deliberate.')
    ).toHaveCount(0);

    await logoutViaApi(page.request);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('reading streak increments on mark read and monthly goal saves cleanly', async ({
    page,
    request,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    const stories = await getPublishedStories(request);
    const freeStory = stories.find((s) => s.accessTier === 'free') ?? stories[0];

    await loginReaderOtp(page.request, 'phase2-streak@example.com');
    await page.goto(`/story/${freeStory.id}`);

    const markReadBtn = page.getByRole('button', { name: 'Mark chapter as read' });
    await expect(markReadBtn).toBeVisible();
    await markReadBtn.click();
    await expect(page.getByRole('button', { name: /Marked read/i })).toBeVisible();

    // Open Reading Stats & Goals modal tab
    await page.getByRole('button', { name: /phase2-streak/i }).click();
    await page.getByRole('menuitem', { name: 'Reading Stats & Goals' }).click();
    const statsPanel = page.getByTestId('account-stats-panel');
    await expect(statsPanel).toBeVisible();
    await expect(statsPanel.getByText('1d').first()).toBeVisible();

    // Update monthly goal to 24
    await statsPanel.getByLabel('Chapters per month').fill('24');
    await statsPanel.getByRole('button', { name: 'Save goal' }).click();
    await expect(statsPanel.getByText('Monthly reading goal updated.')).toBeVisible();
    await expect(statsPanel.getByText(/\/ 24/)).toBeVisible();

    await logoutViaApi(page.request);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('translation & comments feature flags toggle visibility and mobile reader has no overflow', async ({
    page,
    request,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    const stories = await getPublishedStories(request);
    const freeStory = stories.find((s) => s.accessTier === 'free') ?? stories[0];

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/story/${freeStory.id}`);
    await expect(page.getByTestId('reader-translation-controls')).toBeVisible();
    await expect(page.getByTestId('chapter-comments-panel')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
    );
    expect(overflow).toBe(false);

    // Toggle both flags off as admin and confirm controls hide
    await loginViaApi(page.request, 'admin', 'admin');
    try {
      const patchRes = await page.request.patch('/api/admin/settings', {
        data: { enableTranslation: false, enableComments: false },
      });
      expect(patchRes.ok()).toBeTruthy();

      await page.goto(`/story/${freeStory.id}`);
      await expect(page.getByTestId('reader-translation-controls')).toHaveCount(0);
      await expect(page.getByTestId('chapter-comments-panel')).toHaveCount(0);
    } finally {
      await page.request.patch('/api/admin/settings', {
        data: { enableTranslation: true, enableComments: true },
      });
      await logoutViaApi(page.request);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
