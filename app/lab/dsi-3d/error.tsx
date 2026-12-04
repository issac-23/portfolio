'use client'

import NoWebGL from '@/components/dsi/lab/NoWebGL'

// Whatever stops the scene (the model or the scene's code failing to load, no WebGL context, a throw while building
// the level) ends here, in the lab's night look, instead of Next's generic "Application error".
export default function LabError() {
  return (
    <main data-look="night" className="dsi-lab relative h-[100svh] w-full overflow-hidden" style={{ background: '#0d1830' }}>
      <div className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-[#c3ccd2]">
        <NoWebGL />
      </div>
    </main>
  )
}
