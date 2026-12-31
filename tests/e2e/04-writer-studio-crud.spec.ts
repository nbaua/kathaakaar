import { expect, test } from '@playwright/test';
import { loginViaApi, logoutViaApi, signInAsStaffViaUi } from './helpers';

test.describe('Writer studio & full CRUD lifecycle', () => {
  test('writer creates, updates, splits, merges, reorders, outlines, publishes, and deletes a story', async ({
    request,
  }) => {
    const user = await loginViaApi(request, 'aarav', 'aarav');
    expect(user.role).toBe('writer');

    // 1. Create draft story
    const createRes = await request.post('/api/stories', {
      data: {
        title: 'E2E Test Chronicle',
        synopsis: 'Automated test story created inside an isolated SQLite snapshot.',
        genre: 'Mystery',
        language: 'English',
        accessTier: 'free',
        status: 'draft',
      },
    });
    expect([200, 201]).toContain(createRes.status());
    const { story } = await createRes.json();
    expect(story.id).toBeTruthy();

    // 2. Add two chapters
    const ch1Res = await request.post(`/api/stories/${story.id}/chapters`, {
      data: {
        title: 'First Clue',
        content: 'Line one of chapter one.\nLine two begins the secret.\nLine three concludes it.',
        kind: 'chapter',
        isPublished: true,
      },
    });
    expect([200, 201]).toContain(ch1Res.status());
    const ch1 = (await ch1Res.json()).chapter;

    const ch2Res = await request.post(`/api/stories/${story.id}/chapters`, {
      data: {
        title: 'Second Clue',
        content: 'The lantern flickered in the courtyard.',
        kind: 'chapter',
        isPublished: true,
      },
    });
    expect([200, 201]).toContain(ch2Res.status());
    const ch2 = (await ch2Res.json()).chapter;

    // 3. Edit chapter 1 and verify revision history recorded
    const patchCh1 = await request.patch(`/api/chapters/${ch1.id}`, {
      data: {
        title: 'First Clue Revised',
        content: 'Line one revised.\nLine two begins the secret.\nLine three ends it.',
        saveRevisionNote: 'E2E edit',
      },
    });
    expect(patchCh1.status()).toBe(200);

    const revRes = await request.get(`/api/chapters/${ch1.id}/revisions`);
    expect(revRes.status()).toBe(200);
    expect((await revRes.json()).revisions.length).toBeGreaterThanOrEqual(1);

    // 4. Reorder chapters
    const reorderRes = await request.post(`/api/stories/${story.id}/reorder-chapters`, {
      data: { orderedIds: [ch2.id, ch1.id] },
    });
    expect(reorderRes.status()).toBe(200);

    // 5. Split chapter 1 at line 2
    const splitRes = await request.post(`/api/chapters/${ch1.id}/split`, {
      data: {
        title: 'Split Tail',
        startLineNumber: 2,
        content: 'Line one revised.\nLine two begins the secret.\nLine three ends it.',
      },
    });
    expect([200, 201]).toContain(splitRes.status());
    const splitBody = await splitRes.json();
    const newChId = splitBody.newChapter?.id ?? splitBody.chapter?.id;
    expect(newChId).toBeTruthy();

    // 6. Merge split chapter back into ch2
    const mergeRes = await request.post(`/api/chapters/${newChId}/merge`, {
      data: { targetChapterId: ch2.id, deleteSource: true },
    });
    expect(mergeRes.status()).toBe(200);

    // 7. Publish and unpublish story
    const pubRes = await request.patch(`/api/stories/${story.id}`, {
      data: { status: 'published' },
    });
    expect(pubRes.status()).toBe(200);
    expect((await pubRes.json()).story.status).toBe('published');

    const unpubRes = await request.patch(`/api/stories/${story.id}`, {
      data: { status: 'draft' },
    });
    expect(unpubRes.status()).toBe(200);
    expect((await unpubRes.json()).story.status).toBe('draft');

    // 8. Outline CRUD
    const outlineCreate = await request.post(`/api/stories/${story.id}/outline`, {
      data: { title: 'Act I Beat', summary: 'Setup in the old bazaar.', kind: 'chapter' },
    });
    expect([200, 201]).toContain(outlineCreate.status());
    const outlineBody = await outlineCreate.json();
    const outlineItemId = outlineBody.item?.id;
    expect(outlineItemId).toBeTruthy();

    const outlineList = await request.get(`/api/stories/${story.id}/outline`);
    expect(outlineList.status()).toBe(200);
    expect((await outlineList.json()).outline.some((i: { id: string }) => i.id === outlineItemId)).toBeTruthy();

    const outlineDel = await request.delete(`/api/outline/${outlineItemId}`);
    expect(outlineDel.status()).toBe(200);

    // 9. Update account profile bio and verify summary endpoint
    const profileRes = await request.patch('/api/account/profile', {
      data: { bio: 'E2E automated writer bio check.' },
    });
    expect(profileRes.status()).toBe(200);

    const summaryRes = await request.get('/api/account/summary');
    expect(summaryRes.status()).toBe(200);

    // 10. Delete chapter and delete story
    const delCh = await request.delete(`/api/chapters/${ch2.id}`);
    expect(delCh.status()).toBe(200);

    const delStory = await request.delete(`/api/stories/${story.id}`);
    expect(delStory.status()).toBe(200);

    await logoutViaApi(request);
  });

  test('writer UI flow: create story modal, editor view, and delete story', async ({
    page,
  }) => {
    await page.goto('/');
    await signInAsStaffViaUi(page, 'aarav', 'aarav');

    const newStoryBtn = page.getByRole('banner').getByRole('button', { name: 'New Story' });
    await expect(newStoryBtn).toBeVisible();
    await newStoryBtn.click();

    await page.locator('#story-title').fill('Playwright UI Draft Story');
    const dialog = page.getByRole('dialog');
    const createBtn = dialog.getByRole('button', { name: 'Create Story' });
    const nextBtn = dialog.getByRole('button', { name: 'Next', exact: true });
    for (let i = 0; i < 6; i += 1) {
      if (await createBtn.isVisible()) break;
      await nextBtn.click();
      await page.waitForTimeout(100);
    }
    await expect(createBtn).toBeVisible();
    await createBtn.click();

    // After creation, user enters the writer workspace with Editor/Reader toggle
    await expect(page.getByText('Playwright UI Draft Story').first()).toBeVisible();

    // Return to Library and confirm the story is searchable for the owner
    await page.getByRole('button', { name: 'Library' }).click();
    await page.getByLabel('Search stories by title or author').fill('Playwright UI Draft Story');
    await expect(page.getByText('Playwright UI Draft Story').first()).toBeVisible();

    // Delete via UI confirmation dialog
    await page.getByRole('button', { name: 'Delete Playwright UI Draft Story' }).click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: /Delete/i }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByRole('button', { name: 'Delete Playwright UI Draft Story' })).toHaveCount(0);
  });
});
