import { expect, test } from '@playwright/test';
import { attachErrorCollectors, signInAsStaffViaUi } from './helpers';

test.describe('Routing, /login guards, Author Studio & audit logs', () => {
  test('unauthenticated visits to /admin and /author redirect to /login?next=...', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    await page.goto('/admin/users');
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fusers$/);
    await expect(page.getByRole('heading', { name: 'Sign in to KathaaKaar' })).toBeVisible();
    await expect(page.getByText(/continue to \/admin\/users/i)).toBeVisible();

    await page.goto('/author/dashboard');
    await expect(page).toHaveURL(/\/login\?next=%2Fauthor%2Fdashboard$/);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('login from /login?next=/admin/users lands on /admin/users, syncs tabs & survives reload', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    await page.goto('/admin/users');
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fusers$/);

    await page.getByLabel('Username').fill('admin');
    await page.getByLabel('Password').fill('admin');
    await page.getByRole('main').getByRole('button', { name: /^Sign in$/ }).click();

    await expect(page).toHaveURL(/\/admin\/users$/);
    await expect(page.getByLabel('Admin sections')).toBeVisible();

    // Reload stays on /admin/users
    await page.reload();
    await expect(page).toHaveURL(/\/admin\/users$/);
    await expect(page.getByLabel('Admin sections')).toBeVisible();

    // Clicking tabs updates URL & back button navigates back
    const nav = page.getByLabel('Admin sections');
    await nav.getByRole('button', { name: 'Stories' }).click();
    await expect(page).toHaveURL(/\/admin\/stories$/);

    await nav.getByRole('button', { name: 'Pricing' }).click();
    await expect(page).toHaveURL(/\/admin\/pricing$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/stories$/);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('open redirect ?next=//evil.example is blocked on /login', async ({ page }) => {
    await page.goto('/login?next=//evil.example/phish');
    await page.getByRole('button', { name: /Writers & Admins/i }).click();
    await page.getByLabel('Username').fill('admin');
    await page.getByLabel('Password').fill('admin');
    await page.getByRole('main').getByRole('button', { name: /^Sign in$/ }).click();

    await expect(page).toHaveURL(/\/admin\/overview$/);
  });

  test('writer sees Access denied on /admin/overview and can use Author Studio', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    await page.goto('/');
    await signInAsStaffViaUi(page, 'aarav', 'aarav');

    await page.goto('/admin/overview');
    await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
    await page.getByRole('button', { name: 'Author Studio' }).click();

    await expect(page).toHaveURL(/\/author\/dashboard$/);
    await expect(page.getByText('Author Studio')).toBeVisible();
    await expect(page.getByText('Recently Updated')).toBeVisible();

    await page
      .getByLabel('Author sections')
      .getByRole('button', { name: 'My Stories' })
      .click();
    await expect(page).toHaveURL(/\/author\/stories$/);
    await expect(page.getByRole('textbox', { name: 'Filter author stories' })).toBeVisible();

    // Check mobile viewport overflow on /author/dashboard
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/author/dashboard');
    await expect(page.getByText('Recently Updated')).toBeVisible();
    const authorOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(authorOverflow).toBeLessThanOrEqual(4);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('direct /story/:storyId URL opens the story and survives reload', async ({
    page,
    request,
  }) => {
    const storiesRes = await request.get('/api/stories');
    expect(storiesRes.ok()).toBeTruthy();
    const { stories } = await storiesRes.json();
    const first = stories[0];
    expect(first?.id).toBeTruthy();

    await page.goto(`/story/${first.id}`);
    await expect(page.getByText('Contents', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/story/${first.id}`));

    await page.reload();
    await expect(page.getByText('Contents', { exact: true })).toBeVisible();
  });

  test('/api/admin/logs enforces RBAC, records audit events, and redacts secrets', async ({
    playwright,
    baseURL,
  }) => {
    const unauthCtx = await playwright.request.newContext({ baseURL });
    const unauthRes = await unauthCtx.get('/api/admin/logs');
    expect(unauthRes.status()).toBe(401);
    await unauthCtx.dispose();

    const writerCtx = await playwright.request.newContext({ baseURL });
    const wLogin = await writerCtx.post('/api/auth/writer-login', {
      data: { username: 'aarav', password: 'aarav' },
    });
    expect(wLogin.ok()).toBeTruthy();
    const writerLogsRes = await writerCtx.get('/api/admin/logs');
    expect(writerLogsRes.status()).toBe(403);
    await writerCtx.dispose();

    const adminCtx = await playwright.request.newContext({ baseURL });
    const badLogin = await adminCtx.post('/api/auth/writer-login', {
      data: { username: 'admin', password: 'wrong-secret-password-999' },
    });
    expect(badLogin.status()).toBe(401);

    const aLogin = await adminCtx.post('/api/auth/writer-login', {
      data: { username: 'admin', password: 'admin' },
    });
    expect(aLogin.ok()).toBeTruthy();

    const logsRes = await adminCtx.get('/api/admin/logs?category=auth&pageSize=20');
    expect(logsRes.ok()).toBeTruthy();
    const payload = await logsRes.json();
    expect(Array.isArray(payload.items)).toBe(true);
    expect(payload.items.length).toBeGreaterThan(0);

    const serialized = JSON.stringify(payload.items);
    expect(serialized).not.toContain('wrong-secret-password-999');
    expect(
      payload.items.some((entry: { action: string }) => entry.action === 'auth.staff_login_failed')
    ).toBe(true);
    expect(
      payload.items.some((entry: { action: string }) => entry.action === 'auth.staff_login_success')
    ).toBe(true);

    await adminCtx.dispose();
  });
});
