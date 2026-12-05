import { test as base, expect } from '@playwright/test'

/**
 * Every test fails if the page logs a console error, without each test having
 * to remember to check.
 *
 * The one standing exclusion is Vercel's analytics script, which only exists
 * once the site is deployed, so it always 404s on localhost. A test that
 * provokes an error on purpose lists it in `expectedErrors`, so the
 * exception sits next to the reason for it.
 *
 * The boot screen is skipped unless a test asks for it with `boot: true`.
 * It swallows the first key on purpose, which every other test would trip on.
 *
 * WebGL is off unless a test asks for it with `webgl: true`, so / falls back to
 * the 2D console the home specs are about. The lab project turns it on
 * (playwright.config.ts).
 */
export type Options = { expectedErrors: RegExp[]; boot: boolean; webgl: boolean }

export const test = base.extend<Options & { consoleErrors: string[]; skipBoot: void; noWebGL: void }>({
  expectedErrors: [[], { option: true }],
  boot: [false, { option: true }],
  webgl: [false, { option: true }],
  noWebGL: [
    async ({ context, webgl }, use) => {
      if (!webgl) {
        await context.addInitScript(() => {
          const get = HTMLCanvasElement.prototype.getContext
          HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
            if (/^(webgl2?|experimental-webgl)$/.test(id)) return null
            return (get as (...a: unknown[]) => unknown).call(this, id, ...rest)
          } as typeof get
        })
      }
      await use()
    },
    { auto: true },
  ],
  skipBoot: [
    async ({ page, boot }, use) => {
      if (!boot) await page.addInitScript(() => sessionStorage.setItem('dsi-booted', '1'))
      await use()
    },
    { auto: true },
  ],
  consoleErrors: [
    async ({ page, expectedErrors }, use) => {
      const errors: string[] = []
      page.on('console', m => {
        if (m.type() !== 'error') return
        if (/_vercel\/insights/.test(m.location().url)) return
        if (expectedErrors.some(re => re.test(m.text()))) return
        errors.push(m.text())
      })
      page.on('pageerror', e => {
        if (expectedErrors.some(re => re.test(e.message))) return
        errors.push(e.message)
      })
      await use(errors)
      expect(errors, 'no console errors or uncaught exceptions').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
