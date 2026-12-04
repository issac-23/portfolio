'use client'

import { NO_LIVE_LINK, projects, statusLabels, type Project } from '@/data/projects'
import { listApp } from './ListApp'

// Cartridge label colours, cycled. A project has no artwork of its own, so
// its card gets a colour and its initial, the way an unlabelled card would.
const LABELS: [string, string][] = [
  ['#ffe3c2', '#f2a65a'],
  ['#d9f0e3', '#7fc79c'],
  ['#e2e4fb', '#9aa3e6'],
  ['#fbe0ea', '#e98fb0'],
]

function CardArt({ project, index }: { project: Project; index: number }) {
  const [a, b] = LABELS[index % LABELS.length]
  return (
    <span className="dsi-card-art" style={{ background: `linear-gradient(180deg, ${a}, ${b})` }} aria-hidden="true">
      {project.title.charAt(0).toUpperCase()}
    </span>
  )
}

/** Upper screen: everything about the card under the cursor. */
function ProjectDetail({ project, index }: { project: Project; index: number }) {
  return (
    <div className="dsi-detail">
      <div className="dsi-detail-head">
        <CardArt project={project} index={index} />
        <div>
          <h2>{project.title}</h2>
          <span className="dsi-badge" data-status={project.status}>{statusLabels[project.status]}</span>
        </div>
      </div>
      <p>{project.description}</p>
      <ul className="dsi-tags" aria-label="Built with">
        {project.tags.map(t => <li key={t}>{t}</li>)}
      </ul>
    </div>
  )
}

/**
 * The game card select: a list you move through, with the actions for the
 * selected card along the bottom where the DSi put its buttons, and the card
 * itself on the top screen.
 */
export const projectsApp = listApp({
  items: projects,
  key: p => p.title,
  top: (p, i) => <ProjectDetail project={p} index={i} />,
  list: { label: 'Game cards', className: 'dsi-cards' },
  row: {
    className: 'dsi-card',
    content: (p, i) => (
      <>
        <CardArt project={p} index={i} />
        <span className="dsi-card-text">
          <b>{p.title}</b>
          <span>{p.tags.slice(0, 3).join(' · ')}</span>
        </span>
        <span className="dsi-card-status">{statusLabels[p.status]}</span>
      </>
    ),
  },
  actions: p => [
    p.url
      ? { label: 'Open', name: `Open ${p.title} (new tab)`, href: p.url, primary: true }
      : { label: 'Open', unavailable: NO_LIVE_LINK },
    p.github
      ? { label: 'GitHub', name: `${p.title} on GitHub (new tab)`, href: p.github }
      : { label: 'GitHub', unavailable: 'No repo' },
  ],
  empty: 'Nothing here yet',
})
