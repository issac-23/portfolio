import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { APPS, keepMotion } from './helpers/dsi'
import type { ButtonSpot } from '../components/dsi/lab/labHooks'
import type { Button } from '../components/dsi/input'

/**
 * The 3D lab's console can be driven by the model's own buttons: the D-pad
 * moves the rail and lists, A opens (or presses the focused control), B backs
 * out. They only answer once the intro is over and the console is lit.
 * window.__dsiLab.pressButton runs the same code a tap on the model runs, so
 * most of this needs no pixel-hunting; one test taps the A button for real.
 */

const press = (page: Page, b: Button) =>
  page.evaluate(name => window.__dsiLab!.pressButton!(name), b)
const consolePhase = (page: Page) => page.evaluate(() => document.querySelector('.dsi-device')?.getAttribute('data-console') ?? null)
const selected = (page: Page) => page.locator('.dsi-slot[aria-current="true"]').getAttribute('aria-label')

// Reduced motion skips the opening spin, which these tests don't cover
// (lab-intro does): under software GL it can take minutes to draw on a cold start.
async function openLab(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expect.poll(() => page.evaluate(() => typeof window.__dsiLab?.pressButton), { timeout: 30_000 }).toBe('function')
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

test('a link to an app opens the console on that app, and the address keeps it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#projects')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expect.poll(() => consolePhase(page), { timeout: 30_000 }).toBe('app')
  await expect(page.getByRole('list', { name: 'Game cards' })).toBeAttached({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Power off' })).toBeAttached()
  expect(new URL(page.url()).hash).toBe('#projects')

  // B goes back to the menu, on the linked app's slot.
  await expect.poll(() => page.evaluate(() => typeof window.__dsiLab?.pressButton), { timeout: 30_000 }).toBe('function')
  await press(page, 'b')
  await expect.poll(() => consolePhase(page), { timeout: 30_000 }).toBe('menu')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe('Projects')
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
  const at = await page.evaluate(() => window.__dsiLab!.buttonPoint!('a'))
  expect(at).not.toBeNull()
  await page.mouse.click(at!.x, at!.y)
  await expect.poll(() => consolePhase(page), { timeout: 30_000 }).toBe('app')
})

const tap = async (page: Page, kind: ButtonSpot) => {
  const at = await page.evaluate(k => window.__dsiLab!.buttonPoint!(k), kind)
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
  await expect.poll(() => page.evaluate(() => typeof window.__dsiLab?.hitGaps), { timeout: 30_000 }).toBe('function')
  const gaps = await page.evaluate(() => window.__dsiLab!.hitGaps!())
  expect(gaps.length).toBeGreaterThan(0)
  for (const g of gaps) expect(g.gap, g.a + ' / ' + g.b).toBeGreaterThan(0)

  // The case-colour swatches and the Music button share the top-right corner: they must not overlap each other, or any model button.
  const swatches = await page.getByRole('group', { name: 'Case colour' }).boundingBox()
  const music = await page.getByRole('button', { name: /^(Mute|Unmute) music$/ }).boundingBox()
  expect(swatches).not.toBeNull()
  expect(music).not.toBeNull()
  expect(swatches!.x + swatches!.width, 'swatches end before the music button').toBeLessThanOrEqual(music!.x)
  for (const kind of ['a', 'b', 'dpad'] as const) {
    const at = await page.evaluate(k => window.__dsiLab!.buttonPoint!(k), kind)
    expect(at).not.toBeNull()
    for (const box of [swatches!, music!]) {
      const inside = at!.x >= box.x && at!.x <= box.x + box.width && at!.y >= box.y && at!.y <= box.y + box.height
      expect(inside, `${kind} button sits under a top-right control`).toBe(false)
    }
  }
})

