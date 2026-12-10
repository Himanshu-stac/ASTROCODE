import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

interface MockSentEmail {
  id: string;
  to: string;
  templateIdentifier: string;
  subject: string;
  textBody: string;
  primaryUrl: string | null;
}

async function fetchLatestEmailUrl(
  request: APIRequestContext,
  origin: string,
  recipient: string,
  templateIdentifier: string,
): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await request.get(`${origin}/api/dev/mock-emails`, {
      params: { recipient },
    });
    if (res.ok()) {
      const list = (await res.json()) as MockSentEmail[];
      const match = [...list]
        .reverse()
        .find((item) => item.templateIdentifier === templateIdentifier && item.primaryUrl);
      if (match?.primaryUrl) {
        return match.primaryUrl;
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${templateIdentifier} email to ${recipient}`);
}

async function registerAndVerifyViaUi(
  page: Page,
  request: APIRequestContext,
  origin: string,
  creds: { username: string; email: string; password: string; fullName: string },
) {
  await page.goto('/register');
  await page.getByPlaceholder('Alex Mercer').fill(creds.fullName);
  await page.getByPlaceholder('alex_dev').fill(creds.username);
  await page.getByPlaceholder('alex@astrocode.dev').fill(creds.email);
  await page.getByPlaceholder(/Minimum 8 chars/i).fill(creds.password);
  await page.getByPlaceholder('Re-enter your password').fill(creds.password);
  await page.getByRole('button', { name: /Create Account/i }).click();

  await expect(page).toHaveURL(/\/check-email/);
  const verifyUrl = await fetchLatestEmailUrl(request, origin, creds.email, 'verify-email');
  const parsed = new URL(verifyUrl);
  await page.goto(`${parsed.pathname}${parsed.search}`);

  await expect(page.getByText(/Confirm email verification/i)).toBeVisible();
  await page.getByLabel(/Registration password/i).fill(creds.password);
  await page.getByRole('button', { name: /Verify email address/i }).click();
  await expect(page.getByText(/Email verified/i)).toBeVisible();

  await page.goto('/login');
  await page.locator('input:not([type="password"])').first().fill(creds.email);
  await page.locator('input[type="password"]').fill(creds.password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe('ASTROCODE Phase 12 Verification, Password Recovery, Invitations & Notifications E2E', () => {
  test('Scenarios A-F: verification, consent invitations (accept/decline/unregistered), password reset & security checks', async ({
    browser,
    request,
    baseURL,
  }) => {
    const origin = baseURL || 'http://localhost:3000';
    const ts = Date.now().toString(36);

    const userA = {
      username: `e2e_a_${ts}`,
      email: `e2e_a_${ts}@astrocode.test`,
      password: 'Password123!',
      fullName: 'User Alpha',
    };
    const userB = {
      username: `e2e_b_${ts}`,
      email: `e2e_b_${ts}@astrocode.test`,
      password: 'Password123!',
      fullName: 'User Beta',
    };
    const unregEmail = `e2e_unreg_${ts}@astrocode.test`;

    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    // Scenario A: Registration -> unverified restriction -> email verification -> login
    await registerAndVerifyViaUi(pageA, request, origin, userA);
    await registerAndVerifyViaUi(pageB, request, origin, userB);

    // Log in via API for API-level security assertions too
    const loginARes = await request.post(`${origin}/api/auth/login`, {
      data: { identifier: userA.email, password: userA.password },
    });
    expect(loginARes.ok()).toBeTruthy();
    const tokenA = (await loginARes.json()).accessToken as string;

    const loginBRes = await request.post(`${origin}/api/auth/login`, {
      data: { identifier: userB.email, password: userB.password },
    });
    expect(loginBRes.ok()).toBeTruthy();
    const tokenB = (await loginBRes.json()).accessToken as string;

    // Scenario B: User A creates project, invites User B -> B denied before accept -> B accepts -> collaborative project accessible
    const projRes = await request.post(`${origin}/api/projects`, {
      data: { name: `Collab Invite ${ts}`, description: 'E2E', defaultLanguage: 'java' },
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(projRes.status()).toBe(201);
    const project = (await projRes.json()) as { id: string; name: string };

    await pageA.goto(`/projects/${project.id}`);
    await expect(pageA.getByRole('button', { name: /Collaborators \(1\)/i })).toBeVisible();
    await pageA.getByRole('button', { name: /Collaborators \(1\)/i }).click();
    await pageA.getByLabel(/Collaborator email or username/i).fill(userB.username);
    await pageA.getByRole('button', { name: /Send Invitation/i }).click();
    await expect(pageA.getByText(/Pending Invitations \(1\)/i)).toBeVisible();

    // User B is blocked from reading the project before accepting
    const preAcceptGet = await request.get(`${origin}/api/projects/${project.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(preAcceptGet.status()).toBe(403);

    // User B checks notification badge and accepts from Invitations page
    await pageB.goto('/dashboard?tab=invitations');
    await expect(pageB.getByText(project.name)).toBeVisible();
    await pageB.getByRole('button', { name: /^Accept$/i }).click();
    await expect(pageB.getByText(new RegExp(`Joined "${project.name}"`, 'i'))).toBeVisible();

    const postAcceptGet = await request.get(`${origin}/api/projects/${project.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(postAcceptGet.status()).toBe(200);

    // Scenario C: User A invites User B to project #2 and User B declines -> no access
    const proj2Res = await request.post(`${origin}/api/projects`, {
      data: { name: `Declined Repo ${ts}`, description: 'E2E2', defaultLanguage: 'python' },
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const project2 = (await proj2Res.json()) as { id: string; name: string };

    const inv2Res = await request.post(`${origin}/api/projects/${project2.id}/invitations`, {
      data: { recipient: userB.email, requestedRole: 'VIEWER', message: 'Check repo' },
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(inv2Res.status()).toBe(201);

    await pageB.getByRole('button', { name: /Notifications/i }).first().click();
    await pageB.getByRole('button', { name: /Invitations/i }).first().click();
    await expect(pageB.getByText(project2.name)).toBeVisible();
    await pageB.getByRole('button', { name: /^Decline$/i }).click();
    await expect(pageB.getByText(new RegExp(`Declined invitation for "${project2.name}"`, 'i'))).toBeVisible();

    const declinedGet = await request.get(`${origin}/api/projects/${project2.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(declinedGet.status()).toBe(403);

    // Scenario D: Invite unregistered email -> register -> verify -> pending invite appears & accepted
    const invUnregRes = await request.post(`${origin}/api/projects/${project2.id}/invitations`, {
      data: { recipient: unregEmail, requestedRole: 'EDITOR' },
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(invUnregRes.status()).toBe(201);

    const contextC = await browser.newContext();
    const pageC = await contextC.newPage();
    await registerAndVerifyViaUi(pageC, request, origin, {
      username: `e2e_c_${ts}`,
      email: unregEmail,
      password: 'Password123!',
      fullName: 'User Charlie',
    });
    await pageC.goto('/dashboard?tab=invitations');
    await expect(pageC.getByText(project2.name)).toBeVisible();
    await pageC.getByRole('button', { name: /^Accept$/i }).click();
    await expect(pageC.getByText(new RegExp(`Joined "${project2.name}"`, 'i'))).toBeVisible();
    await contextC.close();

    // Scenario E & F: Password reset & token invalidation
    await pageB.goto('/forgot-password');
    await pageB.getByLabel(/Email address/i).fill(userB.email);
    await pageB.getByRole('button', { name: /Send reset link/i }).click();
    await expect(pageB.getByText(/password reset instructions have been sent/i)).toBeVisible();

    const resetUrl = await fetchLatestEmailUrl(request, origin, userB.email, 'password-reset');
    const resetParsed = new URL(resetUrl);
    await pageB.goto(`${resetParsed.pathname}${resetParsed.search}`);
    await pageB.getByLabel(/^New password$/i).fill('NewPassword456!');
    await pageB.getByLabel(/Confirm new password/i).fill('NewPassword456!');
    await pageB.getByRole('button', { name: /Update password/i }).click();
    await expect(pageB.getByText(/Your password has been updated/i)).toBeVisible();

    // Old JWT of User B must now be rejected (401)
    const staleJwtCheck = await request.get(`${origin}/api/projects/${project.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(staleJwtCheck.status()).toBe(401);

    // Invalid token check on verify-email
    await pageA.goto('/verify-email?token=totally-invalid-token');
    await expect(pageA.getByText(/not found|invalid/i)).toBeVisible();

    await contextA.close();
    await contextB.close();
  });
});
