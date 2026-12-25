'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { MOTION_KEY } from './console'

/**
 * The settings System Settings can change, kept where the rest of the site
 * already keeps them so a choice made in one place holds everywhere.
 *
 * Theme is the site's own: `theme` in localStorage and the .dark class on
 * <html>, exactly as ThemeToggle on / writes them. Motion is new, and lives
 * as data-motion on <html> so CSS can see it before React is running.
 */

export type ThemeChoice = 'auto' | 'light' | 'dark'
export type MotionChoice = 'auto' | 'reduce'
export type SfxChoice = 'on' | 'off'
const SFX_KEY = 'dsi-sfx'

const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

// Fallback for blocked storage, so a choice still reads back this visit.
const mem = new Map<string, string | null>()

function read(key: string) {
  if (mem.has(key)) return mem.get(key) ?? null
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    mem.delete(key)
  } catch {
    // Private mode or blocked storage: the choice still applies to this visit.
    mem.set(key, value)
  }
}

const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches

function getTheme(): ThemeChoice {
  const t = read('theme')
  return t === 'light' || t === 'dark' ? t : 'auto'
}

export function setTheme(choice: ThemeChoice) {
  write('theme', choice === 'auto' ? null : choice)
  document.documentElement.classList.toggle('dark', choice === 'auto' ? systemDark() : choice === 'dark')
  emit()
}

export function getMotion(): MotionChoice {
  return read(MOTION_KEY) === 'reduce' ? 'reduce' : 'auto'
}

// Set when the browser has no GPU to animate with (HomeConsole). Not a choice, so it is never saved.
let cannotAnimate = false

export function reduceMotionForVisit() {
  cannotAnimate = true
  document.documentElement.dataset.motion = 'reduce'
  emit()
}

export function setMotion(choice: MotionChoice) {
  write(MOTION_KEY, choice === 'reduce' ? 'reduce' : null)
  if (choice === 'reduce' || cannotAnimate) document.documentElement.dataset.motion = 'reduce'
  else delete document.documentElement.dataset.motion
  emit()
}

export function getSfx(): SfxChoice {
  return read(SFX_KEY) === 'off' ? 'off' : 'on'
}

export function setSfx(choice: SfxChoice) {
  write(SFX_KEY, choice === 'off' ? 'off' : null)
  emit()
}

const REDUCED = '(prefers-reduced-motion: reduce)'

/** True when the DSi's setting or the system asks for less motion, or there is no GPU to animate with. Rule c in console.ts, and the lab's. */
export function lessMotion() {
  return cannotAnimate || getMotion() === 'reduce' || window.matchMedia(REDUCED).matches
}

// Follows both sources: the setting's own listeners and the system's media query.
const subscribeLess = (l: () => void) => {
  const mq = window.matchMedia(REDUCED)
  mq.addEventListener('change', l)
  const off = subscribe(l)
  return () => {
    mq.removeEventListener('change', l)
    off()
  }
}

export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme, () => 'auto' as ThemeChoice)
}

export function useMotion() {
  return useSyncExternalStore(subscribe, getMotion, () => 'auto' as MotionChoice)
}

export function useSfx() {
  return useSyncExternalStore(subscribe, getSfx, () => 'on' as SfxChoice)
}

/** lessMotion, kept live: re-renders when the setting or the system preference changes mid-visit. */
export function useLessMotion() {
  return useSyncExternalStore(subscribeLess, lessMotion, () => false)
}

/**
 * Follows the OS between light and dark until the visitor picks one. The
 * first paint is already right, from the root layout's inline script; this
 * only covers a change mid-visit.
 */
export function useFollowSystemTheme() {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => {
      if (getTheme() !== 'auto') return
      document.documentElement.classList.toggle('dark', e.matches)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
}
