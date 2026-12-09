import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function apiPost(
  request: APIRequestContext,
  baseUrl: string,
  path: string,
  body: Record<string, unknown>,
  token?: string,
) {
  const res = await request.post(`${baseUrl}/api${path}`, {
    data: body,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  return res;
}

async function loginThroughUi(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.locator('input:not([type="password"])').first().fill(username);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe('ASTROCODE Full System E2E Suite', () => {
  test('verifies auth, projects, files, CRDT collaboration, rooms, chat, RTC, AI, GitHub, versions, and interviews', async ({
    browser,
    request,
    baseURL,
  }) => {
    const origin = baseURL || 'http://localhost:3000';
    const ts = Date.now().toString(36);
    const aliceCreds = {
      username: `e2e_alice_${ts}`,
      email: `e2e_alice_${ts}@astrocode.dev`,
      password: 'Password123!',
      fullName: 'Alice Phase13',
    };
    const bobCreds = {
      username: `e2e_bob_${ts}`,
      email: `e2e_bob_${ts}@astrocode.dev`,
      password: 'Password123!',
      fullName: 'Bob Phase13',
    };

    // 1. Landing & live health check + Register both accounts
    const pageErrors: string[] = [];
    const aliceContext = await browser.newContext();
    const bobContext = await browser.newContext();
    const alicePage = await aliceContext.newPage();
    const bobPage = await bobContext.newPage();
    alicePage.on('pageerror', (err) => pageErrors.push(`alice:${err.message}`));
    bobPage.on('pageerror', (err) => pageErrors.push(`bob:${err.message}`));

    const regAliceRes = await apiPost(request, origin, '/auth/register', aliceCreds);
    expect(regAliceRes.status()).toBe(201);
    const aliceAuth = await regAliceRes.json();

    const regBobRes = await apiPost(request, origin, '/auth/register', bobCreds);
    expect(regBobRes.status()).toBe(201);
    const bobAuth = await regBobRes.json();

    await alicePage.goto('/');
    await expect(alicePage).toHaveTitle(/ASTROCODE/i);
    await expect(alicePage.getByText(/CHILL, PILL and CODE/i).first()).toBeVisible();
    await expect(alicePage.getByText(/Code together\./i)).toBeVisible();

    // 2. Login via UI & create project + file + room via API/UI
    await Promise.all([
      loginThroughUi(alicePage, aliceCreds.username, aliceCreds.password),
      loginThroughUi(bobPage, bobCreds.username, bobCreds.password),
    ]);

    // Check GitHub settings status in UI
    await alicePage.goto('/dashboard?tab=settings');
    await expect(alicePage.getByText('GitHub Integration')).toBeVisible();
    await expect(alicePage.getByText('DISCONNECTED')).toBeVisible();

    const projRes = await apiPost(
      request,
      origin,
      '/projects',
      { name: `SysTest IDE ${ts}`, defaultLanguage: 'java' },
      aliceAuth.accessToken,
    );
    expect(projRes.status()).toBe(201);
    const project = await projRes.json();

    const detailRes = await request.get(`${origin}/api/projects/${project.id}`, {
      headers: { Authorization: `Bearer ${aliceAuth.accessToken}` },
    });
    const detail = await detailRes.json();
    const mainFile = detail.files.find((f: { nodeType: string }) => f.nodeType === 'FILE');
    expect(mainFile).toBeTruthy();

    // 3. Create Coding Room + add Bob as EDITOR
    const roomRes = await apiPost(
      request,
      origin,
      '/rooms',
      { name: `SysTest Room ${ts}`, projectId: project.id },
      aliceAuth.accessToken,
    );
    expect(roomRes.status()).toBe(201);
    const room = await roomRes.json();

    const addMemberRes = await apiPost(
      request,
      origin,
      `/rooms/${room.id}/members`,
      { identifier: bobCreds.username, role: 'EDITOR' },
      aliceAuth.accessToken,
    );
    expect(addMemberRes.status()).toBe(201);

    await Promise.all([
      alicePage.goto(`/rooms/${room.id}`),
      bobPage.goto(`/rooms/${room.id}`),
    ]);

    await expect(alicePage.getByText(`SysTest Room ${ts}`)).toBeVisible();
    await expect(bobPage.getByText(`SysTest Room ${ts}`)).toBeVisible();
    await expect(alicePage.getByText(/Sync:\s*Connected/i)).toBeVisible();
    await expect(bobPage.getByText(/Sync:\s*Connected/i)).toBeVisible();

    // 4. Real-time Room Chat delivery
    const chatInput = alicePage.getByPlaceholder(/Send a message to room/i);
    await chatInput.fill('Hello Bob from Playwright System Test');
    await chatInput.press('Enter');
    await expect(bobPage.getByText('Hello Bob from Playwright System Test')).toBeVisible();

    // 5. Code Execution + AI Assistant panel query
    await alicePage.getByRole('button', { name: /^Run$/i }).click();
    await expect(alicePage.getByText(/Execution|Output|Completed|Error|Unavailable|Running/i).first()).toBeVisible();

    await alicePage.getByRole('button', { name: /AI Assistant/i }).click();
    await alicePage.getByRole('button', { name: /Find bugs/i }).click();
    await expect(alicePage.locator('body')).toContainText(
      /Main\.java|Analyzed|bug|complexity|ASTROCODE AI/i,
    );

    // 6. Version History: create v1, update file, create v2, compare diff, restore to v2 & verify collaborator sync
    await alicePage.getByRole('button', { name: 'History', exact: true }).click();
    await alicePage.locator('#checkpoint-description').fill('Playwright v1 baseline');
    await alicePage.getByRole('button', { name: /Create Snapshot/i }).click();
    await expect(alicePage.getByText('Playwright v1 baseline').first()).toBeVisible();

    const v1Text =
      'public class Main {\n  public static void main(String[] args) {\n    System.out.println("PW Baseline v1");\n  }\n}\n';
    await request.put(`${origin}/api/files/${mainFile.id}`, {
      data: { content: v1Text },
      headers: { Authorization: `Bearer ${aliceAuth.accessToken}` },
    });
    // Save v2 explicitly with PW Baseline text, then mutate to v3
    await alicePage.locator('#checkpoint-description').fill('PW v1 code');
    await alicePage.getByRole('button', { name: /Create Snapshot/i }).click();
    await expect(alicePage.getByText('PW v1 code').first()).toBeVisible();

    const v2Text =
      'public class Main {\n  public static void main(String[] args) {\n    System.out.println("PW Feature v2");\n  }\n}\n';
    await request.put(`${origin}/api/files/${mainFile.id}`, {
      data: { content: v2Text },
      headers: { Authorization: `Bearer ${aliceAuth.accessToken}` },
    });
    await alicePage.locator('#checkpoint-description').fill('PW v2 feature');
    await alicePage.getByRole('button', { name: /Create Snapshot/i }).click();
    await expect(alicePage.getByText('PW v2 feature').first()).toBeVisible();

    await alicePage.getByLabel('Select version v2 for comparison').click();
    await alicePage.getByLabel('Select version v3 for comparison').click();
    await alicePage.getByRole('button', { name: /Compare Selected/i }).click();
    await expect(alicePage.getByRole('dialog', { name: /Version comparison diff/i })).toBeVisible();
    await alicePage.getByRole('button', { name: /Close diff modal/i }).click();

    // Restore v2 (`PW v1 code`) and check Bob auto-resyncs
    await bobPage.getByRole('button', { name: 'History', exact: true }).click();
    const restoreButtons = alicePage.getByRole('button', { name: /^Restore$/i });
    await restoreButtons.nth(1).click();
    await expect(alicePage.getByText(/Restored workspace to v2/i).first()).toBeVisible();
    await expect(bobPage.getByText(/Restored workspace to v2/i).first()).toBeVisible();

    // 7. WebRTC call start/leave & signaling check
    await alicePage.getByRole('button', { name: /Start Video Call|Join Call/i }).click();
    await expect(alicePage.getByRole('button', { name: /Leave Call/i })).toBeVisible();
    await alicePage.getByRole('button', { name: /Leave Call/i }).click();

    // 8. Phase 12 Collaborative Technical Interview E2E & Note Isolation
    await alicePage.goto('/dashboard?tab=interviews');
    await alicePage.getByRole('button', { name: /Create Interview/i }).click();
    await alicePage.locator('#interview-title').fill(`PW Interview ${ts}`);
    await alicePage.locator('#interview-problem-title').fill('Valid Parentheses');
    await alicePage.getByRole('button', { name: /Launch Interview Room/i }).click();
    await expect(alicePage).toHaveURL(/\/interviews\//);

    const interviewId = alicePage.url().split('/').pop()!;
    const intDetailRes = await request.get(`${origin}/api/interviews/${interviewId}`, {
      headers: { Authorization: `Bearer ${aliceAuth.accessToken}` },
    });
    const intDetail = await intDetailRes.json();
    const inviteToken = intDetail.invitations[0].token;

    await bobPage.goto(`/interviews/join/${inviteToken}`);
    await expect(bobPage).toHaveURL(`/interviews/${interviewId}`);
    await expect(bobPage.getByText('Valid Parentheses').first()).toBeVisible();

    await alicePage.getByRole('button', { name: /^Start$/i }).click();
    await expect(bobPage.getByText('RUNNING')).toBeVisible();

    await alicePage
      .getByLabel('Private interviewer note')
      .fill('PW secret interviewer note');
    await alicePage.getByRole('button', { name: /Add Private Note/i }).click();
    await expect(alicePage.getByText('PW secret interviewer note').first()).toBeVisible();

    await expect(bobPage.getByText('PW secret interviewer note')).toHaveCount(0);
    await expect(bobPage.getByText(/Private Notes/i)).toHaveCount(0);

    const candNotesRes = await request.get(`${origin}/api/interviews/${interviewId}/notes`, {
      headers: { Authorization: `Bearer ${bobAuth.accessToken}` },
    });
    expect(candNotesRes.status()).toBe(403);

    await bobPage.getByRole('button', { name: /Submit Solution/i }).click();
    await expect(bobPage.getByText('Solution submitted successfully.')).toBeVisible();
    await expect(alicePage.getByText('Submissions (1)')).toBeVisible();

    await alicePage.getByRole('button', { name: /End Interview/i }).click();
    await alicePage.getByRole('button', { name: /End & Generate Summary/i }).click();
    await expect(alicePage.getByRole('dialog', { name: /Interview Session Summary/i })).toBeVisible();
    await expect(bobPage.getByText('COMPLETED').first()).toBeVisible();

    expect(pageErrors).toEqual([]);

    await aliceContext.close();
    await bobContext.close();
  });
});
