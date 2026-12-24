// To add an entry, append an object to a section's `entries` (only `title` is required); to add a section, append to `resume`.

export interface ResumeEntry {
  title: string
  /** Organisation and place. */
  org?: string
  dates?: string
  /** One plain line under the heading: a degree, or a skill group's items. */
  note?: string
  bullets?: string[]
  /** Projects: link text as printed on the resume. */
  links?: string
  /** Projects: what it is built with. */
  tech?: string
}

export interface ResumeSection {
  name: string
  entries: ResumeEntry[]
}

export const resume: ResumeSection[] = [
  {
    name: 'Education',
    entries: [
      {
        title: 'Northeastern University',
        org: 'Boston, MA',
        dates: 'Expected May 2029',
        note: 'Candidate for Bachelor of Science in Computer Science and Economics',
        bullets: [
          'Relevant Coursework: Program Design and Implementation 1 & 2, Algorithms & Data, Databases (in progress), Discrete Structures, Statistics for Economics',
          'Activities: Forge, Khoury F1RST, Economics Society',
        ],
      },
    ],
  },
  {
    name: 'Experience',
    entries: [
      {
        title: 'Enterprise Systems Co-op (incoming)',
        org: 'L.E.K. Consulting',
        dates: 'January – June 2027',
      },
      {
        title: 'Member, Forge Team',
        org: 'Sherman Center, Boston, MA',
        dates: 'Sep 2026 – Dec 2026',
        bullets: [
          'Merged 5 pull requests into the team repo, by building features across the React Native app and its FastAPI backend',
          'Built bathroom endpoints backed by 17 pytest tests, by writing FastAPI and PostgreSQL/PostGIS routes so students can find campus bathrooms',
          'Shipped the onboarding screen, guest-login flow and map top filters, by building them in React Native (Expo, TypeScript) so first-time users could get into the app',
          'Presented HuskyNav to 100+ people at the Forge showcase',
        ],
      },
      {
        title: 'Orientation Leader',
        org: 'Northeastern University, Boston, MA',
        dates: 'Mar 2026 – Sep 2026',
        bullets: [
          'Led 360+ incoming students through 12+ orientation sessions, running workshops and campus events',
          'Supported students and families as a main point of contact, answering 100+ questions consistently across sessions',
        ],
      },
      {
        title: 'Website Designer',
        org: 'Sherman Center for Engineering Entrepreneurship Education, Boston, MA',
        dates: 'Sep 2025 – Present',
        bullets: [
          "~25% faster homepage after I rebuilt it in HTML and CSS as the Center's only designer",
          'Launched the community learning page solo, from first draft to live page',
        ],
      },
      {
        title: 'Dream It Real Youth Council Member & Scholar',
        org: 'The Coach Foundation, New York, NY',
        dates: 'Feb 2026 – Present',
        bullets: [
          '1 of 10 students selected nationwide for the Youth Council',
          'Ran outreach, registration, and check-in for the Dream It Real Day event',
        ],
      },
      {
        title: 'Summer Scholar',
        org: 'Permira Holdings Limited, New York, NY',
        dates: 'Jun 2025 – Jul 2025',
        bullets: ['Pitched a SWOT-based Dr. Martens investment case to 12+ Permira executives as 1 of 10 scholars selected'],
      },
    ],
  },
  {
    name: 'Projects',
    entries: [
      {
        title: 'Tally: Personal Finance Tracker',
        dates: 'May 2026 – Present',
        links: 'tally-issac.vercel.app | github.com/issac-23/tally',
        tech: 'TypeScript, Next.js, React, PostgreSQL, Supabase, Vitest',
        bullets: [
          '259 tests caught a UTC timezone defect in the runway math and category totals',
          '65 pull requests, each reviewed before release, took Tally from idea to a deployed full-stack app',
          "Locked down each user's data with Postgres Row Level Security behind Google OAuth",
        ],
      },
      {
        title: 'DCF Valuation Model',
        dates: 'May 2026 – Present',
        links: 'dcf-calculator-issac.streamlit.app | github.com/issac-23/dcf-calculator',
        tech: 'Python, pandas, Streamlit, Plotly',
        bullets: [
          "~36% implied growth for Apple vs. its 1.8% 4-year average, found with a reverse DCF I wrote",
          '6 valuation assumptions derived automatically from 4 years of filings by a Python pipeline',
          '75 unit tests and 5 end-to-end runs match a hand-computed textbook problem, with checks that block bad data',
        ],
      },
      {
        title: 'Personal Site: Nintendo DSi Interface',
        dates: 'May 2026 – Present',
        links: 'issac-ip.com | github.com/issac-23/portfolio',
        tech: 'TypeScript, Next.js, Playwright',
        bullets: [
          'Fixed a production-only font-swap defect, holding layout shift under 0.01, and locked it in with a Playwright test',
          'Live Spotify data refreshes every 30 seconds through the Spotify Web API',
        ],
      },
    ],
  },
  {
    name: 'Skills',
    entries: [
      { title: 'Languages', note: 'Python, TypeScript, Java, JavaScript, SQL, HTML, CSS' },
      { title: 'Frameworks & Data', note: 'React, Next.js, Spring Boot, PostgreSQL, Supabase, pandas' },
      { title: 'Engineering Practices', note: 'Code review, automated testing (Vitest, pytest, Playwright), Git, GitHub Actions CI, Claude Code' },
      { title: 'Product & Leadership', note: 'MVP scoping, feature prioritization, workshop facilitation, technical documentation, presenting' },
    ],
  },
]
