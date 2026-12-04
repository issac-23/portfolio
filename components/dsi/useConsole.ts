'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import {
  BOOTED_KEY,
  BOOT_DATASET,
  INITIAL,
  move,
  type ConsoleEnv,
  type ConsoleState,
  type Trigger,
} from './console'
import { appFromHash, writeHash } from './deepLink'
import { createInput, type Button, type ButtonHandler, type Report } from './input'
import { playLaunch, playReturn } from './launch'
import { getMotion, lessMotion } from './prefs'
import { railIndex } from './apps'

// Rules b and c from console.ts. They read different settings on purpose.
const replaysBoot = () => getMotion() !== 'reduce'
const animates = () => !lessMotion()

const ENV: ConsoleEnv = { replaysBoot }

/**
 * Arms the listeners that end the boot screen: when its fade finishes, or
 * straight away on any key or tap, so nobody has to sit through it. A key that
 * skips it is swallowed, rather than also moving the rail behind it, except
 * browser shortcuts (Ctrl/Cmd/Alt chords, F-keys), which still work. A tap
 * only ends the boot: its click still fires, so a tap on Resume or POWER
 * during the boot follows it.
 *
 * `end` takes the boot off screen and tells the console it is over. `stop`
 * does the same without telling it, for when the console already knows.
 */
function armBoot(onEnd: () => void) {
  const root = document.documentElement

  const stop = () => {
    delete root.dataset[BOOT_DATASET]
    window.removeEventListener('keydown', skipKey, true)
    window.removeEventListener('pointerdown', skip, true)
    document.removeEventListener('animationend', onAnim)
    clearTimeout(safety)
  }
  const end = () => {
    stop()
    onEnd()
  }
  const skip = (e: Event) => {
    e.preventDefault()
    e.stopImmediatePropagation()
    end()
  }
  const skipKey = (e: KeyboardEvent) => {
    // Reload and the address bar have to keep working, so shortcuts pass
    // through untouched. They still end the boot.
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d{1,2}$/.test(e.key)) end()
    else skip(e)
  }
  const onAnim = (e: AnimationEvent) => {
    if (e.animationName === 'dsi-boot-out') end()
  }
  // If the animation never reports, for whatever reason, it still ends.
  const safety = setTimeout(end, 3000)

  window.addEventListener('keydown', skipKey, true)
  window.addEventListener('pointerdown', skip, true)
  document.addEventListener('animationend', onAnim)
  return { stop, end }
}

/**
 * The console as a small store: the state lives here, outside React, so a
 * trigger always sees the current state rather than the one from the last
 * render. That is what makes a second press during a transition ignorable.
 *
 * Each accepted move commits the new state first and only then runs its
 * effects, and nothing here touches the state after the effects. Under less
 * motion the launch and return swap synchronously, which sends the next
 * trigger from inside the first one's effects.
 */
