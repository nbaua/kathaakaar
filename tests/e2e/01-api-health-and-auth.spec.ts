import { expect, test } from '@playwright/test';
import { getPublishedStories, loginViaApi, logoutViaApi } from './helpers';

test.describe('API health, auth & RBAC', () => {
  test('public endpoints return healthy payloads and errors are shaped properly', async ({
    request,
    baseURL,
  }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);

    const stories = await getPublishedStories(request);
    expect(stories.length).toBeGreaterThanOrEqual(10);

    const billing = await request.get('/api/billing/plans');
    expect(billing.status()).toBe(200);
    const billingBody = await billing.json();
    expect(billingBody.plans).toBeTruthy();

    const covers = await request.get('/api/covers');
    expect(covers.status()).toBe(200);

    const unknownApi = await request.get('/api/does-not-exist');
    expect(unknownApi.status()).toBe(404);

    const missingStory = await request.get('/api/stories/nonexistent-story-id');
    expect(missingStory.status()).toBe(404);

    // Malformed JSON payload returns 400
    const badJsonRes = await fetch(`${baseURL}/api/auth/writer-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad json',
    });
    expect(badJsonRes.status).toBe(400);
  });

  test('unauthenticated requests to protected endpoints return 401', async ({
    request,
  }) => {
    const checks = [
      request.get('/api/account/reading-state'),
      request.get('/api/account/summary'),
      request.get('/api/admin/overview'),
      request.get('/api/admin/users'),
      request.get('/api/admin/payments'),
      request.post('/api/stories', { data: { title: 'Blocked' } }),
    ];
    for (const res of await Promise.all(checks)) {
      expect(res.status()).toBe(401);
    }
  });

  test('invalid credentials and OTP codes are rejected cleanly', async ({
    request,
  }) => {
    const badLogin = await request.post('/api/auth/writer-login', {
      data: { username: 'aarav', password: 'wrong-password' },
    });
    expect(badLogin.status()).toBe(401);

    const badEmail = await request.post('/api/auth/request-code', {
      data: { email: 'not-an-email' },
    });
    expect(badEmail.status()).toBe(400);

    const reqCode = await request.post('/api/auth/request-code', {
      data: { email: 'e2e-reader@example.com' },
    });
    expect(reqCode.status()).toBe(200);

    const wrongOtp = await request.post('/api/auth/verify-code', {
      data: { email: 'e2e-reader@example.com', code: '0000' },
    });
    expect([400, 401]).toContain(wrongOtp.status());
  });

  test('writer login, session lifecycle, and RBAC enforcement', async ({
    request,
  }) => {
    const user = await loginViaApi(request, 'aarav', 'aarav');
    expect(user.role).toBe('writer');

    const me = await request.get('/api/auth/me');
    expect(me.status()).toBe(200);
    expect((await me.json()).user.username).toBe('aarav');

    // Writer must be blocked from admin endpoints
    expect((await request.get('/api/admin/overview')).status()).toBe(403);
    expect((await request.get('/api/admin/users')).status()).toBe(403);
    expect((await request.get('/api/admin/payments')).status()).toBe(403);

    // Writer must be blocked from mutating another writer's story
    const stories = await getPublishedStories(request);
    const otherStory = stories.find(
      (s) => s.ownerId && s.ownerId !== user.id
    );
    expect(otherStory, 'Expected at least one story owned by another author').toBeTruthy();

    const forbiddenPatch = await request.patch(`/api/stories/${otherStory!.id}`, {
      data: { title: 'Unauthorized Edit Attempt' },
    });
    expect(forbiddenPatch.status()).toBe(403);

    const forbiddenDelete = await request.delete(`/api/stories/${otherStory!.id}`);
    expect(forbiddenDelete.status()).toBe(403);

    await logoutViaApi(request);
    const meAfter = await request.get('/api/auth/me');
    expect((await meAfter.json()).user).toBeNull();
  });

  test('admin can access overview, users, stories, pricing, and payments', async ({
    request,
  }) => {
    const admin = await loginViaApi(request, 'admin', 'admin');
    expect(admin.role).toBe('admin');

    for (const endpoint of [
      '/api/admin/overview',
      '/api/admin/users',
      '/api/admin/stories',
      '/api/admin/pricing',
      '/api/admin/payments',
    ]) {
      const res = await request.get(endpoint);
      expect(res.status(), endpoint).toBe(200);
    }

    await logoutViaApi(request);
  });
});
