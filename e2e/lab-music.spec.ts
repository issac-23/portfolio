import { expect, test } from '@playwright/test'

// The lab keeps its music loop's flag on window.__dsiLab.musicPlaying. The 3D
// POWER button and the screen-reader button both end in the same `press`, so
// this drives the latter, which works without clicking into the WebGL canvas.
type Lab = { musicPlaying?: () => boolean; audioState?: () => string | null; sfxLog?: () => string[]; musicLevel?: () => number | null }
const playing = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __dsiLab?: Lab }).__dsiLab?.musicPlaying?.() ?? null)
// The page hooks are set on hydration, but POWER only reaches the console once
// the 3D scene has loaded and drawn its screens.
const ready = async (page: import('@playwright/test').Page) => {
  await page.waitForFunction(() => typeof (window as unknown as { __dsiLab?: Lab }).__dsiLab?.musicPlaying === 'function')
  await page.locator('.dsi-device').first().waitFor({ state: 'attached', timeout: 120_000 })
}

test('powering off the lab console stops the music, powering on starts it again', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)
  expect(await playing(page)).toBe(false)

  const toggle = page.getByRole('button', { name: /^Power (on|off)$/ })
  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(toggle).toHaveAttribute('aria-label', 'Power off', { timeout: 20_000 })
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)

  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(toggle).toHaveAttribute('aria-label', 'Power on')
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(false)

  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(toggle).toHaveAttribute('aria-label', 'Power off')
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
})

test('a POWER press the console ignores mid-launch leaves the music playing', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)
  const toggle = page.getByRole('button', { name: /^Power (on|off)$/ })
  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(toggle).toHaveAttribute('aria-label', 'Power off', { timeout: 20_000 })
  await page.locator('.dsi-rail[data-ready]').waitFor({ state: 'attached', timeout: 30_000 })
  // data-ready is set while the boot screen still plays, and the boot swallows the first key (or ignores a launch) to end itself.
  await expect(page.locator('.dsi-device').first()).toHaveAttribute('data-console', 'menu', { timeout: 30_000 })

  // Launch and press POWER in one task, so the press lands while launching.
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('.dsi-slot[data-sel]')!.click()
    document.querySelector<HTMLButtonElement>('button[aria-label="Power off"]')!.click()
  })
  await page.locator('.dsi-app-lower').waitFor({ timeout: 30_000 })
  await expect(toggle).toHaveAttribute('aria-label', 'Power off')
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
})

test('muting the music silences it but not the sound effects', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)

  const toggle = page.getByRole('button', { name: /^Power (on|off)$/ })
  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(toggle).toHaveAttribute('aria-label', 'Power off', { timeout: 60_000 })
  const level = () => page.evaluate(() => (window as unknown as { __dsiLab: Lab }).__dsiLab.musicLevel?.() ?? null)
  const sfx = () => page.evaluate(() => (window as unknown as { __dsiLab: Lab }).__dsiLab.sfxLog?.() ?? [])
  const state = () => page.evaluate(() => (window as unknown as { __dsiLab: Lab }).__dsiLab.audioState?.() ?? null)
  await expect.poll(level, { timeout: 20_000 }).toBeGreaterThan(0.01)

  await page.getByRole('button', { name: 'Mute music' }).click()
  await expect(page.getByRole('button', { name: 'Unmute music' })).toBeVisible()
  await expect.poll(level, { timeout: 20_000 }).toBeLessThan(0.0001)
  expect(await state()).toBe('running')

  // POWER off plays the power cue; it must still be heard while the music is muted.
  const before = (await sfx()).length
  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(toggle).toHaveAttribute('aria-label', 'Power on')
  expect((await sfx()).length).toBeGreaterThan(before)
  expect(await level()).toBeLessThan(0.0001)

  // Unmuting brings the music back: power on again, then unmute.
  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(toggle).toHaveAttribute('aria-label', 'Power off')
  await page.getByRole('button', { name: 'Unmute music' }).click()
  await expect.poll(level, { timeout: 20_000 }).toBeGreaterThan(0.01)
})

test('a remembered mute keeps the music silent but the sound effects audible', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dsi-lab-muted', '1'))
  await page.goto('/lab/dsi-3d')
  await ready(page)
  await expect(page.getByRole('button', { name: 'Unmute music' })).toBeVisible()

  const toggle = page.getByRole('button', { name: /^Power (on|off)$/ })
  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(toggle).toHaveAttribute('aria-label', 'Power off', { timeout: 60_000 })
  const read = <K extends keyof Lab>(k: K) => page.evaluate((key) => (window as unknown as { __dsiLab: Record<string, () => unknown> }).__dsiLab[key]?.() ?? null, k)
  expect(await read('audioState')).toBe('running')
  await expect.poll(() => read('musicPlaying'), { timeout: 20_000 }).toBe(true)
  expect(Number(await read('musicLevel'))).toBeLessThan(0.0001)
  expect((await read('sfxLog')) as string[]).toContain('power')
})

// Playwright cannot truly hide a headless tab, so fake the Page Visibility API.
const setVisibility = (page: import('@playwright/test').Page, state: 'hidden' | 'visible') =>
  page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => s === 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  }, state)
