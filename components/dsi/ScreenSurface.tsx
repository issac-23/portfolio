import type { CSSProperties, ReactNode } from 'react'
import type { Phase } from './console'

/**
 * The markup every shell puts its screens in, so the class contract that
 * dsi.css, launch.ts, useConsole.ts and the tests read lives in one place.
 *
 * A .dsi-device is one flat surface: launch.ts grows the icon only on the
 * screens in the icon's own device. The 2D shell is one device holding both
 * screens; the 3D lab wraps each screen in its own, since each is a separate
 * plane on the model.
 */

/**
 * The attributes a .dsi-device carries: data-power is 'off' while the console
 * is off, data-console its phase, and data-never-on marks a screen that has
 * not been on yet, so it skips the switch-off flash.
 */
export const deviceAttrs = (phase: Phase, neverOn = false) => ({
  'data-power': phase === 'off' ? 'off' : undefined,
  'data-never-on': neverOn ? '' : undefined,
  'data-console': phase,
})

/**
 * One screen: what the console shows, the launch's effects layer over it, and
 * the boot screen over both. `mark` draws the boot's name, on the top screen.
 * The three stay direct children of .dsi-screen, in this order.
 */
export default function ScreenSurface({ children, mark = false, style }: { children?: ReactNode; mark?: boolean; style?: CSSProperties }) {
  return (
    <div className="dsi-screen" style={style}>
      {children}
      <div className="dsi-fx" aria-hidden="true" />
      <div className="dsi-boot" aria-hidden="true">
        {mark && <span className="dsi-boot-mark">Issac Ip</span>}
      </div>
    </div>
  )
}