// The day look and its button are kept but hidden (SHOW_THEME_BUTTON in DsiLab.tsx); this runs only when the button is shown.
test('the day/night button flips the lab look, its own label, and works from the keyboard', async ({ page }) => {
  await openLab(page)
  const toggle = page.getByTestId('theme-toggle')
  test.skip((await toggle.count()) === 0, 'the day/night button is hidden (SHOW_THEME_BUTTON is false)')
  const look = () => page.locator('main.dsi-lab').getAttribute('data-look')
  expect(await look()).toBe('night')
  await expect(toggle).toHaveText('Day')
  await toggle.click()
  await expect.poll(look).toBe('day')
  await expect(toggle).toHaveText('Night')
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect.poll(look).toBe('night')
})

test('the lab renders night even while the site is in light mode, and leaves the site theme alone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'light'))
  await page.emulateMedia({ colorScheme: 'light' })
  await openLab(page)
  await expect(page.locator('html')).not.toHaveClass(/dark/)
  await expect(page.locator('main.dsi-lab')).toHaveAttribute('data-look', 'night')
  await expect(page.locator('main.dsi-lab')).toHaveCSS('background-color', 'rgb(13, 24, 48)')
  await expect.poll(() => page.evaluate(() => window.__dsiLab!.levelStats?.().look), { timeout: 60_000 }).toBe('night')
  expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('light')
})

