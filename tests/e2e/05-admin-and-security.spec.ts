import { expect, test } from '@playwright/test';
import { attachErrorCollectors, signInAsStaffViaUi } from './helpers';

test.describe('Admin dashboard & mobile responsiveness', () => {
  test('admin navigates all dashboard sections without errors', async ({ page }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    await page.goto('/');
    await signInAsStaffViaUi(page, 'admin', 'admin');

    await page
      .getByRole('navigation', { name: 'Workspace views' })
      .getByRole('button', { name: 'Admin', exact: true })
      .click();
    const nav = page.getByLabel('Admin sections');
    await expect(nav).toBeVisible();

    for (const label of ['Overview', 'Stories', 'Users', 'Pricing', 'Payments']) {
      await nav.getByRole('button', { name: label }).click();
      await page.waitForTimeout(250);
    }

    // Stories tab filter check
    await nav.getByRole('button', { name: 'Stories' }).click();
    const statusFilter = page.getByLabel('Filter stories by status');
    await expect(statusFilter).toBeVisible();
    await statusFilter.selectOption('published');
    await statusFilter.selectOption('');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('mobile viewport renders Library and Reader without horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    await page.goto('/');
    await expect(page.getByRole('button', { name: /Start Reading/i })).toBeVisible();

    const libraryOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(libraryOverflow).toBeLessThanOrEqual(4);

    // Open featured story into Reader
    await page.getByRole('button', { name: /Start Reading/i }).click();
    await expect(page.locator('article')).toBeVisible();

    const readerOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(readerOverflow).toBeLessThanOrEqual(4);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
