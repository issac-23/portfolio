import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { expectSettledOn, openMenu } from './helpers/dsi'

/**
 * Starting an app from the rail, and the first app that opens: Projects, the
 * game card select. Card titles are the ones in data/projects.ts.
 */

const CARDS = ['DCF Calculator', 'tally', 'Earnings Tracker', 'tend', 'drift', 'Personal site']
/** The site's own card stays last. */
const LAST = CARDS.length - 1

const cards = (page: Page) => page.getByRole('list', { name: 'Game cards' }).getByRole('button')

/**
 * Records what the launch draws while it runs, so a test can assert on an
 * animation that is over by the time anything else could look.
 */
async function watchEffects(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __fx: { maxIcons: number[]; added: number } }
    w.__fx = { maxIcons: [0, 0], added: 0 }
    new MutationObserver(records => {
      const layers = [...document.querySelectorAll('.dsi-fx')]
      for (const r of records) if (layers.includes(r.target as Element)) w.__fx.added += r.addedNodes.length
      layers.forEach((l, i) => {
        w.__fx.maxIcons[i] = Math.max(w.__fx.maxIcons[i] ?? 0, l.querySelectorAll('.dsi-fx-icon').length)
      })
    }).observe(document, { childList: true, subtree: true })
  })
}

const effects = (page: Page) =>
  page.evaluate(() => (window as unknown as { __fx: { maxIcons: number[]; added: number } }).__fx)

/** The rail's two screens' effects layers hold nothing once a transition ends. */
async function expectNoLeftovers(page: Page) {
  await expect
    .poll(() => page.evaluate(() => [...document.querySelectorAll('.dsi-fx')].map(l => l.childElementCount)))
    .toEqual([0, 0])
}

async function launchProjects(page: Page) {
  await openMenu(page)
  await page.keyboard.press('ArrowRight')
  await expectSettledOn(page, 'Projects')
  await page.keyboard.press('Enter')
  await expect(cards(page)).toHaveCount(CARDS.length)
  await expectNoLeftovers(page)
}

test('Enter with nothing focused starts the selected app', async ({ page }) => {
  await launchProjects(page)
  await expect(page.getByRole('heading', { level: 2, name: CARDS[0] })).toBeVisible()
  await expect(cards(page).first()).toBeFocused()
  await expect(cards(page).first()).toHaveAttribute('aria-current', 'true')
})

test('tapping another app selects it, tapping the selected one starts it', async ({ page }) => {
  await openMenu(page)
  const projects = page.getByRole('button', { name: 'Projects', exact: true })
  await projects.click()
  await expectSettledOn(page, 'Projects')
  await expect(cards(page)).toHaveCount(0)

  await projects.click()
  await expect(cards(page)).toHaveCount(CARDS.length)
})

test('the launch grows over both screens at once and leaves nothing behind', async ({ page }) => {
  await watchEffects(page)
  await launchProjects(page)
  const fx = await effects(page)
  expect(fx.maxIcons, 'an icon copy was drawn on each screen').toEqual([1, 1])
})

test('reduced motion swaps straight to the app with no effects', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await watchEffects(page)
  await launchProjects(page)
  expect((await effects(page)).added).toBe(0)
})

test('up and down move through the cards and the top screen follows @desktop-only', async ({ page }) => {
  await launchProjects(page)
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('heading', { level: 2, name: CARDS[1] })).toBeVisible()
  await expect(cards(page).nth(1)).toBeFocused()
  await expect(cards(page).nth(1)).toHaveAttribute('aria-current', 'true')

  // Stops at the ends rather than wrapping; it is a list, not the rail.
  for (let i = 1; i < LAST; i++) await page.keyboard.press('ArrowDown')
  await expect(cards(page).nth(LAST)).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(cards(page).nth(LAST)).toHaveAttribute('aria-current', 'true')
  for (let i = 0; i < LAST; i++) await page.keyboard.press('ArrowUp')
  await expect(page.getByRole('heading', { level: 2, name: CARDS[0] })).toBeVisible()
})

test('the site itself is listed, with a link to it @desktop-only', async ({ page }) => {
  await launchProjects(page)
  await cards(page).nth(LAST).click()
  await expect(cards(page).nth(LAST)).toContainText(CARDS[LAST])
  await expect(page.getByRole('link', { name: `Open ${CARDS[LAST]} (new tab)` })).toHaveAttribute('href', 'https://www.issac-ip.com')
})

test('Open and GitHub point at the selected card, in a new tab @desktop-only', async ({ page }) => {
  await launchProjects(page)
  const open = page.getByRole('link', { name: `Open ${CARDS[0]} (new tab)` })
  await expect(open).toHaveAttribute('href', 'https://dcf-calculator-issac.streamlit.app')
  await expect(open).toHaveAttribute('target', '_blank')
  await expect(page.getByRole('link', { name: `${CARDS[0]} on GitHub (new tab)` })).toHaveAttribute(
    'href',
    'https://github.com/issac-23/dcf-calculator',
  )

  await cards(page).nth(1).click()
  await expect(page.getByRole('link', { name: `Open ${CARDS[1]} (new tab)` })).toHaveAttribute(
    'href',
    'https://tally-issac.vercel.app/',
  )
  await expect(page.getByRole('link', { name: `${CARDS[1]} on GitHub (new tab)` })).toHaveAttribute(
    'href',
    'https://github.com/issac-23/tally',
  )

  await cards(page).nth(LAST).click()
  await expect(page.getByRole('link', { name: `Open ${CARDS[LAST]} (new tab)` })).toHaveAttribute(
    'href',
    'https://www.issac-ip.com',
  )
  await expect(page.getByRole('link', { name: `${CARDS[LAST]} on GitHub (new tab)` })).toHaveAttribute(
    'href',
    'https://github.com/issac-23/portfolio',
  )
})

test('the list scrolls inside the lower screen, never the page', async ({ page }) => {
  await launchProjects(page)
  // Make the cards tall enough to overflow on every screen size.
  // 160px each stopped overflowing once the screens grew to take the
  // window's height: at 1280x900 the body is 342px tall.
  await page.addStyleTag({ content: '.dsi-card { min-height: 260px; }' })
  const list = page.getByRole('list', { name: 'Game cards' })
  // The first card, not the list: the list's centre sits below the visible screen.
  await cards(page).first().hover()
  await page.mouse.wheel(0, 300)

  // The screen's body is what scrolls, not the list inside it.
  await expect.poll(() => list.evaluate(el => el.closest('.dsi-app-body')!.scrollTop)).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

// Escape from Projects is covered by dsi-apps, which runs it for every app.
test('the Back button returns home with the rail still centred on Projects', async ({ page }) => {
  await launchProjects(page)
  await page.getByRole('button', { name: 'Back' }).click()

  await expectSettledOn(page, 'Projects')
  await expect(page.getByRole('button', { name: 'Projects', exact: true })).toBeFocused()
  await expectNoLeftovers(page)
})
