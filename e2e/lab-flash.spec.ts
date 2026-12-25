import { expect, test } from './fixtures'
import { keepMotion } from './helpers/dsi'

/**
 * The white flash on launch plays on both screens of the 3D lab's console,
 * not just the one the launching icon sits on. The shell draws each screen in
 * its own device wrapper there, so the effect layers are found console-wide.
 */

test.beforeEach(async ({ page }) => {
  await keepMotion(page)
  await page.route('**/api/spotify/now-playing', r =>
    r.fulfill({ contentType: 'application/json', body: '{"isPlaying":false,"recentTracks":[]}' }),
  )
  await page.addInitScript(() => {
    const w = window as unknown as { __flash: { parents: Element[]; animated: boolean[]; icons: { x: number; y: number }[] } }
    w.__flash = { parents: [], animated: [], icons: [] }
    // A flash node is appended and animated in the same task, so by the time
    // this microtask-delivered callback runs it already has its animation.
    new MutationObserver(records => {
      for (const r of records)
        for (const n of r.addedNodes)
          if (n instanceof HTMLElement && n.classList.contains('dsi-fx-flash') && r.target instanceof Element) {
            w.__flash.parents.push(r.target)
            w.__flash.animated.push(n.getAnimations().length > 0)
          } else if (n instanceof HTMLElement && n.classList.contains('dsi-fx-icon')) {
            // Where the growing copy starts: its first frame is still at scale 1.
            for (const a of n.getAnimations()) a.pause()
            const b = n.getBoundingClientRect()
            w.__flash.icons.push({ x: b.left + b.width / 2, y: b.top + b.height / 2 })
            for (const a of n.getAnimations()) a.play()
          }
    }).observe(document, { subtree: true, childList: true })
  })
})

test('a launch in the 3D lab flashes both screens', async ({ page }) => {
  await page.goto('/')
  await page.locator('canvas').waitFor({ timeout: 30_000 })
  // The lab sets window.__dsiLab in an effect, so it marks hydration. Then one
  // press of the screen-reader power button, which ends in the same press as
  // the 3D one: repeating it while the console boots would turn it off again.
  await page.waitForFunction(() => '__dsiLab' in window, null, { timeout: 30_000 })
  // The screens appear once the opening (spin, then lid) is over; under software GL that takes a while.
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  const power = page.getByRole('button', { name: /^Power (on|off)$/ })
  await power.evaluate(el => (el as HTMLButtonElement).click())
  await expect(power).toHaveAttribute('aria-label', 'Power off', { timeout: 20_000 })
  await page.locator('.dsi-rail[data-ready]').waitFor({ state: 'attached', timeout: 30_000 })
  // data-ready is set while the boot screen still plays, and the boot swallows the first key (or ignores a launch) to end itself.
  await expect(page.locator('.dsi-device').first()).toHaveAttribute('data-console', 'menu', { timeout: 30_000 })
  await expect(page.locator('.dsi-fx')).toHaveCount(2)
  await page.keyboard.press('Enter')
  await page.locator('.dsi-app-lower').waitFor({ timeout: 15_000 })

  const flash = () =>
    page.evaluate(() => {
      const f = (window as unknown as { __flash: { parents: Element[]; animated: boolean[] } }).__flash
      return {
        layers: new Set(f.parents).size,
        inSeparateDevices: new Set(f.parents.map(p => p.closest('.dsi-device'))).size,
        animated: f.animated,
      }
    })
  await expect.poll(flash).toEqual({ layers: 2, inSeparateDevices: 2, animated: [true, true] })
})

test('the launch zoom in the 3D lab grows from the middle of the selected icon', async ({ page }) => {
  await page.goto('/')
  await page.locator('canvas').waitFor({ timeout: 30_000 })
  await page.waitForFunction(() => '__dsiLab' in window, null, { timeout: 30_000 })
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  const power = page.getByRole('button', { name: /^Power (on|off)$/ })
  await power.evaluate(el => (el as HTMLButtonElement).click())
  await expect(power).toHaveAttribute('aria-label', 'Power off', { timeout: 20_000 })
  await page.locator('.dsi-rail[data-ready]').waitFor({ state: 'attached', timeout: 30_000 })
  // data-ready is set while the boot screen still plays, and the boot swallows the first key (or ignores a launch) to end itself.
  await expect(page.locator('.dsi-device').first()).toHaveAttribute('data-console', 'menu', { timeout: 30_000 })
  // The icon the launch starts from, measured on screen before Enter.
  const icon = await page.evaluate(() => {
    // The selected icon is the one nearest the middle of its screen (the rail
    // itself is a long sliding strip, so its own middle is not the screen's).
    const screen = document.querySelector('.dsi-rail')?.closest('.dsi-device')?.querySelector('.dsi-fx')?.getBoundingClientRect()
    if (!screen) return null
    const mid = screen.left + screen.width / 2
    let best: DOMRect | null = null
    for (const el of document.querySelectorAll<HTMLElement>('.dsi-rail .dsi-ico')) {
      const b = el.getBoundingClientRect()
      if (!best || Math.abs(b.left + b.width / 2 - mid) < Math.abs(best.left + best.width / 2 - mid)) best = b
    }
    return best ? { x: best.left + best.width / 2, y: best.top + best.height / 2, w: best.width } : null
  })
  expect(icon).not.toBeNull()
  await page.keyboard.press('Enter')
  await page.locator('.dsi-app-lower').waitFor({ timeout: 15_000 })
  const starts = await page.evaluate(() => (window as unknown as { __flash: { icons: { x: number; y: number }[] } }).__flash.icons)
  expect(starts.length).toBe(1)
  // Within a tenth of the icon's width of its centre.
  expect(Math.abs(starts[0].x - icon!.x)).toBeLessThan(icon!.w * 0.1)
  expect(Math.abs(starts[0].y - icon!.y)).toBeLessThan(icon!.w * 0.1)
})
