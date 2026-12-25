import { expect, test } from './fixtures'
import type { Page } from '@playwright/test'

/** Counts every WebGL draw call the page makes. */
const countDraws = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __draws: number }
    w.__draws = 0
    const p = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const draw = p[name]
      p[name] = function (...a) {
        w.__draws++
        return draw.apply(this, a)
      }
    }
  })
const draws = (page: Page) => page.evaluate(() => (window as unknown as { __draws: number }).__draws)

/** Waits for a second in which nothing was drawn. */
const expectAtRest = (page: Page) =>
  expect
    .poll(
      async () => {
        const before = await draws(page)
        await page.waitForTimeout(1000)
        return (await draws(page)) - before
      },
      { timeout: 60_000 },
    )
    .toBe(0)

test('with less motion a resting 3D DSi draws nothing until something changes it', async ({ page }) => {
  await countDraws(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expectAtRest(page)

  const redraws = async (what: string, change: () => Promise<unknown>) => {
    const before = await draws(page)
    await change()
    await expect.poll(() => draws(page), { message: `${what} is drawn`, timeout: 15_000 }).toBeGreaterThan(before)
    await expectAtRest(page)
  }
  await redraws('a new case colour', () => page.locator('[data-testid^="case-"][aria-pressed="false"]').first().click())
  await redraws('a drag and its ease back', async () => {
    await page.mouse.move(48, 300)
    await page.mouse.down()
    await page.mouse.move(100, 320, { steps: 4 })
    await page.mouse.up()
  })
  await redraws('POWER', () => page.getByRole('button', { name: 'Power on' }).dispatchEvent('click'))
  await redraws('a resize', () => page.setViewportSize({ width: 640, height: 600 }))
})
