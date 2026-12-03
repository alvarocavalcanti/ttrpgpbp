// Help-screenshot capture (committed tooling, #465/#497).
//
// Captures the help images in public/help-images/ at the size/format the existing
// files use: 360×780 CSS viewport at deviceScaleFactor 3 (→ 1080×2340), light
// mode, mobile touch profile.
//
// Prereqs:
//   1. Local Supabase running + migrations applied.
//   2. Seed the screenshot fixtures:
//        PGPASSWORD=postgres psql -h 127.0.0.1 -p 54322 -U postgres -d postgres \
//          -f scripts/help-screenshots/seed.sql
//   3. Dev server running (`npm run dev`) with a local `.env.local`.
//
// Run:  node scripts/help-screenshots/capture.mjs
// Output: public/help-images/*.png + public/help-images/thumbs/*.webp (overwritten).
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { writeThumbs } from './thumbs.mjs'

const BASE = process.env.SHOT_BASE_URL || 'http://localhost:5173'
const OUT = process.env.SHOT_OUT || 'public/help-images'
const PROFILE_DIR = process.env.SHOT_PROFILE_DIR || '/tmp/ttrpg-pw-profile'
// Failure artifacts live outside OUT: writeThumbs() thumbnails every *.png in
// OUT, so a diagnostic screenshot there would ship as a help image.
const FAIL_DIR = process.env.SHOT_FAIL_DIR || '/tmp/ttrpg-shot-failures'
if (resolve(FAIL_DIR) === resolve(OUT) || resolve(FAIL_DIR).startsWith(resolve(OUT) + sep)) {
  throw new Error('SHOT_FAIL_DIR must be outside SHOT_OUT: its screenshots would become help images.')
}
const PASS = 'shots-pass-1'

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8').trim().split('\n')
    .filter(l => l.includes('='))
    .map(l => {
      const i = l.indexOf('=')
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]
    })
)

async function getSession(email) {
  const res = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: env.VITE_SUPABASE_ANON_KEY },
    body: JSON.stringify({ email, password: PASS }),
  })
  const body = await res.json()
  if (!res.ok || !body.access_token) throw new Error(`login failed for ${email}: ${JSON.stringify(body).slice(0, 200)}`)
  return body
}

const ref = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]
const KEY = `sb-${ref}-auth-token`

