'use client'

import { useCallback, type ReactNode } from 'react'
import { galleryPhotos } from '@/data/gallery'
import AppRail from './AppRail'
import PhotoFrame from './PhotoFrame'
import { APPS } from './apps'
import { SCREENS, type ScreenCtx } from './screens'
import StatusBar from './StatusBar'
import { ConsoleProvider, useConsoleValue, type Console } from './useConsole'

/** What goes in each screen. Either is null while the console is off. */
export interface ScreenNodes {
  top: ReactNode
  bottom: ReactNode
}

/**
 * Draws whatever the console says is showing, on both screens. Which app is
 * open and what is selected in it live in the console, because opening one
 * replaces both screens at once and the top and bottom have to agree.
 */
export interface DsiMenuProps {
  /** The console to draw. Its host made it, and drives and listens to the same one. */
  console: Console
  /** Places the two screens: the 2D shell, or the panels on the 3D model. */
  shell: (screens: ScreenNodes) => ReactNode
}

export default function DsiMenu({ console: c, shell: place }: DsiMenuProps) {
  const state = useConsoleValue(c, s => s)
  // The screens answer the console's buttons through this.
  const shell = (s: ScreenNodes) => <ConsoleProvider value={c}>{place(s)}</ConsoleProvider>
  const send = c.send

  const launch = useCallback((index: number, icon: HTMLElement) => send({ type: 'launch', app: APPS[index].id, icon }), [send])
  const back = useCallback(() => send({ type: 'back' }), [send])
  const setSel = useCallback((index: number) => send({ type: 'select', index }), [send])
  const railTo = useCallback((index: number) => send({ type: 'railTo', index }), [send])

  // The same shell whichever app is open, so it and its effects layers
  // survive the swap that happens mid-launch. Off renders nothing in either
  // screen, so no handler from the rail or an app is left listening to a dark
  // console.
  if (state.phase === 'off') return shell({ top: null, bottom: null })

  // Launching still shows the menu, and returning still shows the app: each
  // swaps at the white, not when it starts.
  const open = state.phase === 'app' || state.phase === 'returning' ? state.app : null
  if (open) {
    const screen = SCREENS[open]
    const ctx: ScreenCtx = { sel: state.sel, setSel, back }
    return shell({ top: screen.top(ctx), bottom: screen.bottom(ctx) })
  }

  return shell({
    top: (
      <>
        <StatusBar user="Issac" />
        <PhotoFrame photos={galleryPhotos} />
      </>
    ),
    bottom: (
      <div className="dsi-lower">
        <AppRail apps={APPS} initial={state.rail} autoFocus={state.refocus} onMove={railTo} onLaunch={launch} />
      </div>
    ),
  })
}
