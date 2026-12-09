import { expect, test } from './fixtures'

/**
 * Each screen's drawn UI covers the model's screen mesh edge to edge (#78): a
 * 4:3 panel scaled to fit left the lower screen 0.5 mm short at the top and
 * bottom, and the lit glass behind it showed as pale strips. Measured in the
 * model, so it holds at any window shape; checked at a phone and a desktop size.
 */

const SIZES = [
  { name: 'portrait phone', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
]

for (const size of SIZES) {
  test(`the screens' UI fills the model's screens (${size.name})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    // Reduced motion skips the opening spin (lab-intro covers it).
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
    for (const which of ['bottom', 'top'] as const) {
      await expect.poll(() => page.evaluate(w => !!window.__dsiLab?.screenFit?.[w]?.(), which), { timeout: 30_000 }).toBe(true)
      const fit = (await page.evaluate(w => window.__dsiLab!.screenFit![w]!(), which))!
      for (const edge of ['left', 'right', 'bottom', 'top'] as const) {
        expect(Math.abs(fit.surface[edge] - fit.mesh[edge]), `${which} screen, ${edge} edge: UI ${fit.surface[edge].toFixed(3)} mm, mesh ${fit.mesh[edge].toFixed(3)} mm`).toBeLessThan(0.05)
      }
    }
  })
}