// Fresh profile every run: a persisted userDataDir would leak theme, text
// size, "what's new seen" and session state from a previous run, which would
// silently change the captured images. colorScheme pins prefers-color-scheme
// to light so the app can't fall back to dark.
rmSync(PROFILE_DIR, { recursive: true, force: true })
const ctx = await chromium.launchPersistentContext(PROFILE_DIR, {
  viewport: { width: 360, height: 780 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  colorScheme: 'light',
})

const page = await ctx.newPage()
page.setDefaultTimeout(15000)

async function loginAs(email) {
  const session = await getSession(email)
  await ctx.clearCookies()
  await page.addInitScript(([key, value]) => {
    localStorage.setItem(key, value)
  }, [KEY, JSON.stringify(session)])
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  await dismissOverlays()
}

// The What's New modal (and any other one-shot overlay) can intercept clicks.
async function dismissOverlays() {
  const close = page.getByRole('button', { name: 'Close' })
  if (await close.count()) {
    await close.first().click().catch(() => {})
    await page.waitForTimeout(400)
  }
}

// Close every open sheet. Some flows stack two (composer options opened, then
// a dice roller / check sheet nested on top), and one Escape only pops the
// topmost — the leftover backdrop would then swallow later clicks.
async function closeSheets() {
  for (let i = 0; i < 4; i++) {
    if ((await page.locator('[role="dialog"]').count()) === 0) return
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
  }
}

// A step that silently times out says nothing about WHICH assumption broke.
// Keep the screen and the DOM, and name the step in the error.
async function step(label, body) {
  try {
    return await body()
  } catch (err) {
    // Collecting the artifacts is best effort: a write that fails must not
    // replace the failure that brought us here.
    let artifacts = `screen + DOM in ${FAIL_DIR}`
    try {
      mkdirSync(FAIL_DIR, { recursive: true })
      await page.screenshot({ path: `${FAIL_DIR}/${label}.png` })
      writeFileSync(`${FAIL_DIR}/${label}.html`, await page.content())
    } catch (artifactErr) {
      artifacts = `no artifacts (${artifactErr.message.split('\n')[0]})`
    }
    // The lobby never rendering is the one failure with a cause worth guessing.
    const hint = label === 'lobby-loaded'
      ? ' The lobby never loaded: .env.local and the running dev server must point at the same Supabase project.'
      : ''
    throw new Error(`step "${label}": ${err.message.split('\n')[0]} — ${artifacts}.${hint}`)
  }
}

async function expectVisible(locator, label) {
  await step(label, () => locator.first().waitFor())
}

// The click that opens the target belongs inside the same step as the wait, so
// a trigger that never fires also names the step and keeps the artifacts.
async function clickAndExpectVisible(trigger, target, label, clickOptions) {
  await step(label, async () => {
    await trigger.first().click(clickOptions)
    await target.first().waitFor()
  })
}

// Which tab the lobby lands on is a UI decision that keeps changing, so every
// capture selects its tab instead of inheriting whatever the landing state is.
async function openLobbyTab(name) {
  const label = `lobby-tab-${name.replace(/\s+/g, '-').toLowerCase()}`
  await step(label, async () => {
    await page.getByRole('tab', { name }).click()
    await page.getByRole('tabpanel', { name }).waitFor()
  })
}

async function openChannel() {
  await page.getByText('The Sunless Citadel').first().click()
  await page.waitForURL('**/channel/**')
  await page.getByText('The ancient grove opens').first().waitFor()
  await page.waitForTimeout(1500)
  await dismissOverlays()
}

let captureFailed = false
let thumbsError = null
try {
  // ── 1. Discover tab (fresh user, no channels) ────────────────────────────
  await loginAs('shot.new@local.test')
  await expectVisible(page.getByRole('tablist'), 'lobby-loaded')
  await openLobbyTab('Discover')
  await expectVisible(page.getByRole('button', { name: 'Open The Ashen Vault' }), 'lobby-discover')
  // The frame also holds the platform band (#808), a second RPC that would
  // otherwise be photographed as em-dashes — or silently as no band at all if
  // it fails. seed.sql refreshes the cache, so a non-busy band means real numbers.
  await expectVisible(page.locator('dl[aria-label="Platform activity"][aria-busy="false"]'), 'lobby-discover-stats')
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/lobby-discover.png` })
  console.log('lobby-discover done')

  // ── 1b. Empty lobby (fresh user, My Games tab) ───────────────────────────
  await openLobbyTab('My Games')
  await expectVisible(page.getByTestId('empty-lobby'), 'lobby-empty')
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/lobby-empty.png` })
  console.log('lobby-empty done')

  // ── 2. GM lobby with channels (GM chip, sender preview, unread pill) ─────
  await loginAs('shot.gm@local.test')
  await expectVisible(page.getByText('The Sunless Citadel'), 'lobby-with-channels')
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${OUT}/lobby-with-channels.png` })
  console.log('lobby-with-channels done')

  // ── 3. Channel view ──────────────────────────────────────────────────────
  await openChannel()
  await page.screenshot({ path: `${OUT}/status-bar.png` })
  console.log('status-bar done')

  // ── 4. Sidebar ───────────────────────────────────────────────────────────
  await clickAndExpectVisible(
    page.locator('[aria-label^="Toggle sidebar menu"]'),
    page.getByTestId('sidebar-menu'),
    'sidebar',
  )
  await page.waitForTimeout(600)
  // Scroll the drawer to the Notes section (#762) so the new menu group is in
  // the captured viewport.
  await page.getByRole('button', { name: 'Party Notes' }).scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${OUT}/sidebar.png` })
  console.log('sidebar done')

  // ── 4b. Campaign notes (from sidebar) ────────────────────────────────────
  await clickAndExpectVisible(
    page.getByRole('button', { name: 'Party Notes' }),
    page.getByRole('dialog', { name: 'Campaign Notes' }),
    'notes',
  )
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${OUT}/notes.png` })
  console.log('notes done')
  await closeSheets()
  // Opening notes closes the mobile drawer; reopen it for the GM settings step.
  await page.click('[aria-label^="Toggle sidebar menu"]')
  await page.waitForTimeout(400)

  // ── 5. GM settings (from sidebar) ────────────────────────────────────────
  await clickAndExpectVisible(
    page.getByRole('button', { name: 'Settings' }).last(),
    page.getByRole('dialog', { name: 'Channel Settings' }),
    'gm-settings',
  )
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${OUT}/gm-settings.png` })
  console.log('gm-settings done')
  await closeSheets()

  // ── 6. Safety tools ──────────────────────────────────────────────────────
  await page.click('[aria-label^="Toggle sidebar menu"]')
  await page.waitForTimeout(400)
  await clickAndExpectVisible(
    page.getByText('Safety Tools').last(),
    page.getByRole('dialog', { name: 'Safety tools' }),
    'safety-tools',
  )
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${OUT}/safety-tools.png` })
  console.log('safety-tools done')
  await closeSheets()

  // ── 7. Composer options + NPC mode ───────────────────────────────────────
  // At 360px the expanded options render as a bottom sheet, not an inline row.
  await clickAndExpectVisible(
    page.locator('[aria-label="Toggle options"]'),
    page.getByRole('dialog', { name: 'Options' }),
    'npc-composer',
  )
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/npc-composer.png` })
  console.log('npc-composer done')
  await closeSheets()

  // ── 8. Dice roller bottom sheet ──────────────────────────────────────────
  // The marketing card sells dice pools, so capture the Successes pool mode
  // (target-number field) rather than the default Sum mode. The roller now
  // floats in the channel (no composer options step).
  await clickAndExpectVisible(
    page.getByRole('button', { name: 'Open dice roller' }),
    page.getByRole('dialog', { name: 'Dice Roller' }),
    'dice-panel',
  )
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Add d6' }).click()
  await page.getByRole('button', { name: 'Add d6' }).click()
  await page.getByRole('button', { name: 'Add d6' }).click()
  await page.getByRole('button', { name: 'Successes' }).click()
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/dice-panel.png` })
  console.log('dice-panel done')
  await closeSheets()

  // ── 9. Ability check sheet ───────────────────────────────────────────────
  await clickAndExpectVisible(
    page.locator('[title="Roll DEX Check (DC 12)"]'),
    page.getByRole('dialog', { name: 'Roll DEX Check (DC 12)' }),
    'ability-check',
  )
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${OUT}/ability-check.png` })
  console.log('ability-check done')
  await closeSheets()

  // ── 10. Message action sheet ─────────────────────────────────────────────
  const actions = page.locator('[aria-label="Message actions"]').first()
  await actions.scrollIntoViewIfNeeded()
  await clickAndExpectVisible(
    actions,
    page.getByRole('dialog', { name: 'Message actions' }),
    'message-actions',
    { timeout: 20000 },
  )
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${OUT}/message-actions.png` })
  console.log('message-actions done')

  // ── 11. Rooms manager (#621) ─────────────────────────────────────────────
  await closeSheets()
  await page.click('[aria-label^="Toggle sidebar menu"]')
  await page.waitForTimeout(400)
  await clickAndExpectVisible(
    page.getByText('Rooms').last(),
    page.getByRole('dialog', { name: 'Manage rooms' }),
    'rooms',
  )
  // Expand the first room (#775) so the shot shows both an open row with its
  // controls and the collapsed summary rows below it.
  await page.getByRole('button', { name: /^OOC/ }).click()
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}/rooms.png` })
  console.log('rooms done')
  await closeSheets()

} catch (err) {
  captureFailed = true
  throw err
} finally {
  // A run that dies mid-way has already overwritten some PNGs. Rebuild the
  // thumbs from what is on disk so a committed PNG never pairs with an older
  // thumb; a failed run keeps its own error, so this one is only logged there.
  try {
    await writeThumbs({ out: OUT, context: ctx })
  } catch (err) {
    thumbsError = err
    if (captureFailed) console.error('thumbs failed:', err.message)
  }
  // A failed run keeps its own error: a close rejection must not replace the
  // labeled capture failure it happened after.
  try {
    await ctx.close()
  } catch (err) {
    if (captureFailed) console.error('context close failed:', err.message)
    else throw err
  }
}
if (thumbsError) throw thumbsError
console.log('ALL DONE')
