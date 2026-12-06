import type { Button } from '@/components/dsi/input'

/**
 * The lab's hooks on window.__dsiLab: what the headless checks read and press,
 * and where PowerHint finds the power button. The page, the scene and the
 * level each write their own through labHooks(), as they mount; the e2e specs
 * read them through the same type, so a hook renamed here breaks them at
 * type-check rather than at run time.
 *
 * Types only, plus the writer, so the specs' type-check does not follow it into
 * three.js.
 */

type Point = { x: number; y: number }

/** A model button's place on screen: a whole button, or one arm of the D-pad. */
export type ButtonSpot = 'a' | 'b' | 'dpad' | 'dpad-up' | 'dpad-down' | 'dpad-left' | 'dpad-right'

export interface LabHooks {
  // The page (DsiLab): its music and sounds.
  audioState?: () => AudioContextState | null
  sfxLog?: () => string[]
  musicPlaying?: () => boolean
  musicLevel?: () => number | null
  // The scene (DsiScene): the model, its buttons and the opening.
  powerPoint?: () => Point
  buttonPoint?: (spot?: ButtonSpot) => Point
  hitGaps?: () => { a: string; b: string; gap: number }[]
  hitOffsets?: () => { hit: string; off: number }[]
  /** The same press a tap on the model's A, B or D-pad makes. */
  pressButton?: (b: Button) => void
  introPose?: () => { yaw: number; lid: number }
  cameraElevation?: () => number
  caseColor?: () => string
  drag?: () => { active: boolean; x: number; y: number }
  // The level (Level3D).
  levelStats?: () => { builds: number; look: 'night' | 'day'; clouds: number[][] }
}

declare global {
  interface Window {
    __dsiLab?: LabHooks
  }
}

/** The hooks object, made on first use, for a component to add its own to. */
export const labHooks = (): LabHooks => (window.__dsiLab ??= {})

/** Drops every hook, so an unmounted scene is not kept alive by them. */
export const clearLabHooks = () => {
  window.__dsiLab = {}
}
