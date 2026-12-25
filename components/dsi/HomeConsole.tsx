'use client'

import { Component, useEffect, useState, type ReactNode } from 'react'
import DsiLab, { LabFrame } from './lab/DsiLab'
import LoadingScreen from './lab/LoadingScreen'
import { softwareGL } from './lab/softwareGL'
import { reduceMotionForVisit } from './prefs'

// three dropped WebGL 1 in r163, so only a WebGL 2 context can draw the scene.
const hasWebGL2 = () => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    // With no GPU a frame takes most of a second on every core, so the intro ran for a minute and the page never went quiet.
    if (gl && softwareGL(gl)) reduceMotionForVisit()
    // Hand the probe's context straight back, so it never competes with the scene's.
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch {
    return false
  }
}

/**
 * Whatever stops the 3D DSi (its code or the model failing to load, no
 * context, a throw while building the level) puts the 2D console in its place,
 * without a reload. React still logs the error.
 */
class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

type HomeConsoleProps = {
  /** The 2D console's page, for a browser that can't draw the 3D one. */
  fallback: ReactNode
  /** Leads the 3D page, ahead of its controls. */
  children: ReactNode
}

/**
 * The home page's console: the 3D DSi in every browser that can draw it,
 * phones included, and the 2D one otherwise. Less motion is not a reason to
 * fall back; the 3D DSi starts open for it.
 */
export default function HomeConsole({ fallback, children }: HomeConsoleProps) {
  // Unknown until the browser has been asked, so the server sends the 3D page's loading screen.
  const [webgl, setWebgl] = useState<boolean | null>(null)
  useEffect(() => setWebgl(hasWebGL2()), [])
  if (webgl === false) return <>{fallback}</>
  return (
    <SceneBoundary fallback={fallback}>
      {webgl ? (
        <DsiLab>{children}</DsiLab>
      ) : (
        <LabFrame>
          {children}
          <LoadingScreen value={0} done={false} />
        </LabFrame>
      )}
    </SceneBoundary>
  )
}
