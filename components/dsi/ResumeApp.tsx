'use client'

import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { profile } from '@/data/profile'
import { resume, type ResumeEntry } from '@/data/resume'
import { AppLower, useListNav } from './screen'
import { RESUME_PDF as PDF } from '@/data/links'
import { loadResume } from './resumePdf'

/** The resume, once pdf.js has it. Null while loading, and for good if it fails. */
function useResume() {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  useEffect(() => {
    let live = true
    loadResume().then(d => live && setDoc(d))
    return () => {
      live = false
    }
  }, [])
  return doc
}

function Cover() {
  return (
    <div className="dsi-booklet">
      <span className="dsi-booklet-kicker">Instruction Booklet</span>
      <h2>{profile.name}</h2>
      <span className="dsi-sub">{profile.headline}</span>
    </div>
  )
}

/**
 * The page, drawn at the screen's width and the device's pixel density so
 * the text stays sharp, and left to scroll down the screen from there.
 */
function PagePreview({ doc, page }: { doc: PDFDocumentProxy; page: number }) {
  const box = useRef<HTMLAnchorElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [width, setWidth] = useState(0)
  // Reserves the page's box before the first draw. Letter until the page says otherwise.
  const [ratio, setRatio] = useState(8.5 / 11)

  // Track the screen's width, settling for 150ms after the last change so a
  // window drag is one redraw rather than sixty.
  useEffect(() => {
    const el = box.current
    if (!el) return
    let timer: number | undefined
    const measure = () => setWidth(Math.floor(el.clientWidth))
    measure()
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(measure, 150)
    })
    ro.observe(el)
    return () => {
      window.clearTimeout(timer)
      ro.disconnect()
    }
  }, [])

  useEffect(() => {
    const el = canvas.current
    if (!el || !width) return
    let cancelled = false
    let task: { promise: Promise<unknown>; cancel: () => void } | undefined
    ;(async () => {
      try {
        const pg = await doc.getPage(page + 1)
        if (cancelled) return
        const base = pg.getViewport({ scale: 1 })
        setRatio(base.width / base.height)
        // Capped at 2: past that the backing store grows and nobody can tell.
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const viewport = pg.getViewport({ scale: (width / base.width) * dpr })
        // Drawn on a canvas of its own and copied over, so a redraw never
        // shows the visible one blank, and each render has a canvas to itself.
        const off = document.createElement('canvas')
        off.width = Math.floor(viewport.width)
        off.height = Math.floor(viewport.height)
        const context = off.getContext('2d')
        if (!context) return
        task = pg.render({ canvasContext: context, viewport })
        await task.promise
        if (cancelled) return
        el.width = off.width
        el.height = off.height
        el.getContext('2d')?.drawImage(off, 0, 0)
      } catch {
        // Cancelled by a newer render, or the page would not draw. Whatever
        // is on the canvas stays; there is nothing to report.
      }
    })()
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, page, width])

  return (
    <a
      className="dsi-preview"
      href={PDF}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Open resume (PDF, new tab)"
      style={{ aspectRatio: ratio }}
      ref={box}
    >
      <canvas ref={canvas} />
    </a>
  )
}

/**
 * Upper screen: the resume itself, once it has loaded. Until then, and if it
 * never does, the booklet's cover.
 */
export function BookletCover() {
  const doc = useResume()
  return doc ? <PagePreview doc={doc} page={0} /> : <Cover />
}

interface BookletContentsProps {
  selected: number
  onSelect: (index: number) => void
  onBack: () => void
}

function Entry({ e }: { e: ResumeEntry }) {
  const meta = [e.org, e.dates].filter(Boolean).join(' · ')
  return (
    <li>
      <div className="dsi-card dsi-card-static dsi-entry">
        <div className="dsi-card-text">
          <b>{e.title}</b>
          {meta && <span>{meta}</span>}
          {e.note && <span>{e.note}</span>}
          {e.links && <span>{e.links}</span>}
          {e.tech && <span>{e.tech}</span>}
          {e.bullets && (
            <ul>
              {e.bullets.map(b => <li key={b}>{b}</li>)}
            </ul>
          )}
        </div>
      </div>
    </li>
  )
}

/** One section's entries. Its own AppLower, so focus lands on Back as it opens. */
function SectionDetail({ index, onClose }: { index: number; onClose: () => void }) {
  const section = resume[index]
  return (
    <AppLower onBack={onClose}>
      <h3 className="dsi-list-head">{section.name}</h3>
      <ul className="dsi-cards" aria-label={section.name}>
        {section.entries.map(e => <Entry key={e.title} e={e} />)}
      </ul>
    </AppLower>
  )
}

/**
 * Lower screen: the four sections as a list, then View resume. Opening a
 * section swaps in its entries; Back (or B, or Escape) returns to the list
 * with the section still selected, and only from the list leaves the app.
 */
export function BookletContents({ selected, onSelect, onBack }: BookletContentsProps) {
  const [open, setOpen] = useState<number | null>(null)
  return open !== null
    ? <SectionDetail index={open} onClose={() => setOpen(null)} />
    : <ContentsList selected={selected} onSelect={onSelect} onBack={onBack} onOpen={setOpen} />
}

// Its own component so the list remounts on return and arrival focus lands on the selected section.
function ContentsList({ selected, onSelect, onBack, onOpen }: BookletContentsProps & { onOpen: (index: number) => void }) {
  const list = useRef<HTMLUListElement>(null)
  // The sections, then View resume.
  const { itemProps } = useListNav({ container: list, count: resume.length + 1, selected, onSelect })

  return (
    <AppLower
      onBack={onBack}
      actions={[{ label: 'Download', name: 'Download resume (PDF)', href: PDF, download: true, external: false }]}
    >
      <ul className="dsi-cards" ref={list} aria-label="Contents">
        {resume.map((s, i) => (
          <li key={s.name}>
            <button type="button" className="dsi-card" onClick={() => onOpen(i)} {...itemProps(i)}>
              <span className="dsi-card-text">
                <b>{s.name}</b>
              </span>
            </button>
          </li>
        ))}
        <li>
          <a
            className="dsi-card"
            href={PDF}
            target="_blank"
            rel="noopener noreferrer"
            {...itemProps(resume.length)}
          >
            <span className="dsi-card-text">
              <b>View resume</b>
            </span>
          </a>
        </li>
      </ul>
    </AppLower>
  )
}
