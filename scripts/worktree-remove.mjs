// Usage: node scripts/worktree-remove.mjs <name-or-path> [--delete-branch]
// Unlinks a linked node_modules (never recursing into it), then runs a plain `git worktree remove`.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const deleteBranch = args.includes('--delete-branch')
const [arg] = args.filter((a) => !a.startsWith('--'))
if (!arg) {
  console.error('Usage: node scripts/worktree-remove.mjs <name-or-path> [--delete-branch]')
  process.exit(1)
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()
const fail = (msg) => {
  console.error(msg)
  process.exit(1)
}

const main = path.dirname(path.resolve(git('rev-parse', '--git-common-dir')))
const real = (p) => fs.realpathSync(p).toLowerCase()

// A bare name means the sibling worktrees folder, as worktree-add.mjs creates it.
const wt = fs.existsSync(arg) ? path.resolve(arg) : path.join(path.dirname(main), `${path.basename(main)}-worktrees`, arg)
if (!fs.existsSync(wt)) fail(`No such worktree folder: ${wt}`)

if (real(wt) === real(main)) fail('Refusing to remove the main checkout.')

// Parse `git worktree list --porcelain` for the entry at this path (its branch is needed for --delete-branch).
const entry = git('worktree', 'list', '--porcelain')
  .split(/\r?\n\r?\n/)
  .map((block) => Object.fromEntries(block.split(/\r?\n/).map((l) => l.split(/ (.*)/s))))
  .find((e) => e.worktree && real(e.worktree) === real(wt))
if (!entry) fail(`${wt} is not a registered git worktree.`)
const branch = entry.branch?.replace('refs/heads/', '')

const dirty = git('-C', wt, 'status', '--porcelain')
if (dirty) fail(`Refusing: ${wt} has uncommitted changes:\n${dirty}\nCommit, stash or discard them first.`)

// lstat sees a junction as a link; unlink only the link, so the shared install is never touched.
const modules = path.join(wt, 'node_modules')
const isLink = fs.existsSync(modules) && fs.lstatSync(modules).isSymbolicLink()
// A real node_modules here may be the install other worktrees link to; git would delete it with the folder.
if (fs.existsSync(modules) && !isLink) {
  const users = git('worktree', 'list', '--porcelain')
    .split(/\r?\n/)
    .filter((l) => l.startsWith('worktree '))
    .map((l) => path.join(l.slice(9), 'node_modules'))
    .filter((m) => fs.existsSync(m) && real(m) === real(modules) && real(path.dirname(m)) !== real(wt))
  if (users.length) fail(`Refusing: ${modules} is the shared install that ${users.length} other worktree(s) link to.`)
}
if (isLink) {
  // Windows junctions take rmdir; a symlink elsewhere takes unlink (rmdir throws ENOTDIR on it).
  if (process.platform === 'win32') fs.rmdirSync(modules)
  else fs.unlinkSync(modules)
  console.log('Unlinked node_modules (shared install untouched).')
}

git('worktree', 'remove', wt)
console.log(`Removed ${wt}`)

if (deleteBranch) {
  if (!branch) fail('Detached HEAD: no branch to delete.')
  try {
    git('branch', '-d', branch)
    console.log(`Deleted branch ${branch}`)
  } catch {
    console.error(`Kept branch ${branch} (not fully merged; use git branch -D if you are sure).`)
  }
}