test('the case colour swatches: pick one, it is pressed, the shell changes, and it is remembered across a reload', async ({ page }) => {
  await openLab(page)
  const blue = page.getByRole('button', { name: 'Case colour: blue' })
  const black = page.getByRole('button', { name: 'Case colour: black' })
  await expect(black).toHaveAttribute('aria-pressed', 'true')
  await expect(blue).toHaveAttribute('aria-pressed', 'false')
  await blue.focus()
  await page.keyboard.press('Enter')
  await expect(blue).toHaveAttribute('aria-pressed', 'true')
  await expect(black).toHaveAttribute('aria-pressed', 'false')
  const shell = () => page.evaluate(() => window.__dsiLab!.caseColor?.())
  await expect.poll(shell, { timeout: 30_000 }).toBe('1f55c4')
  await page.reload()
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expect(page.getByRole('button', { name: 'Case colour: blue' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(shell, { timeout: 30_000 }).toBe('1f55c4')
})

test('after the lab remounts (client navigation away and back), every target still sits on its button', async ({ page }) => {
  await openLab(page)
  const offsets = () => page.evaluate(() => window.__dsiLab!.hitOffsets!())
  for (const o of await offsets()) expect(o.off, o.hit).toBeLessThan(0.001)

  // A client-side round trip keeps the loaded model in memory, so the scene is reused. Plain view is the way away.
  await page.evaluate(() => (window as unknown as { next: { router: { push: (u: string) => void } } }).next.router.push('/?view=plain'))
  await page.waitForURL(u => u.search === '?view=plain', { timeout: 30_000 })
  await expect(page.locator('canvas')).toHaveCount(0, { timeout: 30_000 })
  await page.evaluate(() => (window as unknown as { next: { router: { push: (u: string) => void } } }).next.router.push('/'))
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expect.poll(() => page.evaluate(() => typeof window.__dsiLab?.hitOffsets), { timeout: 30_000 }).toBe('function')
  for (const o of await offsets()) expect(o.off, o.hit).toBeLessThan(0.001)
})

test('System Settings ends in a Credits row with the model attribution on the upper screen, and the page has no bottom credit or fan-made line', async ({ page }) => {
  await openLab(page)
  await powerOn(page)
  const target = APPS.indexOf('System Settings')
  for (let i = 0; i < target; i++) await press(page, 'right')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe('System Settings')
  await press(page, 'a')
  await expect.poll(() => consolePhase(page), { timeout: 30_000 }).toBe('app')

  const list = page.getByRole('list', { name: 'Settings' })
  await expect(list.locator('[data-idx]')).toHaveCount(5, { timeout: 30_000 })
  await press(page, 'down')
  await press(page, 'down')
  await press(page, 'down')
  await press(page, 'down')
  const credits = list.getByRole('link', { name: /Credits/ })
  await expect(credits).toHaveAttribute('aria-current', 'true', { timeout: 15_000 })

  const info = page.locator('.dsi-detail')
  await expect(info).toContainText('Fan-made tribute. Not affiliated with or endorsed by Nintendo.')
  await expect(info).toContainText('This work is based on "DSi"')
  await expect(info).toContainText('by Cleanman00')
  await expect(info.getByRole('link', { name: /sketchfab\.com\/3d-models\/dsi-/ })).toHaveAttribute('href', /dsi-2d03bc1178a54658872030e22ac77c35$/)
  await expect(info.getByRole('link')).toHaveCount(3)

  // The credit now lives only in the console: nothing else on the page carries it.
  await expect(page.locator('main > p', { hasText: 'This work is based on' })).toHaveCount(0)
  await expect(page.locator('.dsi-disclaimer')).toHaveCount(0)
})

test('Reduce motion switched on in the lab System Settings stops the clouds drifting at once, and off lets them go again', async ({ page }) => {
  // Not openLab: with the device asking for reduced motion the level is still from the start, and nothing would drift to stop.
  await keepMotion(page)
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expect.poll(() => page.evaluate(() => typeof window.__dsiLab?.pressButton), { timeout: 30_000 }).toBe('function')
  const clouds = () => page.evaluate(() => window.__dsiLab!.levelStats!().clouds)
  const moving = await clouds()
  await page.waitForTimeout(1500)
  expect(await clouds(), 'the clouds drift to begin with').not.toEqual(moving)

  await powerOn(page)
  const target = APPS.indexOf('System Settings')
  for (let i = 0; i < target; i++) await press(page, 'right')
  await expect.poll(() => selected(page), { timeout: 15_000 }).toBe('System Settings')
  await press(page, 'a')
  await expect.poll(() => consolePhase(page), { timeout: 30_000 }).toBe('app')
  const sw = page.getByRole('switch', { name: 'Reduce motion' })
  await sw.evaluate(el => (el as HTMLButtonElement).click())
  await expect(sw).toHaveAttribute('aria-checked', 'true')
  // The scene renders through its own React root, so give it a frame or two to take the setting.
  await page.waitForTimeout(300)

  const stopped = await clouds()
  await page.waitForTimeout(1500)
  expect(await clouds()).toEqual(stopped)

  await sw.evaluate(el => (el as HTMLButtonElement).click())
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  await page.waitForTimeout(300)
  const resumed = await clouds()
  await page.waitForTimeout(1500)
  expect(await clouds(), 'the clouds drift again').not.toEqual(resumed)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 412, height: 915 } })

  test('the name sits in the second row, clear of the controls, with the button hint at the bottom', async ({ page }) => {
    await openLab(page)
    await powerOn(page)
    const chip = page.getByRole('heading', { level: 1 })
    const hint = page.getByTestId('button-hint')
    await expect(hint).toBeVisible({ timeout: 15_000 })
    const [c, h, s, k] = await Promise.all([
      chip.boundingBox(),
      hint.boundingBox(),
      page.getByRole('navigation', { name: 'Shortcuts' }).boundingBox(),
      page.getByRole('group', { name: 'Case colour' }).boundingBox(),
    ])
    expect(c!.y, 'near the top').toBeLessThan(100)
    for (const [name, o] of [['shortcuts', s], ['case colours', k]] as const) {
      const apart = c!.y >= o!.y + o!.height || o!.y >= c!.y + c!.height || c!.x >= o!.x + o!.width || o!.x >= c!.x + c!.width
      expect(apart, `the name overlaps the ${name}`).toBe(true)
    }
    expect(h!.y + h!.height, 'hint at the bottom edge').toBeGreaterThan(915 - 60)
  })
})
