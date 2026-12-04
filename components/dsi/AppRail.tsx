'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { DsiApp } from './apps'

const COPIES = 3
const SETTLE_MS = 320

const mod = (n: number, m: number) => ((n % m) + m) % m

interface AppRailProps {
  apps: readonly DsiApp[]
  /** Reports the selected app's index into `apps`, not the slot index. */
  onChange?: (index: number) => void
  /** Index into `apps` to start on, so coming back from an app lands where it left. */
  initial?: number
  /** Take focus on mount. Used on the way back from an app, never on first load. */
  autoFocus?: boolean
  /**
   * Starting the selected app, which is a second tap on it, Enter on it, or
   * Enter with nothing focused. Gets the visible icon so the launch can grow
   * out of the one on screen rather than a hidden copy.
   */
  onLaunch?: (index: number, icon: HTMLElement) => void
  /**
   * Whether the console is showing the menu. Keys are ignored while it isn't,
   * so the rail can't move behind a launch or start a second one.
   */
  live?: boolean
}

/**
 * The DSi's software list: one horizontal row that runs off both edges.
 *
 * It holds three copies of the apps so there is always something either side
 * of the selection. `pos` is a slot in that tripled row, and it gets pulled
 * back into the middle copy whenever it wanders out. The copies are
 * identical, so the jump is invisible.
 *
 * Only the middle copy is real to assistive tech and the tab order. The other
 * two are scenery, so a screen reader hears eight apps rather than
 * twenty-four.
 */
