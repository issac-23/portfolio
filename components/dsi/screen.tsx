'use client'

import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { isExternal, newTabProps } from '@/data/links'
import type { Dir } from './input'
import StatusBar from './StatusBar'
import { useButtons } from './useConsole'

/**
 * The two halves every app screen is built from, so seven apps are one
 * layout with different content rather than seven bespoke pages.
 *
 * Top: the status bar, then the app's content. Bottom: a body that scrolls
 * inside the screen, never the page, over an action bar that always ends in
 * Back, the way the DSi kept its buttons along the bottom edge.
 */

export function AppTop({ children }: { children: ReactNode }) {
  return (
    <>
      <StatusBar user="Issac" />
      <div className="dsi-app-top">{children}</div>
    </>
  )
}

export interface Action {
  label: string
  /** Read out in place of the label, when the label alone is ambiguous. */
  name?: string
  href?: string
  /** Opens in a new tab. On by default for links off the site. */
  external?: boolean
  primary?: boolean
  /** Saves the file instead of opening it. */
  download?: boolean
  /**
   * Why the action is unavailable. A greyed button that says why beats a
   * dead link or a button that silently disappears.
   */
  unavailable?: string
  onClick?: () => void
}

function ActionButton({ action: a }: { action: Action }) {
  const cls = `dsi-action${a.primary ? ' dsi-action-go' : ''}`
  if (a.unavailable) {
    return <span className="dsi-action" aria-disabled="true">{a.unavailable}</span>
  }
  if (a.href) {
    const external = a.external ?? isExternal(a.href)
    return (
      <a
        className={cls}
        href={a.href}
        aria-label={a.name}
        download={a.download || undefined}
        {...(external ? newTabProps : {})}
      >
        {a.label}
      </a>
    )
  }
  return (
    <button type="button" className={cls} aria-label={a.name} onClick={a.onClick}>
      {a.label}
    </button>
  )
}

interface AppLowerProps {
  children: ReactNode
  actions?: Action[]
  onBack: () => void
}

export function AppLower({ children, actions = [], onBack }: AppLowerProps) {
  const root = useRef<HTMLDivElement>(null)

  // The rail that had focus is gone once an app opens. A list inside takes
  // focus itself (its effect runs first); anything else lands on the first
  // control here, so the keyboard is never dropped back to the page.
  useEffect(() => {
    if (root.current?.contains(document.activeElement)) return
    root.current?.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus({ preventScroll: true })
  }, [])

  // B backs out from anywhere in the app. A, which only the 3D model's
  // button sends, presses the focused control on this screen, else the list's
  // current item, else the first control: a tap on the model leaves nothing
  // focused, and the keyboard's Enter already clicks whatever has focus.
  const press = useButtons(b => {
    if (b === 'b') {
      onBack()
      return 'pressed'
    }
    const el = root.current
    if (b !== 'a' || !el) return null
    const f = document.activeElement
    const target =
      (f instanceof HTMLElement && el.contains(f) && f.matches(CONTROL) ? f : null) ??
      el.querySelector<HTMLElement>(CURRENT) ??
      el.querySelector<HTMLElement>(`.dsi-app-body :is(${CONTROL})`)
    if (!target) return null
    target.focus({ preventScroll: true })
    target.click()
    return 'pressed'
  })

  // Escape is B.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey) return
      if (press('b')) e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [press])

  return (
    <div className="dsi-lower dsi-app-lower" ref={root}>
      <div className="dsi-app-body">{children}</div>
      <div className="dsi-actions">
        {actions.map(a => <ActionButton key={a.label} action={a} />)}
        <button type="button" className="dsi-action" onClick={onBack}>
          Back
        </button>
      </div>
    </div>
  )
}

const CONTROL = 'button:not([disabled]), a[href]'
// The selected item of a useListNav list: what itemProps marks.
const CURRENT = '[data-idx][aria-current="true"]'

const ARROWS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }

interface ListNavOptions {
  /** Holds the items; each one spreads itemProps(i) so the keys can find it. */
  container: RefObject<HTMLElement>
  count: number
  selected: number
  onSelect: (index: number) => void
  /** More than one turns Left and Right on too, for a grid. */
  cols?: number
}

/**
 * Arrow keys over a list or grid: moves the selection, takes focus with it,
 * and scrolls the item into view inside the screen. Stops at the ends
 * rather than wrapping; these are lists, not the rail.
 *
 * Also lands focus on the selected item when the app opens, so the keyboard
 * carries straight on from the menu without a trip through the tab order.
 *
 * Returns itemProps(i), which every item in the container must spread. It is
 * the whole contract between the list and the hook: data-idx (how the keys
 * find the item), a roving tabindex (only the selected item is in the tab
 * order), the selection marker, and onFocus (focus is selection, so Tab and a
 * click agree with the arrows).
 *
 * The marker is aria-current, not aria-pressed. These items are not toggles:
 * picking one does not switch it on or off, it moves "you are here" within a
 * list. aria-pressed has a screen reader say "toggle button, pressed" and
 * move that to the next item as you arrow; aria-current says "current".
 * aria-selected is the other candidate, but it only means something on
 * option, gridcell and tab roles, and these are plain buttons and links, so
 * using it would mean remaking each list as a listbox. aria-current needs no
 * role, works on buttons and links alike, and CSS styles the one attribute.
 */
export function useListNav({ container, count, selected, onSelect, cols = 1 }: ListNavOptions) {
  const item = (i: number) => container.current?.querySelector<HTMLElement>(`[data-idx="${i}"]`)

  const itemProps = (i: number) => ({
    'data-idx': i,
    tabIndex: i === selected ? 0 : -1,
    'aria-current': i === selected ? ('true' as const) : undefined,
    onFocus: () => onSelect(i),
  })

  // Arrival only, and when the list first has something to focus: a list
  // that fills in late (the resume's pages) still gets it, unless the user
  // has pressed a key or clicked since it opened, and so already moved on.
  // Afterwards focus moves with the user.
  const arrived = useRef(false)
  const opened = useRef(false)
  const moved = useRef(false)
  useEffect(() => {
    // From the next tick: the key or click that opened the app may still be on its way up to window.
    const stop = new AbortController()
    const mark = () => {
      moved.current = true
    }
    const id = setTimeout(() => {
      for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, mark, { once: true, signal: stop.signal })
    })
    return () => {
      clearTimeout(id)
      stop.abort()
    }
  }, [])
  useEffect(() => {
    const late = opened.current
    opened.current = true
    if (!count || arrived.current) return
    arrived.current = true
    if (!late || !moved.current) item(selected)?.focus({ preventScroll: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count > 0])

  // The D-pad, from the arrow keys below or the 3D model's: reports a move,
  // or a press past the end.
  const press = useButtons(b => {
    // An empty list leaves the arrow keys alone, so the screen can scroll.
    if (!count) return null
    const step =
      b === 'down' ? cols
      : b === 'up' ? -cols
      : cols > 1 && b === 'right' ? 1
      : cols > 1 && b === 'left' ? -1
      : 0
    if (!step) return null
    const next = selected + step
    if (next < 0 || next >= count) return 'end'
    onSelect(next)
    const el = item(next)
    el?.focus({ preventScroll: true })
    el?.scrollIntoView({ block: 'nearest' })
    return 'moved'
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const b = ARROWS[e.key]
      if (!b || e.metaKey || e.ctrlKey || e.altKey) return
      if (press(b)) e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [press])

  return { itemProps }
}
