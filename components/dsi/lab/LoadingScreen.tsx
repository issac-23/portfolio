'use client'

import { useEffect, useState } from 'react'

const FADE_MS = 400

/** The night-look cover over the scene while it loads: a count from 0 to 100 that fades out once the first frame is drawn. */
export default function LoadingScreen({ value, done }: { value: number; done: boolean }) {
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!done) return
    // The fade is CSS; this takes the cover out once it has run. Under reduced motion there is no fade: 100% stays up that long, then goes.
    const id = window.setTimeout(() => setGone(true), FADE_MS)
    return () => window.clearTimeout(id)
  }, [done])
  if (gone) return null
  return (
    <div
      role="progressbar"
      aria-label="Loading the 3D DSi"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      data-testid="lab-loading"
      className={`pointer-events-none absolute inset-0 grid place-items-center bg-[#0d1830] font-[family-name:var(--font-rounded)] text-[#c3ccd2] transition-opacity duration-[400ms] motion-reduce:transition-none ${done ? 'opacity-0 motion-reduce:opacity-100' : 'opacity-100'}`}
    >
      <div className="flex w-48 flex-col items-center gap-3">
        <p className="text-3xl font-bold tabular-nums">{value}%</p>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#c3ccd2]/20">
          <div className="h-full rounded-full bg-[#c3ccd2] transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${value}%` }} />
        </div>
        <p className="text-sm">Loading the DSi...</p>
      </div>
    </div>
  )
}
