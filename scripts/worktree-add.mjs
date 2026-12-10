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

const top = git('rev-parse', '--show-toplevel')
const modules = path.join(top, 'node_modules')
if (!fs.existsSync(modules)) {
  console.error(`No node_modules at ${modules}; install there first.`)
  process.exit(1)
}
const target = fs.realpathSync(modules)
// A partial install links fine but breaks the new worktree's first build.
const pkg = JSON.parse(fs.readFileSync(path.join(top, 'package.json'), 'utf8'))
const missing = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter(
  (dep) => !fs.existsSync(path.join(target, dep, 'package.json')),
)
if (missing.length) {
  console.error(`The install at ${target} is missing ${missing.join(', ')}; run npm ci there, or run this from a checkout with a full install.`)
  process.exit(1)
}

git('fetch', 'origin', base)
git('worktree', 'add', '-b', name, dest, `origin/${base}`)
fs.symlinkSync(target, path.join(dest, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
console.log(`Added ${dest} (branch ${name}, from origin/${base}); node_modules -> ${target}`)
