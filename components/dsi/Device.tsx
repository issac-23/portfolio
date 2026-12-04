'use client'

import DsiMenu, { type ScreenNodes } from './DsiMenu'
import ScreenSurface, { deviceAttrs } from './ScreenSurface'
import { useConsole, useConsoleValue, type Console } from './useConsole'

/**
 * The 2D console: makes the page's console and draws the DsiMenu inside the
 * shell below. The home page renders this.
 */
export default function Device() {
  const c = useConsole()
  return <DsiMenu console={c} shell={screens => <Shell console={c} {...screens} />} />
}

/**
 * The DSi shell: a lid and a base joined by a hinge, with both screens inset
 * into recessed black bezels.
 *
 * Everything here is chrome. The screens are slots, so the apps that fill them
 * stay unaware of the hardware around them.
 */
function Shell({ console: c, top, bottom }: ScreenNodes & { console: Console }) {
  const phase = useConsoleValue(c, s => s.phase)
  const power = phase !== 'off'
  return (
    <div className="dsi-device" {...deviceAttrs(phase)}>
      <span className="dsi-shoulder dsi-shoulder-l" aria-hidden="true">L</span>
      <span className="dsi-shoulder dsi-shoulder-r" aria-hidden="true">R</span>

      <div className="dsi-lid">
        <span className="dsi-seam" aria-hidden="true" />
        <span className="dsi-screw" style={{ top: 7, left: 9 }} aria-hidden="true" />
        <span className="dsi-screw" style={{ top: 7, right: 9 }} aria-hidden="true" />

        <div className="dsi-half">
          <div aria-hidden="true">
            <div className="dsi-speaker"><i /></div>
          </div>
          <div className="dsi-frame">
            <ScreenSurface mark>{top}</ScreenSurface>
          </div>
          <div aria-hidden="true">
            <div className="dsi-speaker"><i /></div>
          </div>
        </div>

        <div className="dsi-leds" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M3 9a16 16 0 0 1 18 0M6.5 13a11 11 0 0 1 11 0" />
            <circle cx="12" cy="17.5" r="1.4" fill="currentColor" />
          </svg>
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M13 2 4 14h6l-1 8 9-12h-6z" />
          </svg>
          <span className="dsi-led-on" />
        </div>
      </div>

      <div className="dsi-hinge" aria-hidden="true">
        <span className="dsi-grille"><i /><i /><i /></span>
        <span className="dsi-hinge-mid">
          <span className="dsi-lens" />
          <span className="dsi-mic"><i />MIC</span>
        </span>
        <span />
      </div>

      <div className="dsi-base">
        <span className="dsi-screw" style={{ bottom: 7, left: 9 }} aria-hidden="true" />
        <span className="dsi-screw" style={{ bottom: 7, right: 9 }} aria-hidden="true" />

        <div className="dsi-half">
          <div className="dsi-pad" aria-hidden="true">
            <div className="dsi-dpad"><i className="u" /><i className="d" /><i className="l" /><i className="r" /></div>
          </div>

          <div className="dsi-frame">
            <ScreenSurface>{bottom}</ScreenSurface>
          </div>

          {/* After the screen in the DOM, so it is not a Tab stop ahead of the
              rail, and placed back beside the d-pad by the grid. */}
          <button type="button" className="dsi-power" aria-label={power ? 'Power off' : 'Power on'} onClick={() => c.send({ type: 'power' })}>
            POWER
            <i aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                <path d="M12 3v8" />
                <path d="M6.2 6.4a8.5 8.5 0 1 0 11.6 0" />
              </svg>
            </i>
          </button>

          <div className="dsi-buttons" aria-hidden="true">
            <div className="dsi-face">
              <span className="dsi-btn dsi-btn-x">X</span>
              <span className="dsi-btn dsi-btn-y">Y</span>
              <span className="dsi-btn dsi-btn-a">A</span>
              <span className="dsi-btn dsi-btn-b">B</span>
            </div>
            <div className="dsi-startsel">
              <div><i />START</div>
              <div><i />SELECT</div>
            </div>
          </div>
        </div>

        <div className="dsi-edge" aria-hidden="true">
          <span className="dsi-silo"><i />STYLUS</span>
          <span className="dsi-cardslot">CARD<i /></span>
        </div>
      </div>
    </div>
  )
}
