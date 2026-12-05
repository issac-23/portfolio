# Working in this repo

Issac's personal portfolio site, built with Next.js App Router, TypeScript and
Tailwind. The DSi lives at `/`: the 3D one (`components/dsi/lab`) in any browser
with WebGL2, and the 2D one when there is none or the 3D scene fails to load
(`components/dsi/HomeConsole.tsx`). `/lab/dsi-3d` redirects there. The first portfolio that used to be at
`/classic` is retired, and `/classic` redirects to `/`.

`npm run check` runs lint, the e2e and unit type-checks, `test:unit`, then `test:e2e`, and local e2e
runs queue behind each other through a lock in the temp dir, and drop to 2 workers
when the CPU is already busy (set E2E_WORKERS to override). Tests are mostly E2E. A few unit tests in `unit/` (node:test, no
extra dependency) cover the Spotify route and the weekly counts: run them with
`npm run test:unit` (Node 22.18+, no browser or build), type-check with
`npm run typecheck:unit`. The e2e fixture stubs WebGL out, so every spec gets the
2D console unless it sets `webgl: true`. The 3D DSi's `e2e/lab-*.spec.ts` (which do) are skipped there and
in CI, except `lab-smoke`, its own step in every PR's checks; run them with `npm run test:e2e:lab`. Locally on Windows they draw WebGL on the GPU
(ANGLE D3D11); `E2E_SOFTWARE_GL=1` keeps the software renderer CI uses.

Extra worktrees: `npm run worktree:add -- <name>` and `npm run worktree:remove -- <name> [--delete-branch]` keep the shared `node_modules` junction safe (never `git worktree remove --force` it).

Spotify section broken: `node scripts/spotify-auth.mjs --check`; details in
`SPOTIFY_SETUP.md`.

## Agent skills

### Issue tracker

Issues live as GitHub issues on `issac-23/portfolio`, driven through the `gh`
CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and one `docs/adr/` at the repo root, both
created lazily when there is something real to record. See
`docs/agents/domain.md`.
