import { expect, test } from './fixtures'

/**
 * / is the 3D DSi, and the 2D one where the browser can't draw it. The shared
 * fixture stubs WebGL out for every spec outside the lab, so this is the path
 * the home specs take; here it is checked for itself. Named outside the lab-*
 * pattern on purpose: it never renders the scene, so it is cheap enough for the
 * default run and CI.
 */
test('without WebGL, / shows the 2D console and nothing of the 3D one', async ({ page }) => {
  const models: string[] = []
  page.on('request', r => r.url().endsWith('.glb') && models.push(r.url()))
  await page.goto('/')
  await page.locator('.dsi-stage .dsi-rail[data-ready]').waitFor({ state: 'attached', timeout: 20_000 })
  await expect(page.locator('.dsi-stage .dsi-device')).toBeVisible()
  await expect(page.locator('main#main-content')).toHaveCount(1)
  await expect(page.locator('main.dsi-lab')).toHaveCount(0)
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(page.getByRole('progressbar', { name: 'Loading the 3D DSi' })).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Issac Ip — CS + Economics at Northeastern')
  await expect(page.getByRole('navigation', { name: 'Shortcuts' }).getByRole('link')).toHaveText(['Resume', 'Plain view'])
  await expect(page.locator('.dsi-disclaimer')).toHaveCount(0)
  expect(models, 'the 3D model is not downloaded').toEqual([])
  // The fixture fails the test on any console error or uncaught exception.
})

test('the old 3D lab address redirects to / for good @desktop-only', async ({ page, request }) => {
  const res = await request.get('/lab/dsi-3d', { maxRedirects: 0 })
  expect(res.status()).toBe(308)
  expect(res.headers().location).toBe('/')

  await page.goto('/lab/dsi-3d')
  await expect(page).toHaveURL(url => url.pathname === '/')
})
