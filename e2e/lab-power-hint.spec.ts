import { expect, test } from './fixtures'

/**
 * While the 3D lab's console is off, a "Press POWER" pointer sits by the
 * model's power button. It goes when the console comes on, and stays gone for
 * the rest of the visit, even if the console is switched off again.
 */

type Lab = { powerPoint?: () => { x: number; y: number } | null }

test('the Press POWER hint shows while the console is off and goes once it is on', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  const hint = page.getByTestId('power-hint')
  // The opening is slow under software GL; the hint only follows it.
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  // It waits for the lid to be up, then shows, pointing at the button.
  // (The wrapper has no box of its own, so it is the label that is looked at.)
  await expect(hint.getByText('Press POWER')).toBeVisible({ timeout: 60_000 })
  await expect(hint).toHaveAttribute('aria-hidden', 'true')
  const gap = await page.evaluate(() => {
    const at = (window as unknown as { __dsiLab: Lab }).__dsiLab.powerPoint!()!
    const box = document.querySelector('.ph-label')!.getBoundingClientRect()
    return Math.hypot(box.left + box.width / 2 - at.x, box.top + box.height / 2 - at.y)
  })
  expect(gap).toBeLessThan(260)

  const power = page.getByRole('button', { name: /^Power (on|off)$/ })
  await power.evaluate(el => (el as HTMLButtonElement).click())
  await expect(power).toHaveAttribute('aria-label', 'Power off', { timeout: 30_000 })
  await expect(hint).toHaveCount(0)

  // Switched off again: the visitor knows by now, so it does not come back.
  await power.evaluate(el => (el as HTMLButtonElement).click())
  await expect(power).toHaveAttribute('aria-label', 'Power on', { timeout: 30_000 })
  await expect(hint).toHaveCount(0)
})

test("the system's reduced-motion preference, changed mid-visit, stops the hint's nudge and the clouds, and lets them go again", async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  const hint = page.getByTestId('power-hint')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expect(hint.getByText('Press POWER')).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => page.evaluate(() => typeof (window as unknown as { __dsiLab?: { levelStats?: unknown } }).__dsiLab?.levelStats), { timeout: 30_000 }).toBe('function')
  const clouds = () => page.evaluate(() => (window as unknown as { __dsiLab: { levelStats: () => { clouds: number[][] } } }).__dsiLab.levelStats().clouds)
  await expect(hint).not.toHaveAttribute('data-still')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(hint).toHaveAttribute('data-still', '')
  await page.waitForTimeout(300)
  const stopped = await clouds()
  await page.waitForTimeout(1500)
  expect(await clouds()).toEqual(stopped)

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(hint).not.toHaveAttribute('data-still')
  await page.waitForTimeout(300)
  const moving = await clouds()
  await page.waitForTimeout(1500)
  expect(await clouds(), 'the clouds drift again').not.toEqual(moving)
})
