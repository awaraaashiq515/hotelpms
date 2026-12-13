/**
 * The sign-in screen, from a clean context with no stored session.
 *
 * The suite's other specs start already authenticated (see global-setup.ts),
 * so this is the only place the real login screen is exercised.
 */
import { expect, test } from '@playwright/test';

// Explicitly no cookies: the whole point is the signed-out state.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('sign-in screen', () => {
  test('renders the sign-in form', async ({ page }) => {
    await page.goto('/login');

    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Sign In', exact: true }),
    ).toBeVisible();
  });

  test('presents a captcha challenge', async ({ page }) => {
    await page.goto('/login');

    // The captcha is served as an image by /api/auth/captcha. Its presence is
    // what makes programmatic login impossible, so if it ever disappears the
    // suite should say so loudly rather than quietly start passing.
    const captcha = page.locator(
      'img[src*="captcha"], canvas[data-captcha], [data-testid="captcha"]',
    );
    await expect(captcha.first()).toBeVisible();
  });

  test('refuses an empty submission without leaking a stack trace', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click({ force: true });

    // Still on the login screen.
    await expect(page).toHaveURL(/\/login/);

    // Whatever the message is, it must not be an internal error dump.
    const body = (await page.locator('body').innerText()).toLowerCase();
    expect(body).not.toContain('at async');
    expect(body).not.toContain('prisma');
    expect(body).not.toContain('.ts:');
  });

  test('a protected screen redirects a signed-out visitor away', async ({
    page,
  }) => {
    await page.goto('/hotel/dashboard');
    await expect(page).not.toHaveURL(/\/hotel\/dashboard/);
  });
});
