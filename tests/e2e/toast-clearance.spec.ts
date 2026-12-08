import { test, expect, Page } from '@playwright/test';
import { dismissWhatsNew, seedAndSignIn } from './helpers';

// Issue #883: a full toast stack must clear the channel composer and its Send
// button even at 320px tall. Unit tests pin the container's classes (see
// ToastContext.test.tsx), but only a real layout engine proves the rendered
// boxes do not overlap and that pointer input still reaches Send.
test.use({ viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true });

test.describe('Toast stack clearance (#883)', () => {
  test.beforeEach(async () => {
    // Skip if local Supabase is not running (e.g. macOS Docker Desktop issue)
    try {
      const res = await fetch('http://127.0.0.1:54321/auth/v1/health');
      if (!res.ok) {
        test.skip(true, 'Local Supabase is not running');
      }
    } catch {
      test.skip(true, 'Local Supabase is not running');
    }
  });

  async function openChannel(page: Page): Promise<void> {
    // Unique per worker: the suite runs fully parallel against one database.
    const email = `test.e2e.toasts.${Date.now()}.${test.info().workerIndex}.${Math.floor(Math.random() * 1e6)}@gmail.com`;
    await page.goto('/login');
    await seedAndSignIn(page, email);
    await page.waitForURL('/');
    await dismissWhatsNew(page);

    await page.locator('[data-testid="create-channel-fab"]').click();
    const name = `Toast Clearance ${Date.now()}`;
    await page.locator('#name').fill(name);
    await page.locator('#characterName').fill('E2E GM');
    await page.getByRole('button', { name: /^Create$/ }).click();
    await expect(page).toHaveURL(/\/channel\/.+/);
    await expect(page.getByRole('heading', { name })).toBeVisible();
  }

  test('five toasts stay clear of the composer and Send still takes pointer input', async ({ page }) => {
    await openChannel(page);
    // Let history and realtime settle at the comfortable height, then shrink:
    // the geometry under test is the 320px-tall stack, not the create flow.
    await page.waitForTimeout(1500);
    await page.setViewportSize({ width: 393, height: 320 });

    await expect(page.getByLabel('Message')).toBeVisible();

    // There is no UI path that raises five toasts at once, so use the dev-only
    // seam (#883). Error toasts live 6s — the widest window against slow CI —
    // and five is MAX_TOASTS, i.e. the tallest the stack can ever get.
    await page.evaluate(() => {
      const w = window as typeof window & {
        __toast?: (message: string, type?: 'success' | 'error' | 'info') => void;
      };
      if (!w.__toast) throw new Error('toast test seam missing — is this the dev build?');
      for (let i = 1; i <= 5; i++) w.__toast(`Toast ${i}`, 'error');
    });

    const container = page.getByTestId('toast-container');
    await expect(container.getByRole('alert')).toHaveCount(5);
    // One frame for the stack to lay out before measuring.
    await page.waitForTimeout(100);

    const metrics = await page.evaluate(() => {
      const container = document.querySelector('[data-testid="toast-container"]') as HTMLElement | null;
      const composer = document.querySelector('[data-testid="composer-shell"]') as HTMLElement | null;
      const send = document.querySelector('[aria-label="Send"]') as HTMLElement | null;
      if (!container || !composer || !send) {
        throw new Error('expected the toast container, the composer and the Send button');
      }
      const toastRect = container.getBoundingClientRect();
      const sendRect = send.getBoundingClientRect();
      // Where the composer would start if it fit the viewport: viewport minus
      // its own height, minus a small margin. Asserting against this — rather
      // than its live top — keeps the cap honest even while the column
      // overflows and pushes the composer below the fold (#885).
      const composerBox = (composer.parentElement ?? composer).getBoundingClientRect();
      const composerReservedTop = window.innerHeight - composerBox.height - 8;
      // Probe the part of Send that is actually on screen: the point must still
      // resolve to Send (or an icon inside it), which fails if the toast layer
      // intercepts the tap.
      const probeY = Math.min(sendRect.bottom, window.innerHeight) - 2;
      const hit = probeY > sendRect.top
        ? document.elementFromPoint(sendRect.left + sendRect.width / 2, probeY)
        : null;
      return {
        viewportH: window.innerHeight,
        containerBottom: toastRect.bottom,
        composerTop: composer.getBoundingClientRect().top,
        composerReservedTop,
        sendTop: sendRect.top,
        hitIsSend: Boolean(hit?.closest('[aria-label="Send"]')),
      };
    });

    expect(metrics.containerBottom).toBeLessThanOrEqual(metrics.composerTop + 1);
    expect(metrics.containerBottom).toBeLessThanOrEqual(metrics.composerReservedTop);
    expect(metrics.containerBottom).toBeLessThanOrEqual(metrics.sendTop + 1);
    expect(metrics.containerBottom).toBeLessThanOrEqual(metrics.viewportH);
    expect(metrics.hitIsSend).toBe(true);

    // Typing under the stack still enables Send.
    await page.getByLabel('Message').fill('toast clearance check');
    await expect(page.getByLabel('Send')).toBeEnabled();
  });
});
