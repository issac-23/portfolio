'use client'

import { useRef, type ReactNode } from 'react'
import { AppLower, AppTop, useListNav, type Action } from './screen'
import type { Screen, ScreenCtx } from './screens'

/**
 * A list app: items on the lower screen, the selected one on the top screen.
 * Projects, Camera and Shelf are each one of these declared in their own
 * file; this turns the declaration into both screens, so the selection rule,
 * the empty case and the list's keyboard wiring are written once.
 */
export interface ListApp<T> {
  items: readonly T[]
  key: (item: T) => string
  /** The selected item, on the top screen. */
  top: (item: T, index: number) => ReactNode
  /** The list's accessible name and class, and its columns when it is a grid. */
  list: { label: string; className: string; cols?: number }
  /** One item's button: its class, its content, and a name when the content has none. */
  row: { className: string; content: (item: T, index: number) => ReactNode; label?: (item: T, index: number) => string }
  /** The selected item's buttons, before Back. */
  actions: (item: T) => Action[]
  /** Shown on both screens when there are no items. */
  empty: string
}

// The selection is shared by every app and only ever set from the list, so
// it outruns the items only when there are none: then this is -1.
const bound = (sel: number, count: number) => Math.min(sel, count - 1)

const Empty = ({ text }: { text: string }) => <p className="dsi-empty">{text}</p>

function ListLower<T>({ app, ctx }: { app: ListApp<T>; ctx: ScreenCtx }) {
  const list = useRef<HTMLUListElement>(null)
  const { items } = app
  const selected = bound(ctx.sel, items.length)
  const { itemProps } = useListNav({ container: list, count: items.length, selected, onSelect: ctx.setSel, cols: app.list.cols })

  return (
    <AppLower onBack={ctx.back} actions={selected < 0 ? [] : app.actions(items[selected])}>
      {selected < 0 && <Empty text={app.empty} />}
      <ul className={app.list.className} ref={list} aria-label={app.list.label}>
        {items.map((item, i) => (
          <li key={app.key(item)}>
            <button
              type="button"
              className={app.row.className}
              aria-label={app.row.label?.(item, i)}
              onClick={() => ctx.setSel(i)}
              {...itemProps(i)}
            >
              {app.row.content(item, i)}
            </button>
          </li>
        ))}
      </ul>
    </AppLower>
  )
}

export function listApp<T>(app: ListApp<T>): Screen {
  return {
    top: c => {
      const i = bound(c.sel, app.items.length)
      return <AppTop>{i < 0 ? <Empty text={app.empty} /> : app.top(app.items[i], i)}</AppTop>
    },
    // Keyed so going from one list app straight to another remounts, and arrival focus runs again.
    bottom: c => <ListLower key={app.list.label} app={app} ctx={c} />,
  }
}
