# AGENTS.md rule audit

Audited AGENTS.md (no CLAUDE.md in this repo). No git hooks are installed (only `.sample` files), so nothing below runs at commit time.

| Rule | Enforceable by | Exists already? | Suggested check |
|---|---|---|---|
| `npm run check` runs lint, typechecks, unit, e2e | CI parity test | Partly: `checks.yml` runs the same steps by hand, not through `check`, so they can drift | Make CI call `npm run check` plus build, or a script that diffs the `check` steps against the workflow |
| Never `next/font/google` (in .eslintrc, not AGENTS.md) | Lint | Yes, `no-restricted-imports` | None |
| Unit tests use node:test with no extra dependency | Lint | No | `no-restricted-imports` for vitest, jest and mocha |
| Unit tests need Node 22.18+ | `engines` field, `.nvmrc` | No (no `engines`, no `.nvmrc`; CI pins 22 in the workflow) | Add `"engines": {"node": ">=22.18"}` and `.nvmrc` |
| E2E fixture stubs WebGL unless `webgl: true` | Playwright fixture | Yes, `e2e/fixtures.ts` and `webgl-fallback.spec.ts` | None |
| `lab-*` specs skipped in CI except `lab-smoke` | Playwright config and workflows | Yes, `E2E_LAB` and `lab.yml` | None |
| Use `npm run worktree:add/remove`; never `git worktree remove --force` the node_modules junction | Script guard | Partly: the scripts check for a missing install (#224) | Pre-push or wrapper that fails when a worktree's `node_modules` junction target is gone |
| Plain `npx playwright test` skips the e2e lock (from `scripts/e2e.mjs`, not AGENTS.md) | Playwright `globalSetup` | No, by design | None |
| Spotify broken: run `scripts/spotify-auth.mjs --check` | Scheduled check | Yes, `spotify-health.yml` | None |
| `GLOSSARY.md` terms (and its "Avoid" words) | Grep test | No | Test that fails on avoided words (splash, carousel, dock, lite mode) in `components/dsi` identifiers |
| `/classic` is retired and redirects to `/` | e2e | Unknown; not grepped in `e2e/` | One e2e for the redirect |
| Docs pointers (`docs/agents/*.md`, `GLOSSARY.md`) exist | Link check | No | Small script that checks every path named in AGENTS.md exists |

Gap: no pre-commit or pre-push hook runs even lint or typecheck.
