# Goals

A personal portfolio at issac-ip.com where the home page is a Nintendo DSi menu and each section is an app on its rail.

## Success looks like

- `npm run check` passes (lint, e2e and unit type-checks, unit tests, e2e) before anything lands. [from repo]
- The e2e suite's journeys, colour contrast and axe checks pass at both widths on every PR. [from repo]
- Every visitor gets a working home page: the 3D DSi with WebGL2, the 2D console without it or when the scene fails to load. [from repo]
- The same content is reachable as an ordinary page at `/?view=plain`. [from repo]
- The Spotify section shows now playing and recently played, refreshed every 30 seconds. [from repo]
- Recruiters and visitors can find the projects, profile and contact details quickly. [inferred]

## Subsystems

- DSi console and apps (`components/dsi`): `e2e/dsi-*.spec.ts`, `unit/console.test.ts`.
- 3D DSi lab (`components/dsi/lab`): `lab-smoke` on every PR, all `lab-*` specs weekly and on lab PRs (`lab.yml`).
- Spotify integration (`app/api/spotify`): `unit/route.test.ts`, `unit/week.test.ts`, `now-playing.spec.ts`, the weekly `spotify-health.yml`, `node scripts/spotify-auth.mjs --check`.
- Content data (`data/*.ts`): `content-labels.spec.ts`.
- Accessibility and layout: `dsi-a11y.spec.ts`, `dsi-layout-shift.spec.ts`.
- Build and CI (`checks.yml`): lint, typecheck:unit, test:unit, build, typecheck:e2e, Playwright.

## Not goals

None stated in the docs.

## Decisions (Issac, 2026-12-31)

- Audience: mostly recruiters, so measure the first-impression path: load speed and the page working on a phone.
- `/classic` (the old black site) is retired. AGENTS.md is right; GLOSSARY.md's line saying it is kept is stale and should be fixed.

## Still open

- Performance target: default chosen, Lighthouse performance 90+ on mobile for `/`.
