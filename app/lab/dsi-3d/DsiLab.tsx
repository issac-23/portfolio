'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createChiptune, type Chiptune } from '@/components/dsi/lab/chiptune'
import { createSfx, type Cue } from '@/components/dsi/lab/sfx'
import { CASES, CASE_STORE, type CaseKey } from './caseColors'
import LoadingScreen from './LoadingScreen'
import PowerHint from './PowerHint'

// three, the model and the whole DSi UI load only in the browser, and only on this route. The loading screen below covers the wait.
const DsiScene = dynamic(() => import('./DsiScene'), { ssr: false })

const CREDIT = {
  model: 'https://sketchfab.com/3d-models/dsi-2d03bc1178a54658872030e22ac77c35',
  author: 'https://sketchfab.com/Cleanman00',
  license: 'http://creativecommons.org/licenses/by/4.0/',
}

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
const readMuted = () => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export default function DsiLab() {
  const [lit, setLit] = useState(false)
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
  const litRef = useRef(false)
  const power = useRef<() => void>(() => {})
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
      if (!music.current && litRef.current) {
        const m = createChiptune(mutedRef.current)
        m.start()
        m.stop()
        music.current = m
        clearTimeout(restart)
        restart = setTimeout(() => {
          if (music.current === m && litRef.current) m.start()
        }, RESTORE_START_MS)
      }
      music.current?.unlock()
    }
    for (const g of gestures) document.addEventListener(g, unlock, true)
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
        if (litRef.current) m.start()
        void m.resume()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibility)
      for (const g of gestures) document.removeEventListener(g, unlock, true)
      clearTimeout(restart)
      stop()
      music.current = null
    }
  }, [])

  // Every way of pressing POWER ends here. The first press is the user gesture
  // the browser wants before it will play anything, so it creates the audio,
  // but whether the loop plays is left to the console below.
  const press = useCallback(() => {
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
    power.current()
  }, [cue])

  // The music follows the console, not the press: POWER is ignored while an
  // app launches or returns, and does nothing before the scene has loaded.
  useEffect(() => {
    litRef.current = lit
    if (lit) music.current?.start()
    else music.current?.stop()
  }, [lit])

  const onOpened = useCallback(() => {
    cue('reveal')
    setOpened(true)
  }, [cue])

  const register = useCallback((fn: () => void) => {
    power.current = fn
    // For tests: a press from here on reaches the console.
    const w = window as unknown as { __dsiLab?: Record<string, unknown> }
    w.__dsiLab = { ...w.__dsiLab, powerReady: true }
  }, [])

  const registerSkip = useCallback((fn: () => void) => {
    skipIntro.current = fn
  }, [])
  // The test flag follows the live scene, so a visit after navigating back starts unwired.
  useEffect(
    () => () => {
      const w = window as unknown as { __dsiLab?: Record<string, unknown> }
      if (w.__dsiLab) w.__dsiLab.powerReady = false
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
          <p>
            This browser can&apos;t show the 3D DSi (WebGL is off or unavailable).{' '}
            <Link href="/" className="underline">
              The regular DSi home page
            </Link>{' '}
            has everything in it.
          </p>
        </div>
      ) : webgl ? (
        <DsiScene night={night} prebuild={SHOW_THEME_BUTTON} caseKey={caseKey} onPress={press} register={register} onLit={setLit} lit={lit} onCue={cue} onOpened={onOpened} registerSkip={registerSkip} onProgress={onProgress} onReady={onReady} />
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

          {/* What the model's own buttons do, once there is a lit console to drive. In the mute button's colours, under the mute button: clear of the screen-reader power button's focus box, the screens and the credit line, and it takes no taps. */}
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

      <p className={`pointer-events-none absolute inset-x-0 bottom-2 px-4 text-center text-[10px] leading-snug ${night ? 'text-[#c3ccd2]' : 'text-[#0e4155]'}`}>
        <span className={`pointer-events-auto rounded px-1.5 py-0.5 [box-decoration-break:clone] ${night ? 'bg-[#0b1426]/85' : 'bg-[#f1f9ff]/85'}`}>
          This work is based on &quot;DSi&quot; (<a href={CREDIT.model}>{CREDIT.model}</a>) by Cleanman00 (
          <a href={CREDIT.author}>{CREDIT.author}</a>) licensed under CC-BY-4.0 (
          <a href={CREDIT.license}>{CREDIT.license}</a>)
        </span>
      </p>
    </main>
  )
}
