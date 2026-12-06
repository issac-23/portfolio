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
  await page.goto('/')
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
  await page.goto('/')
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
    await page.goto('/')
    // 60 is the model loaded; from there the shaders compile.
    await page.waitForFunction(() => Number(document.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')) >= 60, null, { timeout: 120_000, polling: 10 })
    // Portrait, so the level's aspect changes and it is built again.
    await page.setViewportSize({ width: 600, height: 800 })
    await page.waitForFunction(() => !!document.querySelector('canvas')?.dataset.phase, null, { timeout: 120_000 })
    await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 10_000 })
  })
})

test.describe('a model that fails to load', () => {
  // The aborted request, and the loader's error as React reports it on its way to the 3D page's error boundary.
  // One pattern: Playwright would read a two-item array here as a value plus fixture options.
  test.use({ expectedErrors: [/net::ERR_FAILED|Could not load \/models\/dsi\.glb/] })

  test('falls back to the 2D console in place, not a generic error page', async ({ page }) => {
    await page.route('**/dsi.glb', r => r.abort())
    await page.goto('/')
    await page.locator('.dsi-stage .dsi-rail[data-ready]').waitFor({ state: 'attached', timeout: 60_000 })
    await expect(page.locator('.dsi-stage .dsi-device')).toBeVisible()
    await expect(page.locator('main.dsi-lab')).toHaveCount(0)
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Shortcuts' })).toBeVisible()
    await expect(page.getByText('Application error')).toHaveCount(0)
  })
})

test.describe("the scene's code failing to load", () => {
  // The aborted chunk, and webpack's error as React reports it on its way to the error boundary.
  test.use({ expectedErrors: [/net::ERR_FAILED|Loading chunk \S+ failed/] })

  test('also falls back to the 2D console in place', async ({ page }) => {
    // three ships only in the scene's lazy chunks, so this fails the scene's import and nothing else.
    await page.route('**/_next/static/chunks/**/*.js', async route => {
      const res = await route.fetch()
      const body = await res.text()
      if (body.includes('WebGLRenderer')) return route.abort()
      return route.fulfill({ response: res, body })
    })
    await page.goto('/')
    await page.locator('.dsi-stage .dsi-rail[data-ready]').waitFor({ state: 'attached', timeout: 60_000 })
    await expect(page.locator('.dsi-stage .dsi-device')).toBeVisible()
    await expect(page.locator('main.dsi-lab')).toHaveCount(0)
    await expect(page.getByText('Application error')).toHaveCount(0)
  })
})

// Forces a context loss on the drawn scene's canvas, through the extension a GPU reset would act like; restores it after restoreMs unless null.
const loseContext = (restoreMs: number | null) => {
  const ext = document.querySelector('canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!
  ext.loseContext()
  if (restoreMs !== null) setTimeout(() => ext.restoreContext(), restoreMs)
}

test.describe('a WebGL context lost for good', () => {
  // The scene's error as React reports it on its way to the error boundary.
  test.use({ expectedErrors: [/WebGL context was lost and not restored/] })

  test('falls back to the 2D console once the grace period is up', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => !!document.querySelector('canvas')?.dataset.phase, null, { timeout: 120_000 })
    await page.evaluate(loseContext, null)
    await page.locator('.dsi-stage .dsi-rail[data-ready]').waitFor({ state: 'attached', timeout: 30_000 })
    await expect(page.locator('.dsi-stage .dsi-device')).toBeVisible()
    await expect(page.locator('main.dsi-lab')).toHaveCount(0)
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect(page.getByText('Application error')).toHaveCount(0)
  })
})

test('a WebGL context restored within the grace period keeps the 3D scene', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => !!document.querySelector('canvas')?.dataset.phase, null, { timeout: 120_000 })
  await page.evaluate(loseContext, 500)
  await page.waitForFunction(() => !document.querySelector('canvas')!.getContext('webgl2')!.isContextLost(), null, { timeout: 10_000 })
  // Past the grace period (4 s from the loss): had the timer survived the restore, the 2D console would be up by now.
  await page.waitForTimeout(5000)
  await expect(page.locator('main.dsi-lab')).toHaveCount(1)
  await expect(page.locator('canvas')).toHaveCount(1)
  await expect(page.locator('.dsi-stage')).toHaveCount(0)
})
