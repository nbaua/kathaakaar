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

test.describe('Author Tools: Analytics, Scheduling, Review Workflow, Collaborators & Follows', () => {
  test('author analytics shows KPI cards and per-chapter completion bars', async ({ page }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    await loginViaApi(page.request, 'admin', 'admin');

    await page.goto('/author/analytics');
    const panel = page.getByTestId('author-analytics-panel');
    await expect(panel).toBeVisible();
    await expect(panel.getByText('Total Views')).toBeVisible();
    await expect(panel.getByText('Completion Rate')).toBeVisible();
    await expect(panel.getByText('Likes / Dislikes')).toBeVisible();
    await expect(panel.getByText('Followers')).toBeVisible();
    await expect(panel.getByText(/Ch 1:/).first()).toBeVisible();

    await logoutViaApi(page.request);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('author schedule saves scheduled timestamp and editorial review notes across reload', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    await loginViaApi(page.request, 'admin', 'admin');

    await page.goto('/author/schedule');
    const panel = page.getByTestId('author-schedule-panel');
    await expect(panel).toBeVisible();

    const dtInput = panel.locator('input[type="datetime-local"]').first();
    await expect(dtInput).toBeVisible();
    await dtInput.fill('2028-06-15T10:30');
    await panel.getByRole('button', { name: 'Save schedule' }).first().click();
    await expect(panel.getByText(/Schedule saved|Scheduled/i).first()).toBeVisible();

    const reviewSelect = panel.locator('select').first();
    await reviewSelect.selectOption('in_review');
    const notesInput = panel.getByPlaceholder('Editorial notes...').first();
    await notesInput.fill('Ready for copyedit pass');
    await panel.getByRole('button', { name: 'Update review' }).first().click();
    await expect(panel.getByText(/Editorial status updated/i).first()).toBeVisible();

    await page.reload();
    await expect(panel.locator('select').first()).toHaveValue('in_review');
    await expect(panel.getByPlaceholder('Editorial notes...').first()).toHaveValue(
      'Ready for copyedit pass'
    );

    // Clean up schedule and review status
    await panel.getByRole('button', { name: 'Clear' }).first().click();
    await panel.locator('select').first().selectOption('none');
    await panel.getByPlaceholder('Editorial notes...').first().fill('');
    await panel.getByRole('button', { name: 'Update review' }).first().click();

    await logoutViaApi(page.request);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('collaborators modal adds and removes a team member', async ({ page }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    // Ensure a test reader exists
    await loginReaderOtp(page.request, 'collab-invitee@example.com');
    await logoutViaApi(page.request);

    await loginViaApi(page.request, 'admin', 'admin');
    await page.goto('/author/stories');

    const teamBtn = page.getByRole('button', { name: /Manage collaborators for/i }).first();
    await expect(teamBtn).toBeVisible();
    await teamBtn.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Team & Collaborators')).toBeVisible();

    await dialog.locator('#collab-identifier').fill('collab-invitee@example.com');
    await dialog.getByLabel('Collaborator role').selectOption('editor');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(dialog.getByText(/Added .* as Editor/i)).toBeVisible();
    await expect(dialog.getByText('collab-invitee@example.com')).toBeVisible();

    await dialog.getByRole('button', { name: /Remove /i }).first().click();
    await expect(dialog.getByText('No collaborators added yet.')).toBeVisible();

    await dialog.getByRole('button', { name: 'Close collaborators dialog' }).click();
    await logoutViaApi(page.request);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('reader follow toggle obeys enableFollows flag and notifications bell renders', async ({
    page,
    request,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    const stories = await getPublishedStories(request);
    const storyWithOwner = stories.find((s) => Boolean(s.ownerId)) ?? stories[0];
    expect(storyWithOwner?.ownerId).toBeTruthy();

    await loginReaderOtp(page.request, 'follow-reader@example.com');
    await page.goto(`/story/${storyWithOwner.id}`);

    // Notifications bell is visible in top control bar for signed-in reader
    const bell = page.getByTestId('notifications-bell');
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(page.getByTestId('notifications-dropdown')).toBeVisible();
    await page.keyboard.press('Escape');

    // Open author tooltip in sidebar and follow author
    const authorTrigger = page
      .locator('aside')
      .getByRole('button', { name: storyWithOwner.authorName });
    await expect(authorTrigger).toBeVisible();
    await authorTrigger.click();

    const followBtn = page.getByTestId('author-follow-button');
    await expect(followBtn).toBeVisible();
    await followBtn.click();
    await expect(followBtn).toContainText('Following');

    // Toggle back to unfollow cleanly
    await followBtn.click();
    await expect(followBtn).toContainText('Follow');
    await page.keyboard.press('Escape');

    // Disable enableFollows as admin and verify Follow button hides
    await logoutViaApi(page.request);
    await loginViaApi(page.request, 'admin', 'admin');
    try {
      const patchRes = await page.request.patch('/api/admin/settings', {
        data: { enableFollows: false },
      });
      expect(patchRes.ok()).toBeTruthy();

      await page.goto(`/story/${storyWithOwner.id}`);
      await page.locator('aside').getByRole('button', { name: storyWithOwner.authorName }).click();
      await expect(page.getByTestId('author-follow-button')).toHaveCount(0);
    } finally {
      await page.request.patch('/api/admin/settings', {
        data: { enableFollows: true },
      });
      await logoutViaApi(page.request);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('author notifications tab loads and mobile author tabs have no horizontal overflow', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    await loginViaApi(page.request, 'admin', 'admin');
    await page.setViewportSize({ width: 390, height: 844 });

    for (const [path, testId] of [
      ['/author/analytics', 'author-analytics-panel'],
      ['/author/schedule', 'author-schedule-panel'],
      ['/author/notifications', 'author-notifications-panel'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByTestId(testId)).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
      );
      expect(overflow, `Unexpected horizontal overflow on ${path}`).toBe(false);
    }

    await logoutViaApi(page.request);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