const audioState = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __dsiLab: Lab }).__dsiLab.audioState?.() ?? null)
const powerOn = async (page: import('@playwright/test').Page) => {
  const toggle = page.getByRole('button', { name: /^Power (on|off)$/ })
  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(toggle).toHaveAttribute('aria-label', 'Power off', { timeout: 60_000 })
  // The boot screen swallows the first key to end itself, so a key meant for the console waits for the menu.
  await expect(page.locator('.dsi-device').first()).toHaveAttribute('data-console', 'menu', { timeout: 30_000 })
}

test('a hidden page pauses the music and suspends the audio, and visible brings it back', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)
  await powerOn(page)
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('running')

  await setVisibility(page, 'hidden')
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(false)
  await expect.poll(() => audioState(page), { timeout: 20_000 }).not.toBe('running')

  await setVisibility(page, 'visible')
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('running')
})

test('a page hidden while the console is off stays silent when it is visible again', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)
  const toggle = page.getByRole('button', { name: /^Power (on|off)$/ })
  await powerOn(page)
  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(toggle).toHaveAttribute('aria-label', 'Power on')
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(false)

  await setVisibility(page, 'hidden')
  await setVisibility(page, 'visible')
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('running')
  expect(await playing(page)).toBe(false)
})

test('a muted console stays silent across hide and show', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dsi-lab-muted', '1'))
  await page.goto('/lab/dsi-3d')
  await ready(page)
  await powerOn(page)
  const level = () => page.evaluate(() => (window as unknown as { __dsiLab: Lab }).__dsiLab.musicLevel?.() ?? null)

  await setVisibility(page, 'hidden')
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(false)
  await setVisibility(page, 'visible')
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('running')
  await expect(page.getByRole('button', { name: 'Unmute music' })).toBeVisible()
  // The loop restarted, just silent.
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
  // Give a restarted loop time to ramp its gain, then check it is still silent.
  await page.waitForTimeout(500)
  expect(Number(await level())).toBeLessThan(0.0001)
})

test('hide and show in the same task still end running and playing', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)
  await powerOn(page)
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('running')

  // Both events fire before the suspend can settle.
  await page.evaluate(() => {
    const set = (s: string) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => s === 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    set('hidden')
    set('visible')
  })
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('running')
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
})

test('a click after a refused background resume unlocks the audio', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)
  await powerOn(page)
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('running')

  await setVisibility(page, 'hidden')
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('suspended')

  // Visible again, but without the event, so the handler's own resume never runs.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
  })
  await page.waitForTimeout(500)
  expect(await audioState(page)).toBe('suspended')
  await page.evaluate(() => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('running')
})

test('pagehide drops the music, and the next POWER press builds a fresh one', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)
  await powerOn(page)
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('running')

  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBeNull()

  const toggle = page.getByRole('button', { name: /^Power (on|off)$/ })
  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('running')
})

test('a lit console restored after pagehide plays again on the next tap, and stays on', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)
  await powerOn(page)
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)

  // pagehide then pageshow is what a back/forward cache restore looks like to the page.
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBeNull()

  // A tap away from POWER: the music comes back and the console is still on.
  await page.locator('main').click({ position: { x: 10, y: 200 } })
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBe('running')
  await expect(page.getByRole('button', { name: /^Power (on|off)$/ })).toHaveAttribute('aria-label', 'Power off')
})

test('POWER pressed first after a restore switches the console off without a burst of music', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)
  await powerOn(page)
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBeNull()

  const toggle = page.getByRole('button', { name: /^Power (on|off)$/ })
  await toggle.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(toggle).toHaveAttribute('aria-label', 'Power on', { timeout: 20_000 })
  // Past the restore's start delay, the loop never came on.
  for (let i = 0; i < 6; i++) {
    expect(await playing(page)).toBe(false)
    await page.waitForTimeout(200)
  }
})

test('a key press after a restore also brings the music back', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)
  await powerOn(page)
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await expect.poll(() => audioState(page), { timeout: 20_000 }).toBeNull()

  await page.keyboard.press('a')
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
  await expect(page.getByRole('button', { name: /^Power (on|off)$/ })).toHaveAttribute('aria-label', 'Power off')
})

test('a key pressed during the boot, after a restore, still brings the music back', async ({ page }) => {
  await page.goto('/lab/dsi-3d')
  await ready(page)
  // All in one evaluate: the boot is short, and its key skip sits on window in
  // capture, ahead of the document, and swallows the key.
  const { phase, swallowed } = await page.evaluate(async () => {
    const device = document.querySelector('.dsi-device') as HTMLElement
    const toggle = document.querySelector('button[aria-label^="Power"]') as HTMLButtonElement
    toggle.click()
    // The boot starts a render before the lab sees the console lit, and the lab
    // copies that into its ref in an effect after. A key before then finds the
    // console off and restarts nothing.
    while (device.dataset.console !== 'booting' || toggle.getAttribute('aria-label') !== 'Power off') await new Promise((r) => requestAnimationFrame(r))
    await new Promise((r) => setTimeout(r, 50))
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    const during = device.dataset.console
    let reached = false
    const probe = () => (reached = true)
    document.addEventListener('keydown', probe, true)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    document.removeEventListener('keydown', probe, true)
    return { phase: during, swallowed: !reached }
  })
  expect(phase).toBe('booting')
  // The boot skip still takes the key, and the unlock still saw it first.
  expect(swallowed).toBe(true)
  await expect.poll(() => playing(page), { timeout: 20_000 }).toBe(true)
})
