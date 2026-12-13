/**
 * The sign-in screen, from a clean context with no stored session.
 *
 * The suite's other specs start already authenticated (see global-setup.ts),
 * so this is the only place the real login screen is exercised.
 *
 * Selectors here follow the markup in src/app/login/page.tsx, which does not
 * associate its <label> elements with their inputs — so getByLabel finds
 * nothing and the placeholder is what identifies the email field.
 */
import { expect, test } from '@playwright/test';

// Explicitly no cookies: the whole point is the signed-out state.
test.use({ storageState: { cookies: [], origins: [] } });

const EMAIL_FIELD = 'input[placeholder="name@example.com"]';
const PASSWORD_FIELD = 'input[type="password"]';
const SIGN_IN = { name: 'Sign In', exact: true } as const;

test.describe('sign-in screen', () => {
  test('renders the sign-in form', async ({ page }) => {
    await page.goto('/login');

    await expect(page.locator(EMAIL_FIELD)).toBeVisible();
    await expect(page.locator(PASSWORD_FIELD)).toBeVisible();
    await expect(page.getByRole('button', SIGN_IN)).toBeVisible();
  });

  test('requests a captcha challenge', async ({ page }) => {
    // The captcha arrives as inline SVG from /api/auth/captcha and is injected
    // with dangerouslySetInnerHTML, so there is no img[src] to look for. The
    // request itself is the thing worth asserting: it is what makes
    // programmatic login impossible, and if it ever stops happening the suite
    // should say so rather than quietly start passing.
    const captchaRequest = page.waitForResponse(
      (r) => r.url().includes('/api/auth/captcha') && r.status() === 200,
      { timeout: 20_000 },
    );

    await page.goto('/login');

    const response = await captchaRequest;
    const payload = await response.json();
    expect(payload.svg, 'captcha response carried no svg').toBeTruthy();
    expect(payload.token, 'captcha response carried no token').toBeTruthy();
  });

  test('refuses an empty submission without leaking a stack trace', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByRole('button', SIGN_IN).click({ force: true });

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
