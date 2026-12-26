import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { openApp, openMenu } from './helpers/dsi'
import { mockSpotifyQuiet, track } from './helpers/spotify'
import { APPS } from '../components/dsi/apps'

/**
 * System Settings: the three switches that let the theme exist without
 * trapping anyone in it.
 */

const isDark = (page: Page) => page.evaluate(() => document.documentElement.classList.contains('dark'))
const shell = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.querySelector('.dsi-root')!).getPropertyValue('--dsi-shell').trim())
const stored = (page: Page, key: string) => page.evaluate(k => localStorage.getItem(k), key)

const LIGHT_BLUE = '#58c8e9'
const MATTE_BLACK = '#2f3337'

test('the 2D Settings ends in a Credits row that shows the fan-made line @desktop-only', async ({ page }) => {
  await mockSpotifyQuiet(page)
  await openApp(page, 'System Settings')
  const list = page.getByRole('list', { name: 'Settings' })
  await expect(list.locator('[data-idx]')).toHaveCount(5)
  // No model to credit in 2D, so the row opens nothing; selecting it shows the credits up top.
  await list.getByRole('button', { name: 'Credits' }).click()
  await expect(page.locator('.dsi-detail')).toContainText('Fan-made tribute. Not affiliated with or endorsed by Nintendo.')
})

test('Theme cycles Auto, Light Blue, Matte Black and back, and sticks across visits @desktop-only', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await openApp(page, 'System Settings')
  const theme = page.getByRole('button', { name: /^Theme/ })
  await expect(theme).toBeFocused()
  await expect(theme).toContainText('Auto')

  await theme.click()
  await expect(theme).toContainText('Light Blue')
  expect(await stored(page, 'theme')).toBe('light')
  expect(await shell(page)).toBe(LIGHT_BLUE)

  await theme.click()
  await expect(theme).toContainText('Matte Black')
  expect(await stored(page, 'theme')).toBe('dark')
  expect(await isDark(page)).toBe(true)
  expect(await shell(page)).toBe(MATTE_BLACK)

  // Set before first paint by the root layout's script, not after hydration.
  await page.reload({ waitUntil: 'commit' })
  await page.waitForSelector('.dsi-root', { state: 'attached' })
  expect(await isDark(page)).toBe(true)
  // The stored choice also carries into the shell colour on a fresh load.
  await expect.poll(() => shell(page)).toBe(MATTE_BLACK)

  await openApp(page, 'System Settings')
  await page.getByRole('button', { name: /^Theme/ }).click()
  await expect(page.getByRole('button', { name: /^Theme/ })).toContainText('Auto')
  expect(await stored(page, 'theme')).toBeNull()
  expect(await isDark(page)).toBe(false)
})

test('Auto follows the device when it changes mid-visit @desktop-only', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await openMenu(page)
  expect(await isDark(page)).toBe(false)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => isDark(page)).toBe(true)
})

test('Reduce motion turns off every effect from then on, and is remembered @desktop-only', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __fxAdded: number }
    w.__fxAdded = 0
    new MutationObserver(rs => {
      for (const r of rs) if ((r.target as Element).classList?.contains('dsi-fx')) w.__fxAdded += r.addedNodes.length
    }).observe(document, { childList: true, subtree: true })
  })
  const added = () => page.evaluate(() => (window as unknown as { __fxAdded: number }).__fxAdded)

  await openApp(page, 'System Settings')
  const sw = page.getByRole('switch', { name: 'Reduce motion' })
  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'true')
  expect(await page.evaluate(() => document.documentElement.dataset.motion)).toBe('reduce')
  expect(await stored(page, 'dsi-motion')).toBe('reduce')

  const before = await added()
  await page.keyboard.press('Escape')
  await page.locator('.dsi-rail[data-ready]').waitFor({ state: 'attached' })
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await page.locator('.dsi-app-lower').waitFor()
  expect(await added(), 'neither the return nor the launch drew anything').toBe(before)

  await page.goto('/')
  expect(await page.evaluate(() => document.documentElement.dataset.motion)).toBe('reduce')
  await page.locator('.dsi-rail').first().waitFor()
  const railTransition = await page.evaluate(() => getComputedStyle(document.querySelector('.dsi-rail')!).transitionDuration)
  expect(railTransition).toBe('0s')
})

test.describe('with storage blocked', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new Error('blocked') }
      Storage.prototype.getItem = () => { throw new Error('blocked') }
    })
  })

  test('the first paint follows the system theme @desktop-only', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/')
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.reload()
    await expect(page.locator('html')).toHaveClass(/\bdark\b/)
  })

  test('Theme still cycles Auto, Light Blue, Matte Black @desktop-only', async ({ page }) => {
    await openApp(page, 'System Settings')
    const theme = page.getByRole('button', { name: /^Theme/ })
    await expect(theme).toContainText('Auto')
    await theme.click()
    await expect(theme).toContainText('Light Blue')
    await theme.click()
    await expect(theme).toContainText('Matte Black')
    await theme.click()
    await expect(theme).toContainText('Auto')
  })

  test('Reduce motion can be turned on and off again @desktop-only', async ({ page }) => {
    await openApp(page, 'System Settings')
    const sw = page.getByRole('switch', { name: 'Reduce motion' })
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'false')
  })
})

