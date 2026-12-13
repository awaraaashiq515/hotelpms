/**
 * Does every main screen still load for a signed-in operator?
 *
 * This is the cheapest test that would have caught most of what the December
 * 2026 audit found by hand: screens that throw on first paint, routes that
 * 500, and client-side errors nobody sees because the page still renders
 * something. It asserts no uncaught page error and no failed request to the
 * app's own origin — not that the numbers are right, which is the unit
 * suite's job.
 *
 * Routes come from the live sidebar inventory in the audit.
 */
import { expect, test, type ConsoleMessage } from '@playwright/test';

/** The screens an operator reaches most, one per module group. */
const SCREENS: Array<{ path: string; label: string }> = [
  { path: '/hotel/dashboard', label: 'Dashboard' },
  { path: '/hotel/operations-dashboard', label: 'Operations dashboard' },
  { path: '/hotel/bookings', label: 'Bookings' },
  { path: '/hotel/calendar', label: 'Availability calendar' },
  { path: '/hotel/rooms', label: 'Rooms' },
  { path: '/hotel/checkin', label: 'Check-in' },
  { path: '/hotel/checkout', label: 'Check-out' },
  { path: '/hotel/billing', label: 'Folios and billing' },
  { path: '/hotel/invoices', label: 'Invoices' },
  { path: '/hotel/night-audit', label: 'Night audit' },
  { path: '/hotel/housekeeping', label: 'Housekeeping' },
  { path: '/hotel/maintenance', label: 'Maintenance' },
  { path: '/hotel/guests', label: 'Guests' },
  { path: '/hotel/reports', label: 'Reports' },
  { path: '/hotel/inventory', label: 'Inventory' },
  { path: '/hotel/staff', label: 'Staff' },
];

/** Console noise that is not worth failing a build over. */
function isIgnorableConsoleError(message: ConsoleMessage): boolean {
  const text = message.text();
  return (
    // React's dev-only hydration and key warnings are a separate concern.
    text.includes('Warning:') ||
    // Next.js dev overlay chatter.
    text.includes('Fast Refresh') ||
    // Sentry is inert without a DSN in the test environment.
    text.includes('Sentry') ||
    // Browsers log blocked third-party resources the app does not control.
    text.includes('net::ERR_BLOCKED_BY_CLIENT')
  );
}

for (const screen of SCREENS) {
  test(`${screen.label} loads without errors`, async ({ page, baseURL }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];

    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !isIgnorableConsoleError(m)) {
        consoleErrors.push(m.text());
      }
    });
    page.on('response', (r) => {
      // Only this app's own requests; a third-party pixel failing is not a bug
      // in the PMS.
      if (baseURL && r.url().startsWith(baseURL) && r.status() >= 500) {
        failedRequests.push(`${r.status()} ${r.url()}`);
      }
    });

    const response = await page.goto(screen.path, { waitUntil: 'domcontentloaded' });

    expect(response?.status(), `${screen.path} returned ${response?.status()}`)
      .toBeLessThan(400);

    // The app is a single-page shell that shows a loading screen first; wait
    // for it to settle before judging what rendered.
    await page.waitForLoadState('networkidle').catch(() => {});

    // Something was actually rendered, not a blank shell.
    await expect(page.locator('body')).not.toBeEmpty();

    expect(pageErrors, `uncaught errors on ${screen.path}`).toEqual([]);
    expect(failedRequests, `server errors on ${screen.path}`).toEqual([]);
    expect(consoleErrors, `console errors on ${screen.path}`).toEqual([]);
  });
}

test('the signed-in session reaches the dashboard', async ({ page }) => {
  await page.goto('/hotel/dashboard');
  await expect(page).toHaveURL(/\/hotel\/dashboard/);
});
