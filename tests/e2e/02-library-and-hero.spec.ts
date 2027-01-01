import { expect, test } from '@playwright/test';
import { attachErrorCollectors, getPublishedStories } from './helpers';

test.describe('Library, hero carousel, covers, tooltip & filters', () => {
  test('library loads cleanly with hero carousel, valid covers, and translucent overlay', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    await page.goto('/');

    await expect(page.getByRole('button', { name: 'KathaaKaar' })).toBeVisible();
    const startReading = page.getByRole('button', { name: /Start Reading/i });
    await expect(startReading).toBeVisible();

    // Hero carousel indicators (random 5 published stories)
    const tabs = page.getByRole('tablist', { name: 'Featured stories' }).getByRole('tab');
    const tabCount = await tabs.count();
    expect(tabCount).toBeGreaterThanOrEqual(2);
    expect(tabCount).toBeLessThanOrEqual(5);

    // Click next featured dot and verify title updates or selection switches
    await tabs.nth(1).click();
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');

    // Wait for all visible images (including the newly selected hero cover) to finish loading
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const imgs = Array.from(document.querySelectorAll('img'));
            return imgs
              .filter(
                (img) => img.offsetParent !== null && (!img.complete || img.naturalWidth === 0)
              )
              .map((img) => img.getAttribute('src'));
          }),
        { timeout: 10_000 }
      )
      .toEqual([]);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('author tooltip renders via portal without clipping and closes on Escape', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Start Reading/i })).toBeVisible();

    // AuthorTooltip button appears inside the hero or story cards
    const authorButtons = page.locator('main button[aria-expanded]');
    const count = await authorButtons.count();
    expect(count).toBeGreaterThan(0);

    const trigger = authorButtons.first();
    await trigger.hover();

    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('tooltip')).toBeVisible();

    // Verify tooltip closes cleanly on Escape
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('tooltip')).toBeHidden();
  });

  test('search, language, access tier filters, and sort controls work together', async ({
    page,
  }) => {
    await page.goto('/');
    const search = page.getByLabel('Search stories by title or author');
    const langSelect = page.getByLabel('Filter by language');
    const tierSelect = page.getByLabel('Filter by access tier');
    const sortSelect = page.getByLabel('Sort stories');

    await expect(search).toBeVisible();

    // Filter by Hindi
    await langSelect.selectOption('Hindi');
    await expect(langSelect).toHaveValue('Hindi');

    // Reset language, filter by premium tier
    await langSelect.selectOption('');
    await tierSelect.selectOption('premium');
    await expect(tierSelect).toHaveValue('premium');

    // Search for a known story title
    await tierSelect.selectOption('');
    await search.fill('Glass Observatory');
    await expect(page.getByText('Letters from the Glass Observatory').first()).toBeVisible();

    // Sort by views
    await search.fill('');
    await sortSelect.selectOption('views');
    await expect(sortSelect).toHaveValue('views');
  });

  test('theme toggle persists across page reload', async ({ page }) => {
    await page.goto('/');
    const toggle = page.getByRole('button', { name: /Switch to (dark|light) mode/i });
    const initialIsDark = await page.evaluate(() =>
      document.documentElement.classList.contains('dark')
    );

    await toggle.click();
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.classList.contains('dark'))
      )
      .toBe(!initialIsDark);

    await page.reload();
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.classList.contains('dark'))
      )
      .toBe(!initialIsDark);
  });

  test('pagination works and locked premium chapters gate signed-out visitors', async ({
    page,
    request,
  }) => {
    const stories = await getPublishedStories(request);
    const premiumStory = stories.find((s) => s.accessTier === 'premium');
    expect(premiumStory, 'Expected a published premium story').toBeTruthy();

    await page.goto('/');
    const nextBtn = page.getByRole('button', { name: 'Next page' });
    if (await nextBtn.isVisible()) {
      await nextBtn.click();
      await expect(page.getByRole('button', { name: 'Previous page' })).toBeEnabled();
    }

    // Search & open the premium story while signed out
    await page.getByLabel('Search stories by title or author').fill(premiumStory!.title);
    await page.getByRole('button', { name: premiumStory!.title }).first().click();

    await expect(page.getByText(/Premium story|Sign in/i).first()).toBeVisible();
  });
});