export default function AppRail({ apps, onChange, initial = 0, autoFocus, onLaunch, live = true }: AppRailProps) {
  const N = apps.length
  const [pos, setPos] = useState(N + initial)
  const posRef = useRef(N + initial)
  const animate = useRef(false)
  const settle = useRef<ReturnType<typeof setTimeout>>()
  const rail = useRef<HTMLDivElement>(null)
  // Read through a ref so the key listener sees the state committed with the
  // launch, without being torn down and re-added on every phase change.
  const liveRef = useRef(live)
  useLayoutEffect(() => {
    liveRef.current = live
  }, [live])

  const logical = mod(pos, N)

  useEffect(() => {
    onChange?.(logical)
  }, [logical, onChange])

  const centre = (anim: boolean) => {
    const el = rail.current
    const slot = el?.children[posRef.current] as HTMLElement | undefined
    if (!el || !slot) return
    // offsetLeft is measured against the rail, which is position: relative.
    const view = el.parentElement?.clientWidth ?? 0
    // Whole pixels, so the icons and their captions render crisp rather
    // than blurring across a half-pixel boundary.
    const x = Math.round(view / 2 - (slot.offsetLeft + slot.offsetWidth / 2))
    if (!anim) el.style.transition = 'none'
    el.style.transform = `translateX(${x}px)`
    if (!anim) {
      void el.offsetWidth
      el.style.transition = ''
    }
  }

  // First placement snaps; after that, place() says whether to slide.
  useLayoutEffect(() => {
    centre(animate.current)
  }, [pos])

  // Re-centre whenever the viewport itself changes size, not only when the
  // window does. A font swap, a zoom or a layout change upstream can all
  // resize it without a resize event, and the rail would stay centred on
  // the old width. Selecting does not resize the viewport, so this never
  // fires mid-slide.
  useEffect(() => {
    const view = rail.current?.parentElement
    if (!view) return
    const ro = new ResizeObserver(() => centre(false))
    ro.observe(view)
    return () => {
      ro.disconnect()
      clearTimeout(settle.current)
    }
  }, [])

  const place = useCallback((p: number, anim: boolean) => {
    posRef.current = p
    animate.current = anim
    setPos(p)
  }, [])

  const rebase = useCallback(() => {
    const p = posRef.current
    const mid = N + mod(p, N)
    if (mid !== p) flushSync(() => place(mid, false))
  }, [N, place])

  const launch = useCallback(() => {
    const icon = rail.current?.children[posRef.current]?.querySelector<HTMLElement>('.dsi-ico')
    if (icon) onLaunch?.(mod(posRef.current, N), icon)
  }, [N, onLaunch])

  useEffect(() => {
    if (!autoFocus) return
    const node = rail.current?.children[posRef.current] as HTMLElement | undefined
    node?.focus({ preventScroll: true })
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const select = useCallback((target: number) => {
    const delta = target - posRef.current
    // Pull back into the middle copy before moving, not only after. Waiting
    // for the settle timer alone lets a held arrow key, which repeats faster
    // than the timer, walk straight off the end of the rail.
    rebase()
    place(posRef.current + delta, true)
    clearTimeout(settle.current)
    settle.current = setTimeout(rebase, SETTLE_MS)
  }, [place, rebase])

  // Bound to the document, not the rail, so the arrows work from a cold load
  // instead of only once something inside the rail has been focused.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Not while the console is launching, booting or returning: the rail
      // would move behind the animation, or start a second launch.
      if (!liveRef.current) return
      // Enter with nothing focused is START. Enter on a slot arrives as that
      // button's click instead, so it is left alone here.
      if (e.key === 'Enter' && document.activeElement === document.body) {
        e.preventDefault()
        launch()
        return
      }
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (!d || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      e.preventDefault()

      const hadFocus = !!rail.current?.contains(document.activeElement)
      select(posRef.current + d)
      // Focus always goes to the middle copy, which is the one assistive tech
      // can see. The ring is drawn on whichever copy is on screen instead.
      if (hadFocus) {
        const node = rail.current?.children[N + mod(posRef.current, N)] as HTMLElement | undefined
        node?.focus({ preventScroll: true })
      }
    }
    document.addEventListener('keydown', onKey)
    // Marks the moment the rail is placed and its key listener is attached. During the boot screen this is already set, but the boot
    // swallows the first key and ignores a launch, so "the console takes keys" is data-console="menu" on .dsi-device, not this.
    // The e2e suite waits on this rather than inferring readiness from
    // position, so a slow load reads as slow instead of as mis-centred.
    rail.current?.setAttribute('data-ready', '')
    return () => document.removeEventListener('keydown', onKey)
  }, [N, select, launch])

  // The arrow buttons keep focus on themselves, so a screen reader would
  // otherwise never hear what got selected. Keyboard moves already announce
  // through focus, so only the buttons write to the live region.
  const [announce, setAnnounce] = useState('')
  const step = (d: number) => {
    if (!liveRef.current) return
    const app = apps[mod(posRef.current + d, N)]
    select(posRef.current + d)
    setAnnounce(`${app.name}, ${app.publisher}`)
  }

  const current = apps[logical]
  const slots = []
  for (let c = 0; c < COPIES; c++) {
    const real = c === 1
    for (let i = 0; i < N; i++) {
      const app = apps[i]
      const n = c * N + i
      const sel = n === pos
      slots.push(
        <button
          key={n}
          type="button"
          className="dsi-slot"
          data-sel={sel || undefined}
          aria-hidden={real ? undefined : true}
          // Roving tabindex: Tab lands on the selected app, not the first one,
          // and a second Tab leaves the rail rather than walking all eight.
          tabIndex={real && i === logical ? 0 : -1}
          aria-label={real ? app.name : undefined}
          aria-current={real ? i === logical : undefined}
          // Scenery slots must not take focus on click: they are hidden from
          // assistive tech, and a focused hidden element is a dead end.
          onMouseDown={real ? undefined : e => e.preventDefault()}
          // Tapping the selected app starts it; tapping any other selects it.
          // Compared by app, not slot, so Enter on the focused middle copy
          // still launches while the rail is mid-slide on another copy.
          onClick={() => {
            if (i === mod(posRef.current, N)) launch()
            else if (liveRef.current) select(n)
          }}
        >
          <span
            className="dsi-ico"
            style={{ background: `linear-gradient(180deg, ${app.face[0]}, ${app.face[1]})` }}
          >
            <app.Glyph />
          </span>
          <span className="dsi-cap" aria-hidden="true">{sel ? 'START' : app.short}</span>
        </button>,
      )
    }
  }

  return (
    <>
      <div className="dsi-namebox" aria-hidden="true">
        <b>{current.name}</b>
        <span>{current.publisher}</span>
      </div>

      <div className="dsi-viewport">
        <div className="dsi-rail" ref={rail} role="group" aria-label="Applications">
          {slots}
        </div>
      </div>

      <div className="dsi-scroller">
        <button type="button" aria-label="Previous app" onClick={() => step(-1)}>&#9664;</button>
        <span className="dsi-track" aria-hidden="true">
          {apps.map((app, i) => (
            <i key={app.id} data-on={i === logical || undefined} />
          ))}
        </span>
        <button type="button" aria-label="Next app" onClick={() => step(1)}>&#9654;</button>
      </div>

      <p className="sr-only" aria-live="polite">{announce}</p>
    </>
  )
}
