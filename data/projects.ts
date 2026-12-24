export interface Project {
  title: string
  description: string
  tags: string[]
  url?: string
  github?: string
  status: 'live' | 'wip' | 'concept'
}

/** How each status reads on every screen, DSi and plain view alike. */
export const statusLabels: Record<Project['status'], string> = {
  live: 'Live',
  wip: 'In progress',
  concept: 'Concept',
}

/** What a project without a public url says in place of an Open link, on every screen. */
export const NO_LIVE_LINK = 'No live link yet'

// ─────────────────────────────────────────────────────────────────
// HOW TO ADD PROJECTS:
// Add new entries to the top of this array.
// The site's own card (Personal site) stays last, so the projects lead.
// status: 'live' (usable at a public url) | 'wip' (in progress) | 'concept'
// url: public link — set this whenever status is 'live', or the badge
//      promises something the card cannot deliver

// github: repo link (optional)
// ─────────────────────────────────────────────────────────────────
export const projects: Project[] = [
  {
    title: 'DCF Calculator',
    description: 'Two-stage DCF calculator for public stocks. Pulls real financials, projects 5-year free cash flows, and outputs fair value per share with a sensitivity grid. Also runs in reverse: given the market price, it solves for the growth rate that would justify it.',
    tags: ['Python', 'Streamlit', 'pandas', 'pytest'],
    url: 'https://dcf-calculator-issac.streamlit.app',
    github: 'https://github.com/issac-23/dcf-calculator',
    status: 'live',
  },
  {
    title: 'tally',
    description: 'Full-stack personal finance tracker that projects how long your savings last at your current spending. Taken from idea to a deployed app across 65 reviewed pull requests. Its 259 tests caught a UTC timezone bug in the runway math, and Postgres Row Level Security behind Google OAuth keeps each user\'s data their own.',
    tags: ['Next.js', 'TypeScript', 'Supabase', 'Vitest'],
    url: 'https://tally-issac.vercel.app/',
    github: 'https://github.com/issac-23/tally',
    status: 'live',
  },
  {
    title: 'Earnings Tracker',
    description: 'Type a ticker and see its last 12 quarters: whether EPS beat or missed analyst estimates, and how the stock moved against the S&P 500 in the days after each report. Lookups are cached at the edge, so repeat tickers do not spend the free API quota.',
    tags: ['Next.js', 'TypeScript', 'Recharts', 'Vitest'],
    url: 'https://earnings-tracker-issac.vercel.app/',
    github: 'https://github.com/issac-23/earnings-tracker',
    status: 'live',
  },
  {
    title: 'tend',
    description: 'Local-first habit tracker you install to your home screen. Works offline, and your data stays on your device.',
    tags: ['React', 'TypeScript', 'Vite', 'IndexedDB'],
    url: 'https://tend-iota.vercel.app',
    github: 'https://github.com/issac-23/tend',
    status: 'live',
  },
  {
    title: 'drift',
    description: 'A floating ball on the Windows desktop that holds my to-do list. Hover to peek, pin to keep it open; it fades when idle and lets clicks pass through. Claude can add tasks through a local MCP server, and everything is saved in one file on the laptop.',
    tags: ['Electron', 'React', 'TypeScript', 'MCP'],
    github: 'https://github.com/issac-23/drift',
    status: 'wip',
  },
  {
    title: 'Personal site',
    description: 'This site, built as a Nintendo DSi home menu with a plain view. Live Spotify data every 30 seconds, and a production-only font-swap fix that keeps layout shift under 0.01, covered by Playwright.',
    tags: ['Next.js', 'TypeScript', 'Playwright'],
    url: 'https://www.issac-ip.com',
    github: 'https://github.com/issac-23/portfolio',
    status: 'live',
  },
]
