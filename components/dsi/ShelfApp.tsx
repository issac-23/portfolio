'use client'

import { mediaItems, mediaTypeLabels, type MediaItem } from '@/data/media'
import { listApp } from './ListApp'

/** Upper screen: the selected item, with my note on it as the centrepiece. */
function ShelfItem({ item }: { item: MediaItem }) {
  return (
    <div className="dsi-detail">
      <span className="dsi-sub">
        {mediaTypeLabels[item.type]}
        {item.date ? ` · ${item.date}` : ''}
      </span>
      <h2>{item.title}</h2>
      <span className="dsi-sub">by {item.creator}</span>
      {item.note && <blockquote className="dsi-note">{item.note}</blockquote>}
    </div>
  )
}

/** Everything on the shelf, newest first, with the selected item on top. */
export const shelfApp = listApp({
  items: mediaItems,
  key: m => m.url,
  top: m => <ShelfItem item={m} />,
  list: { label: 'Shelf', className: 'dsi-cards' },
  row: {
    className: 'dsi-card',
    content: m => (
      <>
        <span className="dsi-card-text">
          <b>{m.title}</b>
          <span>{m.creator}</span>
        </span>
        <span className="dsi-card-status">{mediaTypeLabels[m.type]}</span>
      </>
    ),
  },
  actions: m => [{ label: 'Open', name: `Open ${m.title} (new tab)`, href: m.url, primary: true }],
  empty: 'Nothing here yet',
})
