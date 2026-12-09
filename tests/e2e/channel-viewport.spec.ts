import { test, expect, Page } from '@playwright/test';
import { dismissWhatsNew, seedAndSignIn } from './helpers';

// Browser-level regression coverage for #620: unit tests assert the shell
// classes, but only a real engine proves the window cannot be dragged. Runs
// in a mobile viewport with touch so the header drag matches the report.
test.use({ viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true });

test.describe('Channel viewport scroll lock (#620)', () => {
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

  async function openChannel(page: Page): Promise<{ url: string; name: string }> {
    // Unique per worker: the suite runs fully parallel against one database.
    const email = `test.e2e.viewport.${Date.now()}.${test.info().workerIndex}.${Math.floor(Math.random() * 1e6)}@gmail.com`;
    await page.goto('/login');
    await seedAndSignIn(page, email);
    await page.waitForURL('/');
    await dismissWhatsNew(page);

    await page.locator('[data-testid="create-channel-fab"]').click();
    const name = `Viewport Campaign ${Date.now()}`;
    await page.locator('#name').fill(name);
    await page.locator('#characterName').fill('E2E GM');
    await page.getByRole('button', { name: /^Create$/ }).click();
    await expect(page).toHaveURL(/\/channel\/.+/);
    await expect(page.getByRole('heading', { name })).toBeVisible();
    return { url: page.url(), name };
  }

  async function snapshot(page: Page) {
    return page.evaluate(() => {
      const shell = document.querySelector('main > div');
      const header = document.querySelector('main h2');
      const shellRect = shell?.getBoundingClientRect();
      return {
        shellCount: document.querySelectorAll('main > div').length,
        shellPosition: shell ? getComputedStyle(shell).position : null,
        shellTop: shellRect?.top,
        shellHeight: shellRect?.height,
        viewportH: window.innerHeight,
        docScrollH: document.scrollingElement!.scrollHeight,
        docClientH: document.scrollingElement!.clientHeight,
        docScrollTop: document.scrollingElement!.scrollTop,
        headerTop: header?.getBoundingClientRect().top,
      };
    });
  }

  // Touch drag starting on the header name: the gesture must not move the
  // window. Playwright's touchscreen only taps, so drive it via CDP.
  async function touchDragUpOnHeader(page: Page) {
    const box = await page.getByRole('heading').first().boundingBox();
    if (!box) throw new Error('Channel header heading has no bounding box');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 10; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - (i * 20) }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await cdp.detach();
    }
  }

  test('loaded channel shell is viewport-anchored and ignores header drags, online and offline', async ({ page, context }) => {
    await openChannel(page);
    // Let history/realtime settle so the layout is at rest.
    await page.waitForTimeout(1500);

    const before = await snapshot(page);
    expect(before.shellCount).toBe(1);
    expect(before.shellPosition).toBe('fixed');
    expect(Math.abs(before.shellTop!)).toBeLessThan(1);
    expect(Math.abs(before.shellHeight! - before.viewportH)).toBeLessThan(2);
    // The document itself must have no scroll room.
    expect(before.docScrollH).toBeLessThanOrEqual(before.docClientH + 1);

    await touchDragUpOnHeader(page);
    await page.waitForTimeout(600);
    const afterDrag = await snapshot(page);
    expect(afterDrag.docScrollTop).toBe(0);
    expect(Math.abs(afterDrag.headerTop! - before.headerTop!)).toBeLessThan(2);

    // Offline: the header chip is the persistent signal (issue #882), and it
    // must not push the channel or open document scroll room; drags still do
    // nothing.
    await context.setOffline(true);
    const chip = page.getByTestId('connection-chip');
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute('data-state', 'offline');
    await expect(chip.evaluate((el) => !!el.closest('[data-testid="app-banner-host"]'))).resolves.toBe(false);

    const offline = await snapshot(page);
    expect(offline.docScrollH).toBeLessThanOrEqual(offline.docClientH + 1);
    await touchDragUpOnHeader(page);
    await page.waitForTimeout(600);
    const offlineAfterDrag = await snapshot(page);
    expect(offlineAfterDrag.docScrollTop).toBe(0);
    expect(Math.abs(offlineAfterDrag.headerTop! - offline.headerTop!)).toBeLessThan(2);
  });

  test('loading skeleton shell is viewport-anchored', async ({ page }) => {
    const { url, name } = await openChannel(page);

    // Hold the skeleton deterministically: gate the channel-row request on a
    // promise the test resolves only after the shell has been asserted. A
    // fixed delay raced page.goto — on slow CI the data could land before the
    // assertion began, so the skeleton was never observed and the test timed
    // out. Only the channel row is held; auth/profile and messages must still
    // flow or the route never mounts its loading shell at all.
    // A request cancelled by the navigation itself mid-gate has nothing to
    // continue — swallow only that race, nothing else.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve });
    await page.route('**/rest/v1/channels**', async (route) => {
      await gate;
      try {
        await route.continue();
      } catch (err) {
        if (!String((err as Error)?.message ?? err).includes('already handled')) throw err;
      }
    });
    try {
      await page.goto(url);
      await expect(page.getByTestId('channel-name-skeleton')).toBeVisible();

      const snap = await snapshot(page);
      expect(snap.shellCount).toBe(1);
      expect(snap.shellPosition).toBe('fixed');
      expect(Math.abs(snap.shellTop!)).toBeLessThan(1);
      expect(Math.abs(snap.shellHeight! - snap.viewportH)).toBeLessThan(2);
      expect(snap.docScrollH).toBeLessThanOrEqual(snap.docClientH + 1);
    } finally {
      // Always release, or a failed assertion would leave the held requests
      // pending and unrouteAll would wait on them forever.
      release();
      await page.unrouteAll({ behavior: 'wait' });
    }

    // The released responses then land and the channel loads normally.
    await expect(page.getByRole('heading', { name })).toBeVisible();
  });

  test('composer and Send stay on screen at 393x320 (#885)', async ({ page }) => {
    await openChannel(page);
    await page.waitForTimeout(1500);

    await page.setViewportSize({ width: 393, height: 320 });
    await expect(page.getByLabel('Message')).toBeVisible();
    // Wait for the dice FAB's resize re-anchor: until it lands, its old box
    // still inflates the column's scrollHeight. Polled rather than a fixed
    // wait, and still fails if the compact stack genuinely does not fit.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const shell = document.querySelector('main > div') as HTMLElement;
          const column = shell.firstElementChild as HTMLElement;
          return column.scrollHeight - column.clientHeight;
        }),
      )
      .toBeLessThanOrEqual(1);

    const metrics = await page.evaluate(() => {
      const send = document.querySelector('[aria-label="Send"]') as HTMLElement;
      const region = document.querySelector('[data-testid="messages-region"]') as HTMLElement;
      const rect = send.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = Math.min(rect.bottom, window.innerHeight) - 2;
      const hit = document.elementFromPoint(cx, cy)?.closest('[aria-label="Send"]');
      return {
        top: rect.top,
        bottom: rect.bottom,
        height: rect.height,
        innerHeight: window.innerHeight,
        hit: !!hit,
        regionHeight: region.getBoundingClientRect().height,
      };
    });

    // Compact mode engaged: the toolbar is rendered but display:none proves
    // the `short:` screen actually fired in the browser.
    await expect(page.getByRole('toolbar', { name: 'Text formatting' })).toBeHidden();

    // Fully inside the viewport and tappable where it is rendered.
    expect(metrics.top).toBeGreaterThanOrEqual(0);
    expect(metrics.bottom).toBeLessThanOrEqual(metrics.innerHeight + 0.5);
    expect(metrics.height).toBeGreaterThanOrEqual(40);
    expect(metrics.hit).toBe(true);
    // The list keeps real height instead of collapsing to zero.
    expect(metrics.regionHeight).toBeGreaterThan(0);

    // Compact mode must not leak into a normal-height viewport.
    await page.setViewportSize({ width: 393, height: 851 });
    await expect(page.getByRole('toolbar', { name: 'Text formatting' })).toBeVisible();

    // Wide but short (desktop window): `short:` must beat `sm:p-4`, or the
    // compact layout silently does nothing at width >= 640.
    await page.setViewportSize({ width: 1024, height: 400 });
    await expect(page.getByRole('toolbar', { name: 'Text formatting' })).toBeHidden();
    const padding = await page.getByTestId('composer-dropzone').evaluate((el) =>
      getComputedStyle(el.parentElement!).paddingTop,
    );
    expect(parseFloat(padding)).toBeLessThan(8);
  });

  test('a long draft at a short viewport is still sendable (#885)', async ({ page }) => {
    await openChannel(page);
    await page.waitForTimeout(1500);

    await page.setViewportSize({ width: 393, height: 320 });
    const message = page.getByLabel('Message');
    await message.fill('line\n'.repeat(8));

    // A tall draft may make the column scrollable. The composer is pinned
    // (sticky bottom-0), so even when an ancestor scroll moves the column —
    // as scrollIntoView on the unread divider or a jump does — Send stays
    // reachable. Either the stack still fits or the pinned composer covers it.
    const reachable = await page.evaluate(() => {
      const shell = document.querySelector('main > div') as HTMLElement;
      const column = shell.firstElementChild as HTMLElement;
      column.scrollTop = 0;

      const send = document.querySelector('[aria-label="Send"]') as HTMLElement;
      const rect = send.getBoundingClientRect();
      const hit = document.elementFromPoint(
        rect.left + rect.width / 2,
        Math.min(rect.bottom, window.innerHeight) - 2,
      )?.closest('[aria-label="Send"]');
      return {
        top: rect.top,
        bottom: rect.bottom,
        height: rect.height,
        innerHeight: window.innerHeight,
        hit: !!hit,
      };
    });

    expect(reachable.top).toBeGreaterThanOrEqual(0);
    expect(reachable.bottom).toBeLessThanOrEqual(reachable.innerHeight + 0.5);
    expect(reachable.height).toBeGreaterThanOrEqual(40);
    expect(reachable.hit).toBe(true);
  });
});
