/**
 * The DSi's launch: the selected icon blows up past the edges of both screens
 * at once, its corners squaring off as it goes, the screens flash white, and
 * the app is already there when the white clears.
 *
 * Both screens is the detail that sells it. The icon lives on the lower
 * screen, but the real thing grows straight up through the hinge into the top
 * one, as if the two screens were one surface with a gap in it. So each
 * screen gets its own copy of the icon, positioned where the icon sits
 * relative to that screen, and both scale from the same point. The top copy
 * starts below its screen's edge and grows into view.
 *
 * Everything is drawn into the shell's .dsi-fx layers, never into the app, so
 * the swap underneath cannot take the animation with it. Every node it adds
 * is removed again, even if an animation is interrupted.
 */

const GROW_MS = 340
const FLASH_IN_MS = 110
const FLASH_OUT_MS = 240

// Every screen's layer on the page. There is one console per page, and the 3D
// lab draws each screen in its own .dsi-device, so looking inside only the
// device `from` sits in would find just the one screen. ScreenSurface.tsx
// draws these layers and the devices around them.
function fxLayers(from: Element): HTMLElement[] {
  if (!from.closest('.dsi-device')) return []
  return Array.from(document.querySelectorAll<HTMLElement>('.dsi-device .dsi-fx'))
}

function flash(layer: HTMLElement) {
  const white = document.createElement('div')
  white.className = 'dsi-fx-flash'
  layer.appendChild(white)
  return white
}

async function fadeOut(nodes: HTMLElement[]) {
  await Promise.all(
    nodes.map(n => n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FLASH_OUT_MS, easing: 'ease-out', fill: 'forwards' }).finished),
  )
}

// Only the nodes this transition drew. Input is live again from the swap, so
// a second transition can start while this one is still fading, and must
// not have its white pulled out from under it.
function clear(nodes: HTMLElement[]) {
  for (const n of nodes) n.remove()
}

/**
 * Plays the launch from `icon` and calls `swap` at the white, which is when
 * the app should replace the menu. Without `animate` it just swaps.
 */
export async function playLaunch(icon: HTMLElement, swap: () => void, animate: boolean) {
  const layers = fxLayers(icon)
  if (!animate || !layers.length) return swap()

  const r = icon.getBoundingClientRect()
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  const radius = getComputedStyle(icon).borderRadius

  // The icon only grows on screens in its own device: a .dsi-device is one
  // flat surface (see ScreenSurface.tsx), so their rects share a plane with it.
  // The 3D lab draws each screen as its own transformed device, where rect
  // offsets are projections, so those screens just flash.
  const device = icon.closest('.dsi-device')
  const flat = layers.filter(l => l.closest('.dsi-device') === device)

  // Big enough to cover the farthest corner of either screen from the icon's
  // centre, plus a little so the edges are well past the bezel by the end.
  let reach = 0
  for (const l of flat) {
    const s = l.getBoundingClientRect()
    reach = Math.max(reach, Math.abs(s.left - cx), Math.abs(s.right - cx), Math.abs(s.top - cy), Math.abs(s.bottom - cy))
  }
  const scale = ((reach * 1.08) / Math.min(r.width, r.height)) * 2

  const drawn: HTMLElement[] = []
  try {
    const grows = flat.map(layer => {
      const at = layer.getBoundingClientRect()
      // The rects are on-screen pixels, but the copy is placed in the layer's own.
      // They match on the flat page; the 3D lab draws the screen scaled, so
      // the offsets and size are turned back into layer pixels first.
      const sx = at.width / (layer.offsetWidth || at.width) || 1
      const sy = at.height / (layer.offsetHeight || at.height) || 1
      const copy = icon.cloneNode(true) as HTMLElement
      copy.classList.add('dsi-fx-icon')
      Object.assign(copy.style, {
        left: `${(r.left - at.left) / sx}px`,
        top: `${(r.top - at.top) / sy}px`,
        width: `${r.width / sx}px`,
        height: `${r.height / sy}px`,
      })
      layer.appendChild(copy)
      drawn.push(copy)
      return copy.animate(
        [
          { transform: 'scale(1)', borderRadius: radius },
          { transform: `scale(${scale})`, borderRadius: '0px' },
        ],
        { duration: GROW_MS, easing: 'cubic-bezier(0.55, 0, 0.8, 0.3)', fill: 'forwards' },
      ).finished
    })
    await Promise.all(grows)

    const whites = layers.map(flash)
    drawn.push(...whites)
    await Promise.all(whites.map(w => w.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FLASH_IN_MS, fill: 'forwards' }).finished))

    // Behind the white, so the swap itself is never seen.
    swap()
    clear(drawn.filter(n => n.classList.contains('dsi-fx-icon')))
    await fadeOut(whites)
  } finally {
    clear(drawn)
  }
}

/** Going back home: just the white, out and in, around the swap. */
export async function playReturn(from: Element, swap: () => void, animate: boolean) {
  const layers = fxLayers(from)
  if (!animate || !layers.length) return swap()

  const whites: HTMLElement[] = []
  try {
    whites.push(...layers.map(flash))
    await Promise.all(whites.map(w => w.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FLASH_IN_MS, fill: 'forwards' }).finished))
    swap()
    await fadeOut(whites)
  } finally {
    clear(whites)
  }
}
