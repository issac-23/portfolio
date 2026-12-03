import { expect, test } from './fixtures'

/**
 * The 3D lab's opening: the DSi starts shut with its back to the viewer, spins
 * round to face them, then opens its lid, and only then does the "Press POWER"
 * hint appear. ?freeze=<ms> pins the intro at that moment.
 */

type Lab = { introPose?: () => { yaw: number; lid: number } }
const pose = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __dsiLab: Lab }).__dsiLab.introPose!())
const phase = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.querySelector('canvas')?.dataset.phase ?? null)

test('frozen at 0 ms the DSi is shut and facing away, with no hint', async ({ page }) => {
  await page.goto('/lab/dsi-3d?freeze=0')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'opening', null, { timeout: 60_000 })
  await expect.poll(() => page.evaluate(() => typeof (window as unknown as { __dsiLab?: Lab }).__dsiLab?.introPose)).toBe('function')
  const p = await pose(page)
  expect(p.yaw).toBeCloseTo(Math.PI, 3)
  expect(p.lid).toBe(0)
  await expect(page.getByText('Press POWER')).toHaveCount(0)
})

test('frozen mid-spin the DSi is turned part of the way round and still shut', async ({ page }) => {
  await page.goto('/lab/dsi-3d?freeze=1100')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'opening', null, { timeout: 60_000 })
  await expect.poll(() => page.evaluate(() => typeof (window as unknown as { __dsiLab?: Lab }).__dsiLab?.introPose)).toBe('function')
  const p = await pose(page)
  expect(p.yaw).toBeGreaterThan(0.3)
  expect(p.yaw).toBeLessThan(Math.PI - 0.3)
  expect(p.lid).toBe(0)
  await expect(page.getByText('Press POWER')).toHaveCount(0)
})

test('the intro ends open, facing front, and only then shows the hint', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  const hint = page.getByText('Press POWER')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'opening', null, { timeout: 60_000 })
  // Watch the whole intro: the hint never shows while the phase is still 'opening'.
  let sawYawBetween = false
  await expect
    .poll(
      async () => {
        // Hint first, phase second: the hint can only follow the phase, never lead it.
        const visible = await hint.isVisible()
        const ph = await phase(page)
        if (ph !== 'open') {
          expect(visible).toBe(false)
          const p = await pose(page)
          if (p.yaw > 0.2 && p.yaw < Math.PI - 0.2) sawYawBetween = true
        }
        return ph
      },
      { timeout: 120_000, intervals: [50] },
    )
    .toBe('open')
  const end = await pose(page)
  expect(end.yaw).toBeCloseTo(0, 3)
  expect(end.lid).toBeCloseTo(1, 3)
  expect(sawYawBetween).toBe(true)
  await expect(hint).toBeVisible({ timeout: 60_000 })
})

test('once open, the screen panels stay unseen until POWER, so the black screens keep their size', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  const seen = () =>
    page.evaluate(() => [...document.querySelectorAll('.dsi-screen')].map(el => getComputedStyle(el).visibility))
  await expect.poll(seen, { timeout: 30_000 }).toEqual(['hidden', 'hidden'])
  const power = page.getByRole('button', { name: /^Power (on|off)$/ })
  await power.evaluate(el => (el as HTMLButtonElement).click())
  await expect.poll(seen, { timeout: 20_000 }).toEqual(['visible', 'visible'])
})

test('POWER pressed during the intro ends it at once, facing front and open, and the console comes on', async ({ page }) => {
  // Frozen at 0 ms the intro would never end by itself: only the press can finish it.
  await page.goto('/lab/dsi-3d?freeze=0')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'opening', null, { timeout: 60_000 })
  await expect.poll(() => page.evaluate(() => typeof (window as unknown as { __dsiLab?: Lab }).__dsiLab?.introPose), { timeout: 30_000 }).toBe('function')
  const power = page.getByRole('button', { name: /^Power (on|off)$/ })
  await expect(power).toHaveAttribute('aria-label', 'Power on')
  await power.evaluate(el => (el as HTMLButtonElement).click())
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 60_000 })
  await expect(power).toHaveAttribute('aria-label', 'Power off', { timeout: 60_000 })
  await expect
    .poll(async () => {
      const p = await pose(page)
      return [Math.abs(p.yaw) < 1e-3, Math.abs(p.lid - 1) < 1e-3]
    })
    .toEqual([true, true])
  // Lit already, so the hint has no reason to show.
  await expect(page.getByText('Press POWER')).toHaveCount(0)
})

test('POWER pressed as soon as the button exists, before the scene has drawn, still ends open and lit', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  const power = page.getByRole('button', { name: /^Power (on|off)$/ })
  await power.waitFor({ state: 'attached', timeout: 60_000 })
  // Wait until a press can reach the console, then press exactly once.
  await page.waitForFunction(() => (window as unknown as { __dsiLab?: { powerReady?: boolean } }).__dsiLab?.powerReady === true, null, { timeout: 120_000 })
  expect(await phase(page), 'the opening had already finished, so this press would not land mid-intro').not.toBe('open')
  await power.evaluate(el => (el as HTMLButtonElement).click())
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expect(power).toHaveAttribute('aria-label', 'Power off')
})

test('with reduced motion the DSi is already open and facing front, with the hint', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/lab/dsi-3d')
  await page.waitForFunction(() => !!document.querySelector('canvas')?.dataset.phase, null, { timeout: 60_000 })
  // No spin to watch: the very first frame is already the open pose.
  expect(await phase(page)).toBe('open')
  await expect.poll(() => page.evaluate(() => typeof (window as unknown as { __dsiLab?: Lab }).__dsiLab?.introPose), { timeout: 30_000 }).toBe('function')
  const p = await pose(page)
  expect(p.yaw).toBeCloseTo(0, 3)
  expect(p.lid).toBeCloseTo(1, 3)
  await expect(page.getByText('Press POWER')).toBeVisible({ timeout: 60_000 })
})

/**
 * The camera starts low (the old angle) while the DSi is shut and spinning, and
 * has risen to its resting angle once the lid is open. LAB_SHOTS=<dir> also saves
 * a mid-spin and an end screenshot.
 */
const elevation = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __dsiLab: { cameraElevation: () => number } }).__dsiLab.cameraElevation())
const ready = async (page: import('@playwright/test').Page) => {
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'opening', null, { timeout: 60_000 })
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __dsiLab?: { cameraElevation?: unknown } }).__dsiLab?.cameraElevation))
    .toBe('function')
}
const sizes = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
]

for (const size of sizes) {
  test(`the camera starts at the low angle, rises while the DSi turns, and rests high once open (${size.name})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    const shots = process.env.LAB_SHOTS
    const snap = (tag: string) => (shots ? page.screenshot({ path: `${shots}/intro-rise-${size.name}-${tag}.png` }) : undefined)

    await page.goto('/lab/dsi-3d?freeze=0')
    await ready(page)
    expect(await elevation(page)).toBeCloseTo(0.7, 3)
    await snap('start')

    await page.goto('/lab/dsi-3d?freeze=1100')
    await ready(page)
    const mid = await elevation(page)
    expect(mid).toBeGreaterThan(0.7 + 0.01)
    expect(mid).toBeLessThan(0.95 - 0.01)
    await snap('mid-spin')

    await page.goto('/lab/dsi-3d')
    await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
    expect(await elevation(page)).toBeCloseTo(0.95, 3)
    await expect(page.getByText('Press POWER')).toBeVisible({ timeout: 60_000 })
    await snap('end')
  })
}