function createConsole(env: ConsoleEnv, initial: ConsoleState) {
  let state = initial
  let boot: ReturnType<typeof armBoot> | null = null
  const listeners = new Set<() => void>()
  const moves = new Set<MoveListener>()
  const input = createInput()

  const endBoot = () => {
    boot?.stop()
    boot = null
  }

  // Marks the visit as booted as soon as the boot starts, so a reload or a
  // trip back from plain view goes straight to the menu.
  const beginBoot = (arrived: boolean) => {
    // Going from display: none back to grid is what restarts its animations.
    // On arrival the layout's script has set it already.
    document.documentElement.dataset[BOOT_DATASET] = ''
    try {
      sessionStorage.setItem(BOOTED_KEY, '1')
    } catch {
      // Storage blocked: it just boots again next time.
    }
    boot = armBoot(() => send({ type: 'bootDone' }))
    if (!arrived) return
    // The fade is pure CSS and runs from first paint, so on a slow device it can
    // finish before hydration. Its animationend has gone by, so end it here
    // rather than leave an invisible boot swallowing input until the timer.
    const fade = document
      .getAnimations()
      .find(a => (a as CSSAnimation).animationName === 'dsi-boot-out')
    if (fade?.playState === 'finished') boot.end()
  }

  const run = (prev: ConsoleState, next: ConsoleState, t: Trigger) => {
    if (prev.phase === 'booting' && next.phase !== 'booting') endBoot()

    switch (t.type) {
      case 'arrive':
        if (next.phase === 'booting') beginBoot(true)
        break
      case 'power':
        writeHash(null)
        if (next.phase === 'booting') beginBoot(false)
        break
      case 'launch': {
        const { moveId } = next
        // Busy only until the swap. The white fading off afterwards is just
        // paint, and holding input through it dropped a quick Escape or Enter.
        playLaunch(t.icon, () => flushSync(() => send({ type: 'launched', moveId })), animates()).catch(() => {
          // Failed before reaching the swap: let the next press through.
          send({ type: 'launchFailed', moveId })
        })
        break
      }
      case 'launched':
        writeHash(next.app)
        break
      case 'back': {
        const { moveId } = next
        const from = document.querySelector('.dsi-device') ?? document.body
        playReturn(from, () => flushSync(() => send({ type: 'returned', moveId })), animates()).catch(() => {
          send({ type: 'returnFailed', moveId })
        })
        break
      }
      case 'returned':
        writeHash(null)
        break
    }
  }

  // Whether the console took the trigger, so a caller can ask before it
  // animates. A move that changes nothing still counts as taken.
  function send(t: Trigger): boolean {
    const next = move(state, t, env)
    if (!next) return false
    if (next === state) return true
    const prev = state
    state = next
    listeners.forEach(l => l())
    // Ahead of the effects: under less motion they send the next move from
    // inside this one, and its listeners must not hear it first.
    moves.forEach(l => l(prev, next, t))
    run(prev, next, t)
    return true
  }

  return {
    get: () => state,
    subscribe: (l: () => void) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    /** Hears each move that changed the state, with the trigger that made it. */
    onMove: (l: MoveListener) => {
      moves.add(l)
      return () => {
        moves.delete(l)
      }
    },
    send,
    /**
     * The console's A, B and D-pad: the keys and the 3D model's buttons both
     * press here, and the screen that is up answers. See input.ts.
     */
    press: (b: Button): Report | null => {
      // Ends the boot, the way any key or tap does, rather than reaching the menu behind it.
      if (boot) {
        boot.end()
        return 'pressed'
      }
      return input.press(b)
    },
    /** For a screen: answers presses until the returned function is called. */
    handle: input.handle,
    /** Hears each press a screen took, with what it reported. */
    onInput: input.onInput,
    // Ends a boot still running when the page goes away.
    stop: () => boot?.end(),
  }
}

type MoveListener = (prev: ConsoleState, next: ConsoleState, t: Trigger) => void

/** One console: its state, the one function every trigger goes through, and ways to listen. */
export type Console = ReturnType<typeof createConsole>

/**
 * The console for the page, made once by whoever hosts it, which hands it to
 * DsiMenu and can drive and listen to the same one. Also feeds it the two
 * things that come from outside, the page arriving and the address changing.
 */
export function useConsole(initial: ConsoleState = INITIAL): Console {
  const ref = useRef<Console>()
  if (!ref.current) ref.current = createConsole(ENV, initial)
  const c = ref.current

  useEffect(() => {
    c.send({ type: 'arrive', booting: BOOT_DATASET in document.documentElement.dataset })

    // Arriving on, or switching to, an app's address opens it straight away:
    // the link was the click, so there is nothing to animate from.
    const go = () => {
      const app = appFromHash(location.hash)
      c.send({ type: 'hash', app, slot: app ? railIndex(app) : 0 })
    }
    go()
    window.addEventListener('hashchange', go)
    return () => {
      window.removeEventListener('hashchange', go)
      c.stop()
    }
  }, [c])

  return c
}

const ConsoleContext = createContext<Console | null>(null)

/** Hands the screens DsiMenu draws the console they are on. */
export const ConsoleProvider = ConsoleContext.Provider

/**
 * Answers the console's buttons for as long as the calling screen is mounted,
 * and returns the press that its own keys go through too, so a key and a tap
 * on the 3D model reach the same handler and report the same way.
 */
export function useButtons(handler: ButtonHandler): (b: Button) => Report | null {
  const c = useContext(ConsoleContext)
  const latest = useRef(handler)
  latest.current = handler
  useEffect(() => c?.handle(b => latest.current(b)), [c])
  // Outside a console the keys still work, straight to the handler.
  const direct = useCallback((b: Button) => latest.current(b), [])
  return c?.press ?? direct
}

/**
 * What `pick` reads off the console, re-rendering only when that changes. Pick
 * a primitive or the state itself: a new object each time would never settle.
 */
export function useConsoleValue<T>(c: Console, pick: (s: ConsoleState) => T): T {
  const read = () => pick(c.get())
  return useSyncExternalStore(c.subscribe, read, read)
}
