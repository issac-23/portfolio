import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { APPS } from './helpers/dsi'

/**
 * The 3D lab's console can be driven by the model's own buttons: the D-pad
 * moves the rail and lists, A opens (or presses the focused control), B backs
 * out. They only answer once the intro is over and the console is lit.
 * window.__dsiLab.pressButton runs the same code a tap on the model runs, so
 * most of this needs no pixel-hunting; one test taps the A button for real.
 */

type Lab = {
  pressButton?: (b: 'up' | 'down' | 'left' | 'right' | 'a' | 'b') => void
  buttonPoint?: (kind?: 'a' | 'b' | 'dpad' | 'dpad-up' | 'dpad-down' | 'dpad-left' | 'dpad-right') => { x: number; y: number } | null
  hitGaps?: () => { a: string; b: string; gap: number }[]
  hitOffsets?: () => { hit: string; off: number }[]
}
const press = (page: Page, b: 'up' | 'down' | 'left' | 'right' | 'a' | 'b') =>
  page.evaluate(name => (window as unknown as { __dsiLab: Lab }).__dsiLab.pressButton!(name), b)
const consolePhase = (page: Page) => page.evaluate(() => document.querySelector('.dsi-device')?.getAttribute('data-console') ?? null)
const selected = (page: Page) => page.locator('.dsi-slot[aria-current="true"]').getAttribute('aria-label')

// Reduced motion skips the opening spin, which these tests don't cover
// (lab-intro does): under software GL it can take minutes to draw on a cold start.
async function openLab(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/lab/dsi-3d')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expect.poll(() => page.evaluate(() => typeof (window as unknown as { __dsiLab?: Lab }).__dsiLab?.pressButton), { timeout: 30_000 }).toBe('function')
}

async function powerOn(page: Page) {
  const power = page.getByRole('button', { name: /^Power (on|off)$/ })
  await power.evaluate(el => (el as HTMLButtonElement).click())
  await expect(power).toHaveAttribute('aria-label', 'Power off', { timeout: 30_000 })
  await page.locator('.dsi-rail[data-ready]').waitFor({ state: 'attached', timeout: 30_000 })
  await expect.poll(() => consolePhase(page), { timeout: 30_000 }).toBe('menu')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe(APPS[0])
}

test('the D-pad, A and B drive a lit console: move the rail, open an app, go back', async ({ page }) => {
  await openLab(page)
  await powerOn(page)

  await press(page, 'right')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe(APPS[1])
  await press(page, 'left')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe(APPS[0])
  await press(page, 'right')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe(APPS[1])

  await press(page, 'a')
  await expect.poll(() => consolePhase(page), { timeout: 30_000 }).toBe('app')
  await page.locator('.dsi-app-lower').waitFor()

  await press(page, 'b')
  await expect.poll(() => consolePhase(page), { timeout: 30_000 }).toBe('menu')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe(APPS[1])
})

test('the model buttons do nothing while the console is off', async ({ page }) => {
  await openLab(page)
  await expect.poll(() => consolePhase(page), { timeout: 30_000 }).toBe('off')
  for (const b of ['right', 'a', 'b'] as const) await press(page, b)
  // Give a stray key time to land before looking.
  await page.waitForTimeout(500)
  expect(await consolePhase(page)).toBe('off')
  await expect(page.getByRole('button', { name: 'Power on' })).toHaveAttribute('aria-label', 'Power on')
})

test('the button hint shows only while the console is lit', async ({ page }) => {
  await openLab(page)
  const hint = page.getByTestId('button-hint')
  await expect(hint).toHaveCount(0)
  await powerOn(page)
  await expect(hint).toBeAttached()
  await expect(hint).toContainText('✚ move · A open · B back')
  await expect(hint).toContainText('Keys: arrows move · Enter open · Esc back')
  await expect(hint).toHaveCSS('pointer-events', 'none')
  await page.getByRole('button', { name: 'Power off' }).evaluate(el => (el as HTMLButtonElement).click())
  await expect(page.getByRole('button', { name: 'Power on' })).toHaveAttribute('aria-label', 'Power on', { timeout: 30_000 })
  await expect(hint).toHaveCount(0)
})

test('a real tap on the model\'s A button opens the selected app', async ({ page }) => {
  await openLab(page)
  await powerOn(page)
  const at = await page.evaluate(() => (window as unknown as { __dsiLab: Lab }).__dsiLab.buttonPoint!('a'))
  expect(at).not.toBeNull()
  await page.mouse.click(at!.x, at!.y)
  await expect.poll(() => consolePhase(page), { timeout: 30_000 }).toBe('app')
})

const tap = async (page: Page, kind: 'a' | 'dpad-left' | 'dpad-right') => {
  const at = await page.evaluate(k => (window as unknown as { __dsiLab: Lab }).__dsiLab.buttonPoint!(k), kind)
  expect(at).not.toBeNull()
  await page.mouse.click(at!.x, at!.y)
}

