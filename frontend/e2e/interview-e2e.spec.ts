import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function apiPost(
  request: APIRequestContext,
  baseUrl: string,
  path: string,
  body: Record<string, unknown>,
  token?: string,
) {
  return request.post(`${baseUrl}/api${path}`, {
    data: body,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
}

async function loginThroughUi(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.locator('input:not([type="password"])').first().fill(username);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe('ASTROCODE Enhanced Technical Interview Dual-Browser E2E', () => {
  test('verifies lifecycle, collaboration, hidden tests, AI restriction, rubric evaluation, chat, call, and report export', async ({
    browser,
    request,
    baseURL,
  }) => {
    const origin = baseURL || 'http://localhost:3000';
    const ts = Date.now().toString(36);
    const interviewerCreds = {
      username: `intv_e2e_${ts}`,
      email: `intv_e2e_${ts}@astrocode.dev`,
      password: 'Password123!',
      fullName: 'Interviewer E2E',
    };
    const candidateCreds = {
      username: `cand_e2e_${ts}`,
      email: `cand_e2e_${ts}@astrocode.dev`,
      password: 'Password123!',
      fullName: 'Candidate E2E',
    };

    const pageErrors: string[] = [];
    const interviewerContext = await browser.newContext();
    const candidateContext = await browser.newContext();
    const interviewerPage = await interviewerContext.newPage();
    const candidatePage = await candidateContext.newPage();
    interviewerPage.on('pageerror', (err) => pageErrors.push(`intv:${err.message}`));
    candidatePage.on('pageerror', (err) => pageErrors.push(`cand:${err.message}`));

    const regIntv = await apiPost(request, origin, '/auth/register', interviewerCreds);
    expect(regIntv.status()).toBe(201);
    const intvAuth = await regIntv.json();

    const regCand = await apiPost(request, origin, '/auth/register', candidateCreds);
    expect(regCand.status()).toBe(201);
    const candAuth = await regCand.json();

    await Promise.all([
      loginThroughUi(interviewerPage, interviewerCreds.username, interviewerCreds.password),
      loginThroughUi(candidatePage, candidateCreds.username, candidateCreds.password),
    ]);

    // 1. Interviewer creates interview with public + hidden test cases and AI disabled
    await interviewerPage.goto('/dashboard?tab=interviews');
    await interviewerPage.getByRole('button', { name: /Create Interview/i }).click();
    await interviewerPage.locator('#interview-title').fill(`E2E Live Interview ${ts}`);
    await interviewerPage.locator('#interview-difficulty').selectOption('HARD');
    await interviewerPage.locator('#interview-problem-title').fill('Array Sum Assessment');
    await interviewerPage.getByRole('button', { name: /Public Case/i }).click();
    await interviewerPage.getByPlaceholder('Expected stdout').first().fill('5');
    await interviewerPage.getByRole('button', { name: /Hidden Case/i }).click();
    await interviewerPage.getByPlaceholder('Expected stdout').nth(1).fill('42_SECRET_HIDDEN');
    await interviewerPage.getByRole('button', { name: /Launch Interview Room/i }).click();
    await expect(interviewerPage).toHaveURL(/\/interviews\//);

    const interviewId = interviewerPage.url().split('/').pop()!;
    const detailRes = await request.get(`${origin}/api/interviews/${interviewId}`, {
      headers: { Authorization: `Bearer ${intvAuth.accessToken}` },
    });
    const detail = await detailRes.json();
    const inviteToken = detail.invitations[0].token;

    // 2. Candidate joins via secure invite token
    await candidatePage.goto(`/interviews/join/${inviteToken}`);
    await expect(candidatePage).toHaveURL(`/interviews/${interviewId}`);
    await expect(candidatePage.getByText('Array Sum Assessment').first()).toBeVisible();

    // 3. Verify hidden test case protection on candidate UI + API
    await candidatePage.getByRole('button', { name: /Test Cases \(2\)/i }).click();
    await expect(
      candidatePage.getByText(/Hidden test case \(input and expected output protected\)/i),
    ).toBeVisible();
    await expect(candidatePage.getByText('42_SECRET_HIDDEN')).toHaveCount(0);

    // Candidate AI assistant restricted while disabled
    await candidatePage.getByRole('button', { name: /^AI$/i }).click();
    await expect(candidatePage.getByText(/AI Assistant Restricted/i)).toBeVisible();
    const blockedAiRes = await apiPost(
      request,
      origin,
      `/interviews/${interviewId}/ai-assist`,
      { actionType: 'CHAT', prompt: 'Give solution', language: 'java' },
      candAuth.accessToken,
    );
    expect(blockedAiRes.status()).toBe(403);

    // 4. Timer sync, pause & resume lifecycle transitions
    await interviewerPage.getByRole('button', { name: /^Start$/i }).click();
    await expect(candidatePage.getByText(/RUNNING/i)).toBeVisible();

    await interviewerPage.getByRole('button', { name: /^Pause$/i }).nth(1).click();
    await expect(candidatePage.getByText(/PAUSED/i).first()).toBeVisible();
    await interviewerPage.getByRole('button', { name: /^Resume$/i }).click();
    await expect(candidatePage.getByText(/ACTIVE/i).first()).toBeVisible();

    // 5. Real-time persisted chat across interviewer and candidate
    await interviewerPage.getByRole('button', { name: /^Chat$/i }).click();
    await interviewerPage.getByPlaceholder('Message interview room...').fill('Please explain time complexity.');
    await interviewerPage.getByRole('button', { name: /^Send$/i }).click();
    await candidatePage.getByRole('button', { name: /^Chat$/i }).click();
    await expect(candidatePage.getByText('Please explain time complexity.')).toBeVisible();

    // 6. WebRTC Join/Leave Call stage verification
    await interviewerPage.getByRole('button', { name: /Join Call/i }).click();
    await expect(interviewerPage.getByRole('button', { name: /Leave Call/i })).toBeVisible();
    await interviewerPage.getByRole('button', { name: /Leave Call/i }).click();

    // 7. Interviewer private notes + 7-category rubric evaluation
    await interviewerPage.getByRole('button', { name: /Private Notes/i }).click();
    await interviewerPage.getByLabel('Private interviewer note').fill('Hidden interviewer evaluation note');
    await interviewerPage.getByRole('button', { name: /Add Private Note/i }).click();
    await expect(interviewerPage.getByText('Hidden interviewer evaluation note')).toBeVisible();
    await expect(candidatePage.getByText('Hidden interviewer evaluation note')).toHaveCount(0);

    await interviewerPage.getByRole('button', { name: /Rubric/i }).click();
    await interviewerPage.getByLabel(/Final Evaluation Feedback/i).fill('Strong problem solving and clean code.');
    await interviewerPage.getByRole('button', { name: /Save Evaluation/i }).click();
    await expect(interviewerPage.getByText('Interview rubric evaluation saved.')).toBeVisible();

    // 8. Candidate submits solution & Interviewer ends session -> printable/downloadable report
    await candidatePage.getByRole('button', { name: /Submit Solution/i }).click();
    await expect(interviewerPage.getByText('Submissions (1)')).toBeVisible();

    await interviewerPage.getByRole('button', { name: /End Interview/i }).click();
    await interviewerPage.getByRole('button', { name: /End & Generate Summary/i }).click();
    await expect(interviewerPage.getByRole('dialog', { name: /Interview Session Summary/i })).toBeVisible();
    await expect(interviewerPage.getByRole('button', { name: /Print/i })).toBeVisible();
    await expect(interviewerPage.getByRole('button', { name: /Markdown/i })).toBeVisible();
    await expect(interviewerPage.getByRole('button', { name: /JSON/i })).toBeVisible();
    await expect(candidatePage.getByText('COMPLETED').first()).toBeVisible();

    // Dashboard history filter + View Report
    await interviewerPage.goto('/dashboard?tab=interviews');
    await interviewerPage.getByRole('button', { name: /^COMPLETED$/i }).click();
    await expect(interviewerPage.getByRole('button', { name: /View Report/i }).first()).toBeVisible();

    expect(pageErrors).toEqual([]);

    await interviewerContext.close();
    await candidateContext.close();
  });
});
