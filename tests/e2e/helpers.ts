import { expect, type APIRequestContext, type Page } from '@playwright/test';

export function attachErrorCollectors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    if (err.message.includes('WebSocket')) return;
    pageErrors.push(err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignore expected network 401/403/404 messages when testing negative flows or HMR WS logs
      if (
        text.includes('WebSocket') ||
        text.includes('Failed to load resource')
      ) {
        return;
      }
      consoleErrors.push(text);
    }
  });

  return { pageErrors, consoleErrors };
}

export async function signInAsStaffViaUi(
  page: Page,
  username: string,
  password: string
) {
  const signInBtn = page.getByRole('button', { name: 'Sign in', exact: true });
  await expect(signInBtn).toBeVisible();
  await signInBtn.click();

  const dialog = page.getByRole('dialog', { name: /Sign in to KathaaKaar/i });
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: 'Writers', exact: true }).click();
  await dialog.locator('#writer-username').fill(username);
  await dialog.locator('#writer-password').fill(password);
  await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(dialog).toBeHidden();
}

export async function loginViaApi(
  request: APIRequestContext,
  username: string,
  password: string
) {
  const res = await request.post('/api/auth/writer-login', {
    data: { username, password },
  });
  expect(res.ok(), `Expected login for ${username} to succeed`).toBeTruthy();
  const body = await res.json();
  return body.user;
}

export async function logoutViaApi(request: APIRequestContext) {
  await request.post('/api/auth/logout');
}

export async function getPublishedStories(request: APIRequestContext) {
  const res = await request.get('/api/stories');
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  return body.stories as Array<{
    id: string;
    title: string;
    status: string;
    accessTier: string;
    language: string;
    genre?: string;
    authorName?: string;
    chapterCount: number;
    totalWords: number;
    ownerId?: string | null;
    coverImage?: string | null;
  }>;
}
