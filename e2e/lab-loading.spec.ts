import { expect, test } from './fixtures'

/**
 * The 3D lab's loading screen: a progress bar that counts up while the scene
 * loads, never goes back, reaches 100 and then leaves once the scene draws.
 */
type Seen = { values: number[]; phaseWhenGone: string | null | undefined }

test('the loading screen counts up to 100 and goes away once the scene draws', async ({ page }) => {
  // Every value the bar shows, from the first paint, and whether the canvas had drawn when the bar left.
  await page.addInitScript(() => {
    const seen: Seen = { values: [], phaseWhenGone: undefined }
    ;(window as unknown as { __loadSeen: Seen }).__loadSeen = seen
    let had = false
    const look = () => {
      const bar = document.querySelector('[role="progressbar"]')
      if (bar) {
        had = true
        const v = Number(bar.getAttribute('aria-valuenow'))
        if (seen.values[seen.values.length - 1] !== v) seen.values.push(v)
      } else if (had && seen.phaseWhenGone === undefined) {
        seen.phaseWhenGone = document.querySelector('canvas')?.dataset.phase ?? null
      }
    }
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-valuenow'] })
  })
  await page.goto('/lab/dsi-3d')
  const bar = page.getByRole('progressbar', { name: 'Loading the 3D DSi' })
  await expect(bar).toHaveAttribute('aria-valuemin', '0')
  await expect(bar).toHaveAttribute('aria-valuemax', '100')
  await page.waitForFunction(() => !!document.querySelector('canvas')?.dataset.phase, null, { timeout: 120_000 })
  await expect(bar).toHaveCount(0, { timeout: 10_000 })

  const seen = await page.evaluate(() => (window as unknown as { __loadSeen: Seen }).__loadSeen)
  expect(seen.values[0]).toBe(0)
  expect(seen.values[seen.values.length - 1]).toBe(100)
  for (let i = 1; i < seen.values.length; i++) expect(seen.values[i], `step ${i} of ${seen.values.join(', ')}`).toBeGreaterThan(seen.values[i - 1])
  // Some count between the ends, not just 0 then 100.
  expect(seen.values.length).toBeGreaterThan(2)
  expect(seen.phaseWhenGone).toMatch(/^(opening|open)$/)
})
