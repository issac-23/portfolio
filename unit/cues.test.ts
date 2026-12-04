import assert from 'node:assert/strict'
import { test } from 'node:test'
import { INITIAL, move, type ConsoleEnv, type ConsoleState, type Phase, type Trigger } from '../components/dsi/console'
import { cuesFor, pressCue } from '../components/dsi/lab/cues'

const BOOTS: ConsoleEnv = { replaysBoot: () => true }
const NO_BOOT: ConsoleEnv = { replaysBoot: () => false }
const at = (phase: Phase): ConsoleState => ({ ...INITIAL, phase, app: phase === 'menu' || phase === 'off' || phase === 'booting' ? null : 'profile', moveId: 3 })

/** The cues for `t` from `s`, through the real move table, or null if the console refuses it. */
function cues(s: ConsoleState, t: Trigger, env = BOOTS) {
  const next = move(s, t, env)
  return next && next !== s ? cuesFor(s, next, t) : null
}

test('switching on with the boot plays the boot chime', () => {
  assert.deepEqual(cues(at('off'), { type: 'power' }), ['boot-chime'])
})

test('arriving into a boot plays the boot chime', () => {
  assert.deepEqual(cues(at('menu'), { type: 'arrive', booting: true }), ['boot-chime'])
})

test('switching on without the boot plays nothing', () => {
  assert.deepEqual(cues(at('off'), { type: 'power' }, NO_BOOT), [])
})

test('off and on again replays the chime', () => {
  const on = move(at('off'), { type: 'power' }, BOOTS)!
  const off = move(on, { type: 'power' }, BOOTS)!
  assert.deepEqual(cuesFor(on, off, { type: 'power' }), [])
  assert.deepEqual(cuesFor(off, move(off, { type: 'power' }, BOOTS)!, { type: 'power' }), ['boot-chime'])
})

test('a launch from the menu plays confirm then whoosh', () => {
  assert.deepEqual(cues(at('menu'), { type: 'launch', app: 'projects', icon: {} as HTMLElement }), ['confirm', 'whoosh'])
})

test('back from an app plays back', () => {
  assert.deepEqual(cues(at('app'), { type: 'back' }), ['back'])
})

test('the other moves are silent', () => {
  const silent: [Phase, Trigger][] = [
    ['booting', { type: 'bootDone' }],
    ['booting', { type: 'power' }],
    ['menu', { type: 'power' }],
    ['app', { type: 'power' }],
    ['menu', { type: 'railTo', index: 2 }],
    ['app', { type: 'select', index: 4 }],
    ['returning', { type: 'select', index: 4 }],
    ['menu', { type: 'hash', app: 'projects', slot: 1 }],
    ['booting', { type: 'hash', app: 'projects', slot: 1 }],
    ['app', { type: 'hash', app: 'resume', slot: 3 }],
    ['launching', { type: 'launched', moveId: 3 }],
    ['launching', { type: 'launchFailed', moveId: 3 }],
    ['returning', { type: 'returned', moveId: 3 }],
    ['returning', { type: 'returnFailed', moveId: 3 }],
  ]
  for (const [phase, t] of silent) assert.deepEqual(cues(at(phase), t), [], `${t.type} in ${phase}`)
})

test('a press plays move when it moved, bump at the end, and nothing when it only pressed', () => {
  assert.equal(pressCue('moved'), 'move')
  assert.equal(pressCue('end'), 'bump')
  assert.equal(pressCue('pressed'), null)
})
