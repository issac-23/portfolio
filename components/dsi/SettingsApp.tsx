'use client'

import { createContext, useContext, useRef } from 'react'
import { AppLower, useListNav } from './screen'
import ViewLink from './ViewLink'
import { FAN_MADE } from './disclaimer'
import { setMotion, setSfx, setTheme, useMotion, useSfx, useTheme, type ThemeChoice } from './prefs'

const THEME_LABEL: Record<ThemeChoice, string> = { auto: 'Auto', light: 'Light Blue', dark: 'Matte Black' }
const NEXT_THEME: Record<ThemeChoice, ThemeChoice> = { auto: 'light', light: 'dark', dark: 'auto' }

const ROWS = [
  {
    title: 'Theme',
    about: 'The Light Blue shell or the matte black one. Auto follows your device.',
  },
  {
    title: 'Reduce motion',
    about: 'Turns off the launch zoom, the sliding rail and the photo slideshow, on top of whatever your device already asks for.',
  },
  {
    title: 'Sound effects',
    about: 'The button and menu sounds on the 3D DSi. Music has its own button and is left alone.',
  },
  {
    title: 'Plain view',
    about: 'Everything here as an ordinary page you can scroll, read and print. No DSi.',
  },
]

/** What a model's licence asks to be shown. Only the 3D lab provides one; it joins the Credits row's text. */
export interface Credit {
  model: string
  author: string
  license: string
}
export const CreditContext = createContext<Credit | null>(null)

/** Upper screen: what the highlighted setting does. */
export function SettingInfo({ index }: { index: number }) {
  const credit = useContext(CreditContext)
  if (index === ROWS.length) {
    return (
      <div className="dsi-detail">
        <span className="dsi-sub">System Settings</span>
        <h2>Credits</h2>
        <p>{FAN_MADE}</p>
        {credit && (
          <p>
            This work is based on &quot;DSi&quot; (<a href={credit.model}>{credit.model}</a>) by Cleanman00 (
            <a href={credit.author}>{credit.author}</a>) licensed under CC-BY-4.0 (
            <a href={credit.license}>{credit.license}</a>)
          </p>
        )}
      </div>
    )
  }
  const row = ROWS[index]
  return (
    <div className="dsi-detail">
      <span className="dsi-sub">System Settings</span>
      <h2>{row.title}</h2>
      <p>{row.about}</p>
    </div>
  )
}

interface SettingsListProps {
  selected: number
  onSelect: (index: number) => void
  onBack: () => void
}

/**
 * Lower screen: the settings. Each row is a single control, so the
 * arrows move between rows and Enter changes the one you are on.
 */
export function SettingsList({ selected, onSelect, onBack }: SettingsListProps) {
  const list = useRef<HTMLUListElement>(null)
  const credit = useContext(CreditContext)
  const { itemProps } = useListNav({ container: list, count: ROWS.length + 1, selected, onSelect })
  const theme = useTheme()
  const motion = useMotion()
  const sfx = useSfx()

  return (
    <AppLower onBack={onBack}>
      <ul className="dsi-cards dsi-settings" ref={list} aria-label="Settings">
        <li>
          <button
            type="button"
            className="dsi-card"
            onClick={() => setTheme(NEXT_THEME[theme])}
            {...itemProps(0)}
          >
            <span className="dsi-card-text"><b>Theme</b></span>
            <span className="dsi-setting-value">{THEME_LABEL[theme]}</span>
          </button>
        </li>
        <li>
          <button
            type="button"
            role="switch"
            className="dsi-card"
            aria-checked={motion === 'reduce'}
            onClick={() => setMotion(motion === 'reduce' ? 'auto' : 'reduce')}
            {...itemProps(1)}
          >
            <span className="dsi-card-text"><b>Reduce motion</b></span>
            <span className="dsi-switch" aria-hidden="true" />
          </button>
        </li>
        <li>
          <button
            type="button"
            role="switch"
            className="dsi-card"
            aria-checked={sfx === 'on'}
            onClick={() => setSfx(sfx === 'on' ? 'off' : 'on')}
            {...itemProps(2)}
          >
            <span className="dsi-card-text"><b>Sound effects</b></span>
            <span className="dsi-switch" aria-hidden="true" />
          </button>
        </li>
        <li>
          <ViewLink to="plain" className="dsi-card" {...itemProps(3)}>
            <span className="dsi-card-text"><b>Plain view</b></span>
            <span className="dsi-setting-value" aria-hidden="true">Open ▸</span>
          </ViewLink>
        </li>
        <li>
          {credit ? (
            // Enter opens the model's page; the upper screen has the full attribution.
            <a href={credit.model} target="_blank" rel="noopener noreferrer" className="dsi-card" {...itemProps(ROWS.length)}>
              <span className="dsi-card-text"><b>Credits</b></span>
              <span className="dsi-setting-value" aria-hidden="true">Open ▸</span>
            </a>
          ) : (
            // Nothing to open: selecting it shows the credits on the upper screen.
            <button type="button" className="dsi-card" {...itemProps(ROWS.length)}>
              <span className="dsi-card-text"><b>Credits</b></span>
            </button>
          )}
        </li>
      </ul>
    </AppLower>
  )
}
