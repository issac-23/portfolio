// Usage: node scripts/worktree-add.mjs <name> [base]
// Adds ../<repo>-worktrees/<name> on a new branch <name> from origin/<base|main>,
// and links its node_modules to this checkout's, so removing it can't wipe the shared install.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [name, base = 'main'] = process.argv.slice(2)
if (!name) {
  console.error('Usage: node scripts/worktree-add.mjs <name> [base]')
  process.exit(1)
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()

// The main checkout owns the worktrees folder, even when this is run from another worktree.
const main = path.dirname(path.resolve(git('rev-parse', '--git-common-dir')))
const dest = path.join(path.dirname(main), `${path.basename(main)}-worktrees`, name)

const modules = path.join(git('rev-parse', '--show-toplevel'), 'node_modules')
if (!fs.existsSync(modules)) {
  console.error(`No node_modules at ${modules}; install there first.`)
  process.exit(1)
}
const target = fs.realpathSync(modules)

git('fetch', 'origin', base)
git('worktree', 'add', '-b', name, dest, `origin/${base}`)
fs.symlinkSync(target, path.join(dest, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
console.log(`Added ${dest} (branch ${name}, from origin/${base}); node_modules -> ${target}`)
