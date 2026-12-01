import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { dismissWhatsNew, seedAndSignIn } from './helpers'

// Issue #853: at 360px the NPC manager packed a 40px avatar, the NPC name and
// five 44px icon controls into one row, leaving ~60px for the name, and the
// Add NPC row squeezed its text field the same way. The unit tests pin the
// class names; only a real layout engine can prove the rendered result, so
// this spec measures the boxes the issue is actually about.
test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })

const NPC_NAME = 'Zhalk the Undying Warlord'

interface ControlBox {
  label: string
  width: number
  height: number
}

interface LayoutMetrics {
  viewport: number
  dialogOverflow: number
  dialogInnerWidth: number
  nameWidth: number
  addInputWidth: number
  controls: ControlBox[]
}

function rosterControls(name: string): string[] {
  return [
    `Rename ${name}`,
    `Choose portrait for ${name}`,
    `Randomize portrait for ${name}`,
    `Upload portrait for ${name}`,
    `Delete ${name}`,
  ]
}

async function measure(page: Page, name: string): Promise<LayoutMetrics> {
  return page.evaluate((labels: string[]) => {
    const dialog = document.querySelector('[role="dialog"][aria-label="Manage NPCs"]') as HTMLElement | null
    if (!dialog) throw new Error('NPC manager dialog not found')

    // The upload control is a label wrapping a hidden input, so the measured
    // box is the label — the same element the user actually taps.
    const boxFor = (label: string) => {
      const el = dialog.querySelector(`[aria-label="${label}"]`)
      if (!el) return { label, width: 0, height: 0 }
      const target = el.tagName === 'INPUT' ? (el.closest('label') ?? el) : el
      const rect = target.getBoundingClientRect()
      return { label, width: Math.round(rect.width), height: Math.round(rect.height) }
    }

    const nameEl = dialog.querySelector('li p')
    const addInput = dialog.querySelector('input[aria-label="New NPC name"]')
    const style = window.getComputedStyle(dialog)
    const innerWidth =
      dialog.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)

    return {
      viewport: window.innerWidth,
      dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
      dialogInnerWidth: Math.round(innerWidth),
      nameWidth: nameEl ? Math.round(nameEl.getBoundingClientRect().width) : 0,
      addInputWidth: addInput ? Math.round(addInput.getBoundingClientRect().width) : 0,
      controls: labels.map(boxFor),
    }
  }, rosterControls(name))
}

test.describe('NPC manager fits a phone (#853)', () => {
  test.beforeEach(async () => {
    try {
      const res = await fetch('http://127.0.0.1:54321/auth/v1/health')
      if (!res.ok) test.skip(true, 'Local Supabase is not running')
    } catch {
      test.skip(true, 'Local Supabase is not running')
    }
  })

  test('names stay readable and every control clears 44px at 360 and 320', async ({ page }) => {
    const email = `test.e2e.npc.${Date.now()}.${test.info().workerIndex}@gmail.com`
    await seedAndSignIn(page, email)
    await page.waitForURL('/')
    await dismissWhatsNew(page)

    await page.locator('[data-testid="create-channel-fab"]').click()
    const channelName = `NPC Layout E2E ${Date.now()}`
    await page.locator('#name').fill(channelName)
    await page.locator('#characterName').fill('NPC Layout GM')
    await page.getByRole('button', { name: /^Create$/ }).click()
    await expect(page).toHaveURL(/\/channel\/.+/)

    // The NPC manager lives behind the GM's mobile sidebar.
    await page.getByRole('button', { name: /Toggle sidebar menu/ }).click()
    await page.getByText('NPCs', { exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Manage NPCs' })
    await expect(dialog).toBeVisible()

    await page.getByLabel('New NPC name').fill(NPC_NAME)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(dialog.getByText(NPC_NAME)).toBeVisible()

    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 740 })
      // Let the wrap settle after the resize.
      await expect(dialog.getByText(NPC_NAME)).toBeVisible()

      const metrics = await measure(page, NPC_NAME)
      expect(metrics.viewport).toBe(width)
      // No horizontal overflow: the dialog itself must not scroll sideways.
      expect(metrics.dialogOverflow).toBeLessThanOrEqual(1)
      // The name reads at a usable width instead of the ~60px the audit found.
      expect(metrics.nameWidth).toBeGreaterThanOrEqual(120)
      // The Add NPC field owns a full-width row of its own.
      expect(metrics.addInputWidth).toBeGreaterThanOrEqual(metrics.dialogInnerWidth - 8)
      for (const control of metrics.controls) {
        expect.soft(control.width, `${control.label} width at ${width}px`).toBeGreaterThanOrEqual(44)
        expect.soft(control.height, `${control.label} height at ${width}px`).toBeGreaterThanOrEqual(44)
      }
    }

    // Renaming keeps a usable input: the Save button no longer eats the row.
    await page.setViewportSize({ width: 360, height: 740 })
    await page.getByLabel(`Rename ${NPC_NAME}`).click()
    const renameWidth = await page
      .getByRole('textbox', { name: 'NPC name', exact: true })
      .evaluate(el => Math.round(el.getBoundingClientRect().width))
    expect(renameWidth).toBeGreaterThanOrEqual(120)
  })
})
