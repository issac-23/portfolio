import { expect, test } from './fixtures'
// Types window.__dsiLab.
import type {} from '../components/dsi/lab/labHooks'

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

type Links = { links: number; atPhase: number | null; buildsAtPhase: number | null }

test('the level is built and every shader linked before the loading screen goes', async ({ page }) => {
  // Programs linked so far, counted again when the canvas gets its phase (its first frame).
  await page.addInitScript(() => {
    const s: Links = { links: 0, atPhase: null, buildsAtPhase: null }
    ;(window as unknown as { __links: Links }).__links = s
    for (const P of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      const link = P.linkProgram
      P.linkProgram = function (p) {
        s.links++
        return link.call(this, p)
      }
    }
    const look = () => {
      if (document.querySelector('canvas')?.dataset.phase) {
        s.atPhase = s.links
        s.buildsAtPhase = window.__dsiLab?.levelStats?.().builds ?? 0
      } else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await page.goto('/lab/dsi-3d')
  await page.waitForFunction(() => (window as unknown as { __links: Links }).__links.atPhase !== null, null, { timeout: 120_000 })
  // Long enough for a deferred build, which used to come a few frames in and then link two dozen programs.
  await page.waitForTimeout(4000)
  const s = await page.evaluate(() => (window as unknown as { __links: Links }).__links)
  // Built once: a second build would throw away the first one's compiled programs.
  expect(s.buildsAtPhase).toBe(1)
  expect(s.atPhase).toBeGreaterThan(0)
  expect(s.links).toBe(s.atPhase)
})

test.describe('a window resized while the shaders compile', () => {
  // The resize rebuilds the level, and three's compile poll then trips over the old level's disposed materials.
  test.use({ expectedErrors: [/reading 'isReady'/] })

  test('still ends with the loading screen gone and the scene drawn', async ({ page }) => {
    // Whether the resize lands mid-poll is a race, so the hang it causes is made certain: no program ever reports its
    // parallel compile as complete, and three's compileAsync never settles. Drawing still works (it checks link status).
    await page.addInitScript(() => {
      for (const P of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
        const get = P.getProgramParameter
        P.getProgramParameter = function (p, pname) {
          return pname === 0x91b1 ? false : get.call(this, p, pname)
        }
      }
    })
    await page.goto('/lab/dsi-3d')
    // 60 is the model loaded; from there the shaders compile.
    await page.waitForFunction(() => Number(document.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')) >= 60, null, { timeout: 120_000, polling: 10 })
    // Portrait, so the level's aspect changes and it is built again.
    await page.setViewportSize({ width: 600, height: 800 })
    await page.waitForFunction(() => !!document.querySelector('canvas')?.dataset.phase, null, { timeout: 120_000 })
    await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 10_000 })
  })
})

test.describe('a model that fails to load', () => {
  // The aborted request, and the loader's error as React reports it on its way to the lab's error page.
  // One pattern: Playwright would read a two-item array here as a value plus fixture options.
  test.use({ expectedErrors: [/net::ERR_FAILED|Could not load \/models\/dsi\.glb/] })

  test('shows the lab message and the way home, not a generic error page', async ({ page }) => {
    await page.route('**/dsi.glb', r => r.abort())
    await page.goto('/lab/dsi-3d')
    const home = page.getByRole('link', { name: 'The regular DSi home page' })
    await expect(home).toBeVisible({ timeout: 60_000 })
    await expect(home).toHaveAttribute('href', '/')
    await expect(page.getByText(/can.t show the 3D DSi/)).toBeVisible()
    await expect(page.locator('main.dsi-lab')).toHaveAttribute('data-look', 'night')
    await expect(page.getByText('Application error')).toHaveCount(0)
  })
})