test('Plain view opens from Settings, is remembered, and the DSi is one link away @desktop-only', async ({ page }) => {
  await mockSpotifyQuiet(page)
  await openApp(page, 'System Settings')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('list', { name: 'Settings' }).getByRole('link', { name: /Plain view/ })).toBeFocused()
  await page.keyboard.press('Enter')

  await page.waitForURL('**/?view=plain')
  await expect(page.locator('.dsi-device')).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Issac Ip')

  // A bare / next time goes straight to plain.
  await page.goto('/')
  await page.waitForURL('**/?view=plain')

  await page.getByRole('link', { name: 'Back to the DSi' }).click()
  await page.waitForURL(url => url.pathname === '/' && !url.search)
  await openMenu(page)
  expect(await stored(page, 'dsi-view')).toBeNull()
})

test('a remembered plain view leaves before the DSi is drawn @desktop-only', async ({ page }) => {
  await mockSpotifyQuiet(page)
  // Runs in every document, so it sees the bare / that the redirect leaves.
  // Whether that document ever had the device in it is kept in sessionStorage,
  // which survives the redirect.
  await page.addInitScript(() => {
    localStorage.setItem('dsi-view', 'plain')
    if (new URLSearchParams(location.search).get('view') === 'plain') return
    new MutationObserver(() => {
      if (document.querySelector('.dsi-device')) sessionStorage.setItem('dsi-drawn', '1')
    }).observe(document, { childList: true, subtree: true })
  })
  await page.goto('/')
  await page.waitForURL('**/?view=plain')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Issac Ip')
  expect(await page.evaluate(() => sessionStorage.getItem('dsi-drawn'))).toBeNull()
})

test('Back from plain view returns to the DSi instead of bouncing to plain again @desktop-only', async ({ page }) => {
  await mockSpotifyQuiet(page)
  await page.goto('/')
  await expect(page.locator('.dsi-device')).toBeVisible()
  await page.evaluate(() => localStorage.setItem('dsi-view', 'plain'))
  // A document load, not a client-side push, so Back has to load / again.
  // Playwright's Chromium has no back-forward cache, which is the case that bounced.
  await page.goto('/?view=plain')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Issac Ip')

  await page.goBack()
  await expect(page.locator('.dsi-device')).toBeVisible()
  expect(new URL(page.url()).search).toBe('')
  expect(await stored(page, 'dsi-view')).toBe('plain')

  // The choice is still remembered: a reload of / is a fresh visit and redirects.
  await page.reload()
  await page.waitForURL('**/?view=plain')
})

test.describe('a remembered plain view keeps the deep link', () => {
  test.beforeEach(async ({ page }) => {
    await mockSpotifyQuiet(page)
    await page.addInitScript(() => localStorage.setItem('dsi-view', 'plain'))
  })

  test('/#projects lands on the Projects section', async ({ page }) => {
    await page.goto('/#projects')
    await page.waitForURL('**/?view=plain#plain-projects')
    await expect(page.getByRole('heading', { name: 'Projects', level: 2 })).toBeInViewport()
  })

  test('an alias lands on its section', async ({ page }) => {
    await page.goto('/#about')
    await page.waitForURL('**/?view=plain#plain-about')
    await expect(page.getByRole('heading', { name: 'About', level: 2 })).toBeInViewport()
  })

  test('a section below Listening stays in view after the list fills in', async ({ page }) => {
    const recentTracks = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'].map(t => track(t))
    await page.route('**/api/spotify/now-playing', async route => {
      await new Promise(r => setTimeout(r, 600))
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ isPlaying: false, recentTracks }),
      })
    })
    await page.goto('/#contact')
    await page.waitForURL('**/?view=plain#plain-contact')
    await expect(page.getByRole('link', { name: 'Eight' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Contact', level: 2 })).toBeInViewport()
  })

  test('every plain section is reachable from its address @desktop-only', async ({ page }) => {
    for (const { hash, plain } of APPS) {
      if (!plain) continue
      await page.goto(`/#${hash}`)
      await page.waitForURL(`**/?view=plain#${plain}`)
      await expect(page.locator(`#${plain}`)).toHaveCount(1)
    }
  })

  test('an unknown hash lands at the top with no hash @desktop-only', async ({ page }) => {
    await page.goto('/#nothing')
    await page.waitForURL('**/?view=plain')
    expect(new URL(page.url()).hash).toBe('')
  })
})

test('Sound effects starts on, turns off and back on, and is remembered @desktop-only', async ({ page }) => {
  await openApp(page, 'System Settings')
  const sfx = page.getByRole('switch', { name: /^Sound effects/ })
  await expect(sfx).toHaveAttribute('aria-checked', 'true')

  await sfx.click()
  await expect(sfx).toHaveAttribute('aria-checked', 'false')
  expect(await stored(page, 'dsi-sfx')).toBe('off')

  await page.reload()
  await openApp(page, 'System Settings')
  await expect(page.getByRole('switch', { name: /^Sound effects/ })).toHaveAttribute('aria-checked', 'false')
  expect(await stored(page, 'dsi-sfx')).toBe('off')

  await page.getByRole('switch', { name: /^Sound effects/ }).click()
  await expect(page.getByRole('switch', { name: /^Sound effects/ })).toHaveAttribute('aria-checked', 'true')
  expect(await stored(page, 'dsi-sfx')).toBeNull()
})
