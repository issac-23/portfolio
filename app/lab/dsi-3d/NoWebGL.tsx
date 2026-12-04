import Link from 'next/link'

/** The lab's line for when it can't draw the 3D DSi, with the way to the regular home page. */
export default function NoWebGL() {
  return (
    <p>
      This browser can&apos;t show the 3D DSi (WebGL is off or unavailable).{' '}
      <Link href="/" className="underline">
        The regular DSi home page
      </Link>{' '}
      has everything in it.
    </p>
  )
}
