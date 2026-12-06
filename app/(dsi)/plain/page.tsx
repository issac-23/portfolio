import PlainView from '@/components/dsi/PlainView'

// /?view=plain is rewritten here (next.config.js), so plain view arrives as
// plain view, a ?view=plain link can be shared as is, and / stays static.
export default function PlainPage() {
  return <PlainView />
}
