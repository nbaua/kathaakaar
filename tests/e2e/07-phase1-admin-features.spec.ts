import { expect, test } from '@playwright/test';
import {
  attachErrorCollectors,
  getPublishedStories,
  loginViaApi,
  logoutViaApi,
} from './helpers';

test.describe('Phase 1 Admin Operations: Moderation, Settings, Logs & Promos', () => {
  test('reader submits content report -> admin sees badge & resolves -> audited in logs', async ({
    page,
    request,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    const stories = await getPublishedStories(request);
    const story = stories.find((s) => s.accessTier === 'free') ?? stories[0];
    expect(story?.id).toBeTruthy();

    await page.goto(`/story/${story.id}`);
    const reportBtn = page.getByRole('button', { name: 'Report an issue with this chapter' });
    await expect(reportBtn).toBeVisible();
    await reportBtn.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Details').fill('Test formatting glitch detected during E2E verification.');
    await dialog.getByRole('button', { name: /Submit report/i }).click();
    await expect(dialog).toBeHidden();

    // Sign in as admin and verify badge + moderation queue
    await loginViaApi(page.request, 'admin', 'admin');
    await page.goto('/admin/moderation');
    await expect(page.getByTestId('admin-nav-badge-moderation')).toBeVisible();
    await expect(
      page.getByText('Test formatting glitch detected during E2E verification.')
    ).toBeVisible();

    await page.getByRole('button', { name: 'Resolve', exact: true }).first().click();
    await expect(
      page.getByText('Test formatting glitch detected during E2E verification.')
    ).toBeVisible();

    // Verify audit logs tab filters and expands metadata
    await page.goto('/admin/logs');
    await expect(page.getByLabel('Log category filter')).toBeVisible();
    await page
      .getByLabel('Log category filter')
      .getByRole('button', { name: 'Moderation' })
      .click();
    await expect(page.getByText('moderation.report_updated').first()).toBeVisible();

    const inspectBtn = page.getByRole('button', { name: /Inspect/i }).first();
    await inspectBtn.click();
    await expect(page.locator('pre').first()).toBeVisible();

    await logoutViaApi(page.request);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('site settings banner, maintenance mode with admin bypass, and enableReports toggle', async ({
    page,
    browser,
    request,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    const stories = await getPublishedStories(request);
    const freeStory = stories.find((s) => s.accessTier === 'free') ?? stories[0];

    await loginViaApi(page.request, 'admin', 'admin');
    try {
      await page.goto('/admin/settings');
      await expect(page.getByLabel('Announcement banner text')).toBeVisible();

      // Enable announcement banner + maintenance mode + turn off reader reports
      const bannerCheckbox = page
        .locator('label', { hasText: 'Enabled' })
        .locator('input[type="checkbox"]');
      await bannerCheckbox.check();
      await page
        .getByLabel('Announcement banner text')
        .fill('New anthology launching Friday at 8 PM!');
      await page
        .locator('label', { hasText: 'Maintenance mode' })
        .locator('input[type="checkbox"]')
        .check();
      await page
        .locator('label', { hasText: 'Content reporting' })
        .locator('input[type="checkbox"]')
        .uncheck();

      await page.getByRole('button', { name: /Save Settings/i }).click();
      await expect(page.getByText(/settings saved|Site settings updated/i)).toBeVisible();

      // Admin sees announcement banner AND maintenance bypass notice
      await page.goto('/');
      await expect(page.getByTestId('site-announcement-banner')).toContainText(
        'New anthology launching Friday at 8 PM!'
      );
      await expect(page.getByTestId('maintenance-admin-bar')).toBeVisible();

      // Reader reporting button hidden when enableReports is false
      await page.goto(`/story/${freeStory.id}`);
      await expect(
        page.getByRole('button', { name: 'Report an issue with this chapter' })
      ).toHaveCount(0);

      // Anonymous visitor sees Maintenance screen instead of library
      const anonContext = await browser.newContext();
      const anonPage = await anonContext.newPage();
      await anonPage.goto('/');
      await expect(anonPage.getByTestId('maintenance-screen')).toBeVisible();
      await expect(anonPage.getByRole('heading', { name: 'We’ll be right back' })).toBeVisible();
      await anonContext.close();
    } finally {
      // Restore defaults cleanly so following tests aren't blocked by maintenance mode
      await page.request.patch('/api/admin/settings', {
        data: {
          announcementBanner: { enabled: false, text: '', tone: 'info' },
          maintenanceMode: false,
          enableReports: true,
        },
      });
      await logoutViaApi(page.request);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('admin creates gift promo code -> reader validates & redeems at $0 checkout', async ({
    page,
    request,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    const promoCode = `E2EGIFT${Date.now().toString().slice(-4)}`;

    await loginViaApi(page.request, 'admin', 'admin');
    await page.goto('/admin/promos');
    await expect(page.locator('#promo-code')).toBeVisible();

    await page.locator('#promo-code').fill(promoCode);
    await page.locator('#promo-type').selectOption('gift_months');
    await page.locator('#promo-value').fill('1');
    await page.locator('#promo-max-uses').fill('2');
    await page.locator('#promo-notes').fill('E2E free month gift');
    await page.getByRole('button', { name: /Create Promo/i }).click();

    await expect(page.getByText(promoCode)).toBeVisible();
    await expect(page.getByText('1 free month')).toBeVisible();

    // Sign in as a test reader via email code flow and validate/redeem promo
    await logoutViaApi(page.request);
    const testEmail = `e2e-promo-${Date.now()}@example.com`;
    const codeRes = await request.post('/api/auth/request-code', {
      data: { email: testEmail },
    });
    expect(codeRes.ok()).toBeTruthy();

    const verifyRes = await page.request.post('/api/auth/verify-code', {
      data: { email: testEmail, code: '1111' },
    });
    expect(verifyRes.ok()).toBeTruthy();

    // Validate promo code
    const validateRes = await page.request.post('/api/billing/validate-promo', {
      data: { code: promoCode, plan: 'monthly' },
    });
    expect(validateRes.ok()).toBeTruthy();
    const validated = await validateRes.json();
    expect(validated.promo?.valid).toBe(true);
    expect(validated.promo?.finalAmountCents).toBe(0);

    // Redeem with $0 (no card fields needed)
    const checkoutRes = await page.request.post('/api/billing/checkout', {
      data: { plan: 'monthly', promoCode },
    });
    expect(checkoutRes.ok()).toBeTruthy();
    const checkout = await checkoutRes.json();
    expect(checkout.user.hasActivePremium).toBe(true);
    expect(checkout.payment.amountCents).toBe(0);

    // Verify redemption counter incremented on /admin/promos
    await logoutViaApi(page.request);
    await loginViaApi(page.request, 'admin', 'admin');
    await page.goto('/admin/promos');
    const row = page.locator('tr', { hasText: promoCode });
    await expect(row).toContainText('1 / 2');

    await logoutViaApi(page.request);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('mobile 390px viewport has no horizontal overflow on new Phase 1 admin tabs', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    await loginViaApi(page.request, 'admin', 'admin');
    await page.setViewportSize({ width: 390, height: 844 });

    for (const route of ['/admin/moderation', '/admin/promos', '/admin/settings', '/admin/logs']) {
      await page.goto(route);
      await expect(page.getByLabel('Admin sections')).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, `Unexpected horizontal overflow on ${route}: ${overflow}px`).toBeLessThanOrEqual(4);
    }

    await logoutViaApi(page.request);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
