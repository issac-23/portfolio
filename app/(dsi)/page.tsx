import { RESUME_PDF, newTabProps } from '@/data/links'
import Device from '@/components/dsi/Device'
import HomeConsole from '@/components/dsi/HomeConsole'
import PlainView from '@/components/dsi/PlainView'
import Stage from '@/components/dsi/Stage'
import ViewLink from '@/components/dsi/ViewLink'
import { FAN_MADE } from '@/components/dsi/disclaimer'

// Read on the server, so plain view arrives as plain view rather than the
// device flashing up first, and a ?view=plain link can be shared as is.
export default function DsiPage({ searchParams }: { searchParams: { view?: string } }) {
  if (searchParams.view === 'plain') return <PlainView />

  // The same on both consoles.
  const lead = (
    <>
      {/* What a search result, a screen reader and a visitor should lead with:
          who, not which console. */}
      <h1 className="dsi-identity">Issac Ip — CS + Economics at Northeastern</h1>
      {/* The two things a recruiter is most likely here for, ahead of the
          device in the tab order, so nobody has to learn the DSi to get them. */}
      <nav className="dsi-shortcuts" aria-label="Shortcuts">
        <a href={RESUME_PDF} {...newTabProps}>
          Résumé
        </a>
        <ViewLink to="plain">Plain view</ViewLink>
      </nav>
    </>
  )
  const disclaimer = <p className="dsi-disclaimer">{FAN_MADE}</p>

  // The 3D DSi; the 2D one where the browser can't draw it.
  return (
    <HomeConsole
      fallback={
        <main className="dsi-stage" id="main-content">
          <Stage />
          {lead}
          <Device />
          {disclaimer}
        </main>
      }
      footer={disclaimer}
    >
      {lead}
    </HomeConsole>
  )
}
