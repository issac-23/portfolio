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