test('real taps on the D-pad right and left arms move the rail right and left', async ({ page }) => {
  await openLab(page)
  await powerOn(page)
  await tap(page, 'dpad-right')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe(APPS[1])
  await tap(page, 'dpad-right')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe(APPS[2])
  await tap(page, 'dpad-left')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe(APPS[1])
})

test('a real tap on A inside an app presses what is selected, though the tap took focus off the screen', async ({ page }) => {
  await openLab(page)
  await powerOn(page)
  // Projects: a list of cards, the second app on the rail.
  await press(page, 'right')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe(APPS[1])
  await press(page, 'a')
  await expect.poll(() => consolePhase(page), { timeout: 30_000 }).toBe('app')
  const item = page.locator('.dsi-screen [data-idx="2"]')
  await item.waitFor({ timeout: 30_000 })
  await press(page, 'down')
  await press(page, 'down')
  await expect(item).toHaveAttribute('aria-current', 'true', { timeout: 15_000 })
  // Nothing on a screen has focus, as after any tap on the canvas.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await tap(page, 'a')
  // A found the current card and pressed it: it holds focus, and the app is still open.
  await expect(item).toBeFocused({ timeout: 15_000 })
  expect(await consolePhase(page)).toBe('app')
})

test('no two button targets overlap, and none swallows the X or Y button', async ({ page }) => {
  await openLab(page)
  await expect.poll(() => page.evaluate(() => typeof (window as unknown as { __dsiLab?: Lab }).__dsiLab?.hitGaps), { timeout: 30_000 }).toBe('function')
  const gaps = await page.evaluate(() => (window as unknown as { __dsiLab: Lab }).__dsiLab.hitGaps!())
  expect(gaps.length).toBeGreaterThan(0)
  for (const g of gaps) expect(g.gap, g.a + ' / ' + g.b).toBeGreaterThan(0)

  // The day/night and Music buttons share the top-right corner: they must not overlap each other, or any model button.
  const theme = await page.getByTestId('theme-toggle').boundingBox()
  const music = await page.getByRole('button', { name: /^(Mute|Unmute) music$/ }).boundingBox()
  expect(theme).not.toBeNull()
  expect(music).not.toBeNull()
  expect(theme!.x + theme!.width, 'day/night button ends before the music button').toBeLessThanOrEqual(music!.x)
  expect(Math.abs(theme!.height - music!.height), 'same height').toBeLessThan(1)
  for (const kind of ['a', 'b', 'dpad'] as const) {
    const at = await page.evaluate(k => (window as unknown as { __dsiLab: Lab }).__dsiLab.buttonPoint!(k), kind)
    expect(at).not.toBeNull()
    for (const box of [theme!, music!]) {
      const inside = at!.x >= box.x && at!.x <= box.x + box.width && at!.y >= box.y && at!.y <= box.y + box.height
      expect(inside, `${kind} button sits under a top-right button`).toBe(false)
    }
  }
})

test('the day/night button flips the site theme, its own label, and works from the keyboard', async ({ page }) => {
  await openLab(page)
  const html = page.locator('html')
  const toggle = page.getByTestId('theme-toggle')
  const dark0 = await html.evaluate(el => el.classList.contains('dark'))
  // The label names what a press switches to.
  await expect(toggle).toHaveText(dark0 ? 'Day' : 'Night')
  await expect(toggle).toHaveAttribute('aria-label', dark0 ? 'Switch to day' : 'Switch to night')
  await toggle.click()
  await expect.poll(() => html.evaluate(el => el.classList.contains('dark'))).toBe(!dark0)
  await expect(toggle).toHaveText(dark0 ? 'Night' : 'Day')
  // And back, by keyboard.
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => html.evaluate(el => el.classList.contains('dark'))).toBe(dark0)
  await expect(toggle).toHaveText(dark0 ? 'Day' : 'Night')
})

test('after the lab remounts (client navigation away and back), every target still sits on its button', async ({ page }) => {
  await openLab(page)
  const offsets = () => page.evaluate(() => (window as unknown as { __dsiLab: Lab }).__dsiLab.hitOffsets!())
  for (const o of await offsets()) expect(o.off, o.hit).toBeLessThan(0.001)

  // A client-side round trip keeps the loaded model in memory, so the scene is reused.
  await page.evaluate(() => (window as unknown as { next: { router: { push: (u: string) => void } } }).next.router.push('/'))
  await page.waitForURL(u => !u.pathname.startsWith('/lab'), { timeout: 30_000 })
  await page.evaluate(() => (window as unknown as { next: { router: { push: (u: string) => void } } }).next.router.push('/lab/dsi-3d'))
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expect.poll(() => page.evaluate(() => typeof (window as unknown as { __dsiLab?: Lab }).__dsiLab?.hitOffsets), { timeout: 30_000 }).toBe('function')
  for (const o of await offsets()) expect(o.off, o.hit).toBeLessThan(0.001)
})
