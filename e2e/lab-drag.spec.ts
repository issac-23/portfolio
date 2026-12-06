import { expect, test } from './fixtures'

/**
 * Dragging the 3D DSi with a finger. Real touches go in through CDP, since a
 * made-up PointerEvent has no pointer to capture. window.__dsiLab.drag reads
 * the drag as the pointer handlers left it.
 */

test.use({ hasTouch: true })

test('a second finger touching and lifting leaves the first finger dragging', async ({ page }) => {
  // Reduced motion skips the opening spin, as in lab-buttons.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.phase === 'open', null, { timeout: 120_000 })
  await expect.poll(() => page.evaluate(() => typeof window.__dsiLab?.drag), { timeout: 30_000 }).toBe('function')
  const drag = () => page.evaluate(() => window.__dsiLab!.drag!())

  // Off the screens and the corner controls, so the touches land on the canvas.
  const { width, height } = page.viewportSize()!
  const y = Math.round(height * 0.5)
  const a = (x: number) => ({ x: Math.round(x), y, id: 1 })
  const b = { x: Math.round(width * 0.9), y, id: 2 }
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints })

  await touch('touchStart', [a(width * 0.06)])
  await touch('touchMove', [a(width * 0.08)])
  expect((await drag()).active).toBe(true)

  // B lands, then lifts (a point missing from the next event is released).
  await touch('touchStart', [a(width * 0.08), b])
  await touch('touchMove', [a(width * 0.08)])
  const held = await drag()
  expect(held.active, 'lifting the second finger ended the first finger\'s drag').toBe(true)

  // Touch moves reach the page on the next frame, so wait for this one.
  await touch('touchMove', [a(width * 0.12)])
  await expect.poll(async () => (await drag()).x, { message: 'the first finger no longer turns the model' }).toBeGreaterThan(held.x)

  await touch('touchEnd', [])
  expect((await drag()).active).toBe(false)
})
