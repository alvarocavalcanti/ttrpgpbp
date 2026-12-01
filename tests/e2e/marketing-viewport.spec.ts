import { test, expect } from '@playwright/test'

// Issue #854: the comparison pages render 3-column GFM tables inside a 328px
// content box (360px viewport minus px-4 padding). A bare <table> pushed the
// document past the viewport; the fix scrolls the table inside its own
// wrapper. Only a real layout engine proves that, so this spec measures the
// rendered document.
//
// Two reading sizes are checked: the default (the acceptance case) and the
// 150% text-size preference, where the table's min-content width is certain to
// beat the viewport instead of depending on the machine's font metrics.
test.use({ viewport: { width: 360, height: 740 } })

const ROUTES = ['/vs/discord', '/alternatives/rpol', '/alternatives/myth-weavers']
const TEXT_SIZES = [100, 150]

test.describe('comparison tables fit a phone (#854)', () => {
  for (const path of ROUTES) {
    for (const textSize of TEXT_SIZES) {
      test(`${path} does not widen the document at ${textSize}% text`, async ({ page }) => {
        // The preference is read from localStorage at module load, before the
        // first React commit.
        await page.addInitScript((size) => {
          localStorage.setItem('rolebypost-text-size', String(size))
        }, textSize)

        await page.goto(path)
        // Wait for the mounted page: querying before the h1 renders measures
        // an empty body and would pass vacuously.
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        // Table width is font-metric driven, so measure only after the webfont
        // has swapped in.
        await page.evaluate(() => document.fonts.ready)

        const layout = await page.evaluate(() => {
          const tables = Array.from(document.querySelectorAll('article table'))
          return {
            tableCount: tables.length,
            scrollable: tables.every(
              (table) => table.parentElement && getComputedStyle(table.parentElement).overflowX === 'auto',
            ),
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
          }
        })

        expect(layout.tableCount).toBeGreaterThan(0)
        // 1px of sub-pixel rounding is not a layout overflow; the real one is
        // tens of pixels wide.
        expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1)
        expect(layout.scrollable).toBe(true)
      })
    }
  }
})
