import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { INITIAL, bootScript, move, type ConsoleEnv, type ConsoleState, type Phase, type Trigger } from '../components/dsi/console'

const ENV: ConsoleEnv = { replaysBoot: () => true }
const ID = 5

/** A console in `phase`, with the rail and selection off their defaults so a reset shows. */
const at = (phase: Phase): ConsoleState => ({
  phase,
  app: phase === 'launching' || phase === 'app' || phase === 'returning' ? 'profile' : null,
  sel: 2,
  rail: 1,
  refocus: false,
  moveId: ID,
})

const TRIGGERS = {
  arriveBooting: { type: 'arrive', booting: true },
  arrivePlain: { type: 'arrive', booting: false },
  power: { type: 'power' },
  bootDone: { type: 'bootDone' },
  launch: { type: 'launch', app: 'projects', icon: {} as HTMLElement },
  launched: { type: 'launched', moveId: ID },
  launchedStale: { type: 'launched', moveId: ID - 1 },
  launchFailed: { type: 'launchFailed', moveId: ID },
  launchFailedStale: { type: 'launchFailed', moveId: ID - 1 },
  back: { type: 'back' },
  returned: { type: 'returned', moveId: ID },
  returnedStale: { type: 'returned', moveId: ID - 1 },
  returnFailed: { type: 'returnFailed', moveId: ID },
  returnFailedStale: { type: 'returnFailed', moveId: ID - 1 },
  hash: { type: 'hash', app: 'projects', slot: 1 },
  hashNone: { type: 'hash', app: null, slot: 0 },
  select: { type: 'select', index: 3 },
  railTo: { type: 'railTo', index: 4 },
} satisfies Record<string, Trigger>

type Name = keyof typeof TRIGGERS

const off = { ...INITIAL, phase: 'off', moveId: ID } as const
const opened = { phase: 'app', app: 'projects', sel: 0, rail: 1, refocus: false, moveId: ID } as const

/** Every trigger each phase takes, and where it lands. Anything missing is ignored. */
const TAKES: Record<Phase, Partial<Record<Name, ConsoleState>>> = {
  off: {
    power: { ...INITIAL, phase: 'booting', moveId: ID },
  },
  booting: {
    bootDone: { ...at('booting'), phase: 'menu' },
    power: off,
    hash: opened,
  },
  menu: {
    arriveBooting: { ...at('menu'), phase: 'booting' },
    power: off,
    launch: { ...at('menu'), phase: 'launching', app: 'projects', moveId: ID + 1 },
    hash: opened,
    railTo: { ...at('menu'), rail: 4 },
  },
  launching: {
    launched: { ...at('launching'), phase: 'app', sel: 0 },
    launchFailed: { ...at('launching'), phase: 'menu', app: null },
  },
  app: {
    back: { ...at('app'), phase: 'returning', moveId: ID + 1 },
    power: off,
    hash: opened,
    select: { ...at('app'), sel: 3 },
  },
  returning: {
    returned: { ...at('returning'), phase: 'menu', app: null, sel: 0, refocus: true },
    returnFailed: { ...at('returning'), phase: 'app' },
    select: { ...at('returning'), sel: 3 },
  },
}

describe('move', () => {
  for (const [phase, takes] of Object.entries(TAKES) as [Phase, (typeof TAKES)[Phase]][]) {
    describe(phase, () => {
      for (const name of Object.keys(TRIGGERS) as Name[]) {
        const want = takes[name]
        test(want ? `takes ${name}` : `ignores ${name}`, () => {
          assert.deepEqual(move(at(phase), TRIGGERS[name], ENV), want ?? null)
        })
      }
    })
  }

  test('switching on with less motion chosen skips the boot', () => {
    assert.deepEqual(move(at('off'), TRIGGERS.power, { replaysBoot: () => false }), { ...INITIAL, phase: 'menu', moveId: ID })
  })

  // The rail asks before it slides and moves only if the answer is yes, so a
  // move to where it already is has to count as taken.
  test('the rail moving to where it already is is taken and changes nothing', () => {
    const s = at('menu')
    assert.equal(move(s, { type: 'railTo', index: s.rail }, ENV), s)
  })

  test('the way back from an app lands on the slot the rail was moved to', () => {
    const steps: Trigger[] = [
      TRIGGERS.railTo,
      TRIGGERS.launch,
      { type: 'launched', moveId: ID + 1 },
      TRIGGERS.back,
      { type: 'returned', moveId: ID + 2 },
    ]
    const end = steps.reduce<ConsoleState>((s, t) => {
      const next = move(s, t, ENV)
      assert.ok(next, `${s.phase} took ${t.type}`)
      return next
    }, at('menu'))
    assert.deepEqual(end, { ...at('menu'), sel: 0, rail: 4, refocus: true, moveId: ID + 2 })
  })
})

describe('bootScript (rule a)', () => {
  /** Runs the pre-paint script against a stand-in page and says whether it started the boot. */
  const boots = ({ booted = false, reduce = false, search = '', hash = '' } = {}) => {
    const dataset: Record<string, string> = reduce ? { motion: 'reduce' } : {}
    const page = {
      document: { documentElement: { dataset } },
      sessionStorage: { getItem: (k: string) => (booted && k === 'dsi-booted' ? '1' : null) },
      location: { search, hash },
    }
    new Function('document', 'sessionStorage', 'location', bootScript(['projects', 'work']))(page.document, page.sessionStorage, page.location)
    return 'boot' in dataset
  }

  test('boots a first visit', () => assert.equal(boots(), true))
  test('not twice in one visit', () => assert.equal(boots({ booted: true }), false))
  test('not with less motion chosen', () => assert.equal(boots({ reduce: true }), false))
  test('not in plain view', () => assert.equal(boots({ search: '?view=plain' }), false))
  test('not on a link to an app or one of its aliases', () => {
    assert.equal(boots({ hash: '#projects' }), false)
    assert.equal(boots({ hash: '#work' }), false)
  })
  test('still boots on a stray anchor', () => assert.equal(boots({ hash: '#top' }), true))
})
