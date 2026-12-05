import { expect, test } from './fixtures'
import { APPS } from './helpers/dsi'

/**
 * The one 3D check every PR runs (its own step in checks.yml; the rest of the
 * lab runs weekly in lab.yml): / draws the 3D DSi, POWER turns it on, and the
 * menu comes up. Kept to that so it stays cheap under CI's software WebGL.
 */

test('the 3D DSi draws at /, and POWER brings up the menu', async ({ page }) => {
  // Reduced motion skips the opening spin (lab-intro covers it), which under software GL can take minutes on a cold start.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 10_000 })

  const power = page.getByRole('button', { name: /^Power (on|off)$/ })
  await expect(power).toHaveAttribute('aria-label', 'Power on')
  await power.evaluate(el => (el as HTMLButtonElement).click())
  await expect(power).toHaveAttribute('aria-label', 'Power off', { timeout: 30_000 })

  await expect(page.locator('.dsi-device').first()).toHaveAttribute('data-console', 'menu', { timeout: 30_000 })
  await expect(page.getByRole('group', { name: 'Applications' })).toBeVisible()
  await expect(page.locator('.dsi-slot[aria-current="true"]')).toHaveAttribute('aria-label', APPS[0], { timeout: 15_000 })
})
