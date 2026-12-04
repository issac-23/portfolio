'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useRef, useState } from 'react'
import { INITIAL } from '@/components/dsi/console'
import { createChiptune, type Chiptune } from '@/components/dsi/lab/chiptune'
import { cuesFor } from '@/components/dsi/lab/cues'
import { createSfx, type Cue } from '@/components/dsi/lab/sfx'
import { useConsole, useConsoleValue } from '@/components/dsi/useConsole'
import { CASES, CASE_STORE, type CaseKey } from './caseColors'
import LoadingScreen from './LoadingScreen'
import NoWebGL from './NoWebGL'
import PowerHint from './PowerHint'

// three, the model and the whole DSi UI load only in the browser, and only on this route. The loading screen below covers the wait.
const DsiScene = dynamic(() => import('./DsiScene'), { ssr: false })

// Without WebGL the scene can only show its loading line or a blank canvas.
const hasWebGL = () => {
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2') ?? c.getContext('webgl')
    // Hand the probe's context straight back, so it never competes with the scene's.
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch {
    return false
  }
}

// The lab always opens at night, whatever the site's theme is (it never touches the site's saved theme). The day look and its
// button are kept, hidden, in case the owner wants them back: set this to true to show the button.
const SHOW_THEME_BUTTON = false
const MUTE_KEY = 'dsi-lab-muted'
// After a back/forward restore, how long the first gesture waits before the loop
// starts: long enough for a tap's click (and a POWER press) to land first.
const RESTORE_START_MS = 400
// The lab opens with the console off: POWER is the first thing to press.
const OFF_AT_START = { ...INITIAL, phase: 'off' as const }
const readMuted = () => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export default function DsiLab() {
  // The lab's own console. The scene draws it; the page presses POWER and plays its sounds.
  const c = useConsole(OFF_AT_START)
  const lit = useConsoleValue(c, s => s.phase !== 'off')
  const [muted, setMuted] = useState(false)
  // The lab's own look, night by default; the hidden day/night button flips it, and nothing here touches the site's theme.
  const [night, setNight] = useState(true)
  // The case colour, remembered between visits; read after hydration so the first render matches the server's.
  const [caseKey, setCaseKey] = useState<CaseKey>('black')
  useEffect(() => {
    try {
      const k = localStorage.getItem(CASE_STORE)
      if (CASES.some(c => c.key === k)) setCaseKey(k as CaseKey)
    } catch {
      // Storage blocked: the colour just is not remembered.
    }
  }, [])
  const pickCase = (k: CaseKey) => {
    setCaseKey(k)
    try {
      localStorage.setItem(CASE_STORE, k)
    } catch {
      // Private mode: the choice still applies to this visit.
    }
  }
  // The "Press POWER" pointer is for a visitor who has not turned the console on
  // yet: it waits for the lid to be up, and once they have, it stays gone for
  // the rest of the visit, however often they switch off and on.
  const [opened, setOpened] = useState(false)
  const [everLit, setEverLit] = useState(false)
  useEffect(() => {
    if (lit) setEverLit(true)
  }, [lit])
  // Unknown until the browser has been asked, so the server render matches.
  const [webgl, setWebgl] = useState<boolean | null>(null)
  useEffect(() => setWebgl(hasWebGL()), [])
  // The loading screen's count only ever goes up; `ready` is the scene's first frame.
  const [progress, setProgress] = useState(0)
  const [ready, setReady] = useState(false)
  const onProgress = useCallback((v: number) => setProgress(p => Math.max(p, Math.min(99, Math.round(v)))), [])
  const onReady = useCallback(() => {
    setProgress(100)
    setReady(true)
  }, [])
  const mutedRef = useRef(false)
  const skipIntro = useRef<() => void>(() => {})
  const music = useRef<Chiptune | null>(null)
  const sfx = useRef<ReturnType<typeof createSfx> | null>(null)
  if (!sfx.current) sfx.current = createSfx(() => music.current?.context() ?? null)
  const cue = useCallback((name: Cue) => void sfx.current?.play(name), [])

  // The saved choice is read after hydration, so the first render matches the server's.
  useEffect(() => {
    mutedRef.current = readMuted()
    setMuted(mutedRef.current)
    const w = window as unknown as { __dsiLab?: Record<string, unknown> }
    w.__dsiLab = { ...w.__dsiLab, audioState: () => music.current?.state() ?? null, sfxLog: () => sfx.current?.log() ?? [], musicPlaying: () => music.current?.playing() ?? false, musicLevel: () => music.current?.level() ?? null }
    const stop = () => music.current?.dispose()
    // Drop the disposed music too, so a bfcache restore can't restart it without a
    // gesture; the next POWER press builds a fresh one.
    const onPageHide = () => {
      stop()
      music.current = null
    }
    window.addEventListener('pagehide', onPageHide)
    const isOn = () => c.get().phase !== 'off'
    // If the browser refused the background resume, the console is lit but silent.
    // Any later touch, click or key press is a gesture that can unlock the context
    // (on iOS only touchend counts). A page restored from the back/forward cache
    // comes back lit with its music dropped by pagehide, so that same gesture
    // builds fresh music, silently, and the loop starts a moment later if the
    // console is still on: a tap on POWER switches it off in between, so it is
    // not heard. A key that is not a user activation leaves the context
    // suspended until the next real tap.
    const gestures = ['touchend', 'click', 'keydown'] as const
    let restart: ReturnType<typeof setTimeout> | undefined
    const unlock = () => {
      if (document.visibilityState !== 'visible') return
      if (!music.current && isOn()) {
        const m = createChiptune(mutedRef.current)
        m.start()
        m.stop()
        music.current = m
        clearTimeout(restart)
        restart = setTimeout(() => {
          if (music.current === m && isOn()) m.start()
        }, RESTORE_START_MS)
      }
      music.current?.unlock()
    }
    // window, not document: the boot's key skip sits on window in capture and
    // swallows the key, so a document listener never sees a key pressed mid-boot.
    for (const g of gestures) window.addEventListener(g, unlock, true)
    // A hidden page (screen off, another app in front) plays nothing. Coming back
    // restarts the music only if the console is still on; a muted choice stays
    // muted because the music's gain, not this handler, carries it.
    const onVisibility = () => {
      const m = music.current
      if (!m) return
      if (document.visibilityState === 'hidden') {
        m.stop()
        void m.suspend()
      } else {
        // Restart the loop now rather than after resume() settles: a browser that
        // holds the context until the next tap would otherwise leave it off for good.
        if (isOn()) m.start()
        void m.resume()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibility)
      for (const g of gestures) window.removeEventListener(g, unlock, true)
      clearTimeout(restart)
      stop()
      music.current = null
    }
  }, [c])

  // Every way of pressing POWER ends here. The first press is the user gesture
  // the browser wants before it will play anything, so it creates the audio,
  // but whether the loop plays is left to the console below. Without WebGL
  // there is no console to show, so POWER does nothing.
  const press = useCallback(() => {
    if (!webgl) return
    if (!music.current) {
      music.current = createChiptune(mutedRef.current)
      music.current.start()
      music.current.stop()
    }
    // A press during the opening ends it first, so the console never comes on shut and facing away.
    skipIntro.current()
    // After a background stay the browser may have left the context suspended;
    // this press is the gesture that lets it run again, so resume right here.
    music.current.unlock()
    cue('power')
    c.send({ type: 'power' })
  }, [cue, c, webgl])

  // The music follows the console, not the press: POWER is ignored while an
  // app launches or returns. A press before the scene has loaded switches the
  // console on, and the scene skips its opening when it arrives.
  useEffect(() => {
    if (lit) music.current?.start()
    else music.current?.stop()
  }, [lit])

  const onOpened = useCallback(() => {
    cue('reveal')
    setOpened(true)
  }, [cue])

  // Each move's sounds, as the console makes it.
  useEffect(() => c.onMove((prev, next, t) => cuesFor(prev, next, t).forEach(cue)), [c, cue])
  // The arrow keys' sounds, read off what the rail and the lists already do.
  // shortcut: guessed from the DOM 60 ms after the key, since a press past a
  // list's end is no console move; make bumps moves to retire this.
  useEffect(() => {
    // The list the arrow keys move is the one whose items carry data-idx
    // (useListNav's contract), on whichever screen it is; the top screen's own
    // aria-current marks are not that list. Items can be images with no text,
    // so the position is what is compared.
    const current = () => document.querySelector('.dsi-screen [data-idx][aria-current="true"]')?.getAttribute('data-idx') ?? null
    const onKey = (e: KeyboardEvent) => {
      if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key) || e.metaKey || e.ctrlKey || e.altKey) return
      const p = c.get().phase
      if (p === 'menu' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) cue('move')
      else if (p === 'app') {
        // A list item stayed current: pressed past the end.
        const before = current()
        if (before === null) return
        setTimeout(() => cue(current() === before ? 'bump' : 'move'), 60)
      }
    }
    // Capture phase, so `before` is read ahead of the list's own key handler.
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [c, cue])

  const registerSkip = useCallback((fn: () => void) => {
    skipIntro.current = fn
  }, [])
  // The test hooks follow the live scene, so a visit after navigating back starts unwired, and the old renderer and
  // level are not kept alive by them; the remounted scene sets them again.
  useEffect(
    () => () => {
      const w = window as unknown as { __dsiLab?: Record<string, unknown> }
      w.__dsiLab = {}
    },
    [],
  )

  const toggleMute = () => {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    try {
      localStorage.setItem(MUTE_KEY, next ? '1' : '0')
    } catch {
      // Blocked storage: the choice holds for this visit.
    }
    music.current?.setMuted(next)
  }

  // Enter or Space before anything has focus is the same as pressing POWER.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (lit || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.key === 'Enter' || e.key === ' ') && document.activeElement === document.body) {
        e.preventDefault()
        press()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lit, press])

  return (
    <main
      data-look={night ? 'night' : 'day'}
      className="dsi-lab relative h-[100svh] w-full overflow-hidden"
      style={{ background: night ? '#0d1830' : 'linear-gradient(180deg, #a9cbee 0%, #bad6f2 35%, #cbe1f4 65%, #dcebf4 100%)' }}
    >
      {/* Started from the HTML, so the model downloads alongside the scene's code instead of after it (three's loader picks this response up). Low priority, so on a slow line it does not hold up that code. */}
      <link rel="preload" href="/models/dsi.glb" as="fetch" crossOrigin="anonymous" fetchPriority="low" />
      {webgl === false ? (
        <div className={`absolute inset-0 grid place-items-center px-6 text-center text-sm ${night ? 'text-[#c3ccd2]' : 'text-[#0e4155]'}`}>
          <NoWebGL />
        </div>
      ) : webgl ? (
        <DsiScene night={night} prebuild={SHOW_THEME_BUTTON} caseKey={caseKey} console={c} onPress={press} onOpened={onOpened} registerSkip={registerSkip} onProgress={onProgress} onReady={onReady} />
      ) : null}
      {webgl !== false && <LoadingScreen value={progress} done={ready} />}

      {webgl !== false && (
        <>
          {/* The keyboard and screen reader way to press the model's POWER button. */}
          <button
            type="button"
            onClick={press}
            aria-label={lit ? 'Power off' : 'Power on'}
            className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-[#0e4155] focus:px-3 focus:py-1.5 focus:text-sm focus:text-white"
          >
            {lit ? 'Power off' : 'Power on'}
          </button>

          {opened && !lit && !everLit && <PowerHint />}

          {/* What the model's own buttons do, once there is a lit console to drive. In the mute button's colours, under the mute button: clear of the screen-reader power button's focus box and the screens, and it takes no taps. */}
          {lit && (
            <p
              data-testid="button-hint"
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-12 z-40 rounded-2xl bg-[#0e4155]/85 px-3 py-1.5 text-right text-xs leading-snug text-white"
            >
              <span className="block">✚ move · A open · B back</span>
              <span className="hidden [@media(hover:hover)]:block">Keys: arrows move · Enter open · Esc back</span>
            </p>
          )}

          <div className="absolute right-3 top-3 z-50 flex gap-2">
            {SHOW_THEME_BUTTON && (
              <button
                type="button"
                onClick={() => setNight(n => !n)}
                aria-label={night ? 'Switch to day' : 'Switch to night'}
                data-testid="theme-toggle"
                className="rounded-full bg-[#0e4155]/85 px-3 py-1.5 text-xs text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e4155]"
              >
                <svg aria-hidden="true" viewBox="0 0 16 16" className="mr-1 inline-block h-3 w-3 align-[-1px]" fill="currentColor">
                  {night ? (
                    <path d="M8 3.2a1 1 0 0 1-1-1V1a1 1 0 1 1 2 0v1.2a1 1 0 0 1-1 1Zm0 9.6a1 1 0 0 1 1 1V15a1 1 0 1 1-2 0v-1.2a1 1 0 0 1 1-1ZM3.2 8a1 1 0 0 1-1 1H1a1 1 0 1 1 0-2h1.2a1 1 0 0 1 1 1Zm9.6 0a1 1 0 0 1 1-1H15a1 1 0 1 1 0 2h-1.2a1 1 0 0 1-1-1ZM8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />
                  ) : (
                    <path d="M6.2 1.3A6.8 6.8 0 1 0 14.7 9.8 5.4 5.4 0 0 1 6.2 1.3Z" />
                  )}
                </svg>
                {night ? 'Day' : 'Night'}
              </button>
            )}
            <div role="group" aria-label="Case colour" className="flex items-center gap-1.5 rounded-full bg-[#0e4155]/85 px-2.5 py-1.5">
              {CASES.map(c => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => pickCase(c.key)}
                  aria-label={`Case colour: ${c.label}`}
                  aria-pressed={caseKey === c.key}
                  data-testid={`case-${c.key}`}
                  className={`h-4 w-4 rounded-full border border-white/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${caseKey === c.key ? 'ring-2 ring-white ring-offset-1 ring-offset-[#0e4155]' : ''}`}
                  style={{ background: c.swatch }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={toggleMute}
              aria-pressed={muted}
              aria-label={muted ? 'Unmute music' : 'Mute music'}
              className="rounded-full bg-[#0e4155]/85 px-3 py-1.5 text-xs text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e4155]"
            >
              {muted ? 'Music off' : 'Music on'}
            </button>
          </div>
        </>
      )}
    </main>
  )
}
