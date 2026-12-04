'use client'

import Image from 'next/image'
import { PHOTO_STAGE_SIZES, galleryPhotos, photoLabel, type GalleryPhoto } from '@/data/gallery'
import { listApp } from './ListApp'

/**
 * DSi Camera's album: thumbnails on the lower screen, and the one you tap
 * fills the top screen, which is how the real album viewer worked.
 */

const COLS = 4

/** Upper screen: the selected photo, letterboxed over a blur of itself. */
function PhotoView({ photo, index, total }: { photo: GalleryPhoto; index: number; total: number }) {
  const sizes = PHOTO_STAGE_SIZES
  return (
    <div className="dsi-photo">
      <div className="dsi-photo-shot" key={photo.src}>
        <Image src={photo.src} alt="" fill sizes={sizes} className="dsi-photo-back" />
        <Image src={photo.src} alt={photoLabel(photo, index)} fill sizes={sizes} className="dsi-photo-front" />
      </div>
      <div className="dsi-photo-tag">
        <span>{index + 1} / {total}</span>
        <span>{photo.caption}</span>
      </div>
    </div>
  )
}

/** The album grid below, the photo you pick above. Arrows move in two dimensions. */
export const cameraApp = listApp({
  items: galleryPhotos,
  key: p => p.src,
  top: (p, i) => <PhotoView photo={p} index={i} total={galleryPhotos.length} />,
  list: { label: 'Album', className: 'dsi-album', cols: COLS },
  row: {
    className: 'dsi-thumb',
    label: photoLabel,
    content: p => <Image src={p.src} alt="" fill sizes="96px" />,
  },
  actions: p => [{ label: 'Full size', name: 'Full size photo (new tab)', href: p.src, external: true }],
  empty: 'Nothing here yet',
})
