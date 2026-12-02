import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three'

/**
 * The level's textures, painted at runtime on canvases (no downloaded assets).
 * Every texture is tileable, power-of-two and cached for the page's life: the level
 * is rebuilt on a resize or a theme change, and these never change.
 *
 * Albedo maps are painted light and nearly grey, so the palette colour a mesh
 * multiplies them by (day or night) sets the hue; the detail stays.
 */

// A small seeded generator, so the level is the same every time.
export function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
type Rand = () => number

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const fade = (t: number) => t * t * (3 - 2 * t)

function makeCanvas(w: number, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return { c, x: c.getContext('2d', { willReadFrequently: true })! }
}

/** Tileable value noise on a cx by cy lattice, 0..1. */
function noise(w: number, h: number, cx: number, cy: number, r: Rand) {
  const g = new Float32Array(cx * cy)
  for (let i = 0; i < g.length; i++) g[i] = r()
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const fy = (y / h) * cy
    const y0 = Math.floor(fy)
    const ty = fade(fy - y0)
    const y1 = (y0 + 1) % cy
    for (let x = 0; x < w; x++) {
      const fx = (x / w) * cx
      const x0 = Math.floor(fx)
      const tx = fade(fx - x0)
      const x1 = (x0 + 1) % cx
      out[y * w + x] = mix(mix(g[y0 * cx + x0], g[y0 * cx + x1], tx), mix(g[y1 * cx + x0], g[y1 * cx + x1], tx), ty)
    }
  }
  return out
}

/** Fractal noise: a few octaves summed, 0..1. */
function fbm(w: number, h: number, base: number, octaves: number, r: Rand, aniso = 1) {
  const out = new Float32Array(w * h)
  let amp = 1
  let total = 0
  for (let o = 0; o < octaves; o++) {
    const n = noise(w, h, Math.max(1, Math.round(base * 2 ** o * aniso)), base * 2 ** o, r)
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp
    total += amp
    amp *= 0.5
  }
  for (let i = 0; i < out.length; i++) out[i] /= total
  return out
}

/** Wrapping box blur, in place, twice (close to a gaussian). */
function blur(a: Float32Array, w: number, h: number, rad: number) {
  const tmp = new Float32Array(a.length)
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0
        for (let k = -rad; k <= rad; k++) s += a[y * w + ((x + k + w) % w)]
        tmp[y * w + x] = s / (2 * rad + 1)
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0
        for (let k = -rad; k <= rad; k++) s += tmp[((y + k + h) % h) * w + x]
        a[y * w + x] = s / (2 * rad + 1)
      }
    }
  }
}

/** The grey values (0..1) of a canvas, as a height field. */
function readHeight(c: HTMLCanvasElement) {
  const w = c.width
  const h = c.height
  const d = c.getContext('2d')!.getImageData(0, 0, w, h).data
  const out = new Float32Array(w * h)
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] / 255
  return out
}

function tex(c: HTMLCanvasElement, srgb: boolean, repeat = true) {
  const t = new CanvasTexture(c)
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  t.anisotropy = 8
  return t
}

/** A tangent-space normal map from a height field, wrapping at the edges. */
function normalMap(hgt: Float32Array, w: number, h: number, strength: number) {
  const { c, x } = makeCanvas(w, h)
  const id = x.createImageData(w, h)
  for (let y = 0; y < h; y++) {
    for (let px = 0; px < w; px++) {
      const dx = hgt[y * w + ((px + 1) % w)] - hgt[y * w + ((px - 1 + w) % w)]
      const dy = hgt[((y + 1) % h) * w + px] - hgt[((y - 1 + h) % h) * w + px]
      const nx = -dx * strength
      const ny = dy * strength
      const inv = 1 / Math.hypot(nx, ny, 1)
      const i = (y * w + px) * 4
      id.data[i] = (nx * inv * 0.5 + 0.5) * 255
      id.data[i + 1] = (ny * inv * 0.5 + 0.5) * 255
      id.data[i + 2] = (inv * 0.5 + 0.5) * 255
      id.data[i + 3] = 255
    }
  }
  x.putImageData(id, 0, 0)
  return tex(c, false)
}

/** Fills a canvas pixel by pixel from a function returning r, g, b in 0..1. */
function paint(w: number, h: number, f: (i: number, x: number, y: number) => [number, number, number]) {
  const { c, x } = makeCanvas(w, h)
  const id = x.createImageData(w, h)
  for (let y = 0; y < h; y++) {
    for (let px = 0; px < w; px++) {
      const i = y * w + px
      const [r, g, b] = f(i, px, y)
      id.data[i * 4] = clamp01(r) * 255
      id.data[i * 4 + 1] = clamp01(g) * 255
      id.data[i * 4 + 2] = clamp01(b) * 255
      id.data[i * 4 + 3] = 255
    }
  }
  x.putImageData(id, 0, 0)
  return c
}

/** Runs a draw at a position and at the wrapped copies that spill over a tile's edges. */
function wrapped(size: number, px: number, py: number, reach: number, draw: (x: number, y: number) => void) {
  const xs = [px]
  const ys = [py]
  if (px < reach) xs.push(px + size)
  if (px > size - reach) xs.push(px - size)
  if (py < reach) ys.push(py + size)
  if (py > size - reach) ys.push(py - size)
  for (const x of xs) for (const y of ys) draw(x, y)
}

export interface Maps {
  map?: CanvasTexture
  normalMap?: CanvasTexture
  roughnessMap?: CanvasTexture
}

/** Mown-lawn grass: bright and smooth, with soft alternating stripes and a few paler flecks. No noise to speak of. */
function grass(): Maps {
  const S = 256
  const r = rng(101)
  const albedo = paint(S, S, (_i, _x, y) => {
    const band = Math.floor(y / 32) % 2
    const l = band ? 0.97 : 1
    return [l * 0.98, l, l * 0.9]
  })
  const a = albedo.getContext('2d')!
  for (let i = 0; i < 45; i++) {
    const px = r() * S
    const py = r() * S
    const rad = 2 + r() * 3
    wrapped(S, px, py, 12, (x, y) => {
      a.fillStyle = 'rgba(255,255,230,0.2)'
      a.beginPath(); a.ellipse(x, y, rad * 1.6, rad, 0, 0, Math.PI * 2); a.fill()
    })
  }
  return { map: tex(albedo, true) }
}

/** Hill skin: smooth, with a pattern of soft spots in staggered rows, like a toy. */
function hillSkin(): Maps {
  const S = 256
  const { c, x } = makeCanvas(S)
  x.fillStyle = '#ffffff'
  x.fillRect(0, 0, S, S)
  for (let row = 0; row < 8; row++) {
    for (let k = 0; k < 8; k++) {
      const px = (k + (row % 2 ? 0.5 : 0)) * 32 + 16
      const py = row * 32 + 16
      wrapped(S, px, py, 12, (ax, ay) => {
        x.fillStyle = 'rgba(70,150,60,0.22)'
        x.beginPath(); x.arc(ax, ay, 7.5, 0, Math.PI * 2); x.fill()
      })
    }
  }
  return { map: tex(c, true) }
}

interface BlockOpts {
  size?: number
  seed: number
  rows: number
  /** Block widths as fractions of the tile; a block is picked from these in turn or at random. */
  widths: number[]
  /** Per row, how far the row is shifted, as a fraction of the tile. */
  offset: (row: number) => number
  random: boolean
  mortar: number
  radius: number
  /** Mortar and block base colours, 0..1 grey, plus how much a block's brightness varies. */
  mortarLum: number
  blockLum: number
  vary: number
  tint: number
  chips: number
  grain: number
  roughness?: [number, number]
  strength: number
}

/** Brick, or cut stone: blocks in rows with mortar between, a tint per block, chipped corners; with height, normal and optional roughness. */
function blocks(o: BlockOpts): Maps {
  const S = o.size ?? 512
  const r = rng(o.seed)
  const rowH = S / o.rows
  const grainN = fbm(S, S, 24, 3, r)
  const { c, x } = makeCanvas(S)
  const hc = makeCanvas(S)
  const rc = makeCanvas(S)
  const ml = Math.round(o.mortarLum * 255)
  x.fillStyle = `rgb(${ml},${Math.round(ml * 0.97)},${Math.round(ml * 0.93)})`
  x.fillRect(0, 0, S, S)
  hc.x.fillStyle = '#000'
  hc.x.fillRect(0, 0, S, S)
  rc.x.fillStyle = '#f2f2f2'
  rc.x.fillRect(0, 0, S, S)
  const rrect = (ctx: CanvasRenderingContext2D, px: number, py: number, w: number, h: number, rad: number) => {
    ctx.beginPath()
    ctx.moveTo(px + rad, py)
    ctx.arcTo(px + w, py, px + w, py + h, rad)
    ctx.arcTo(px + w, py + h, px, py + h, rad)
    ctx.arcTo(px, py + h, px, py, rad)
    ctx.arcTo(px, py, px + w, py, rad)
    ctx.closePath()
  }
  for (let row = 0; row < o.rows; row++) {
    // Widths for this row that add up to the tile exactly, so it wraps cleanly.
    const ws: number[] = []
    let sum = 0
    let k = 0
    while (sum < S - 1) {
      const f = o.random ? o.widths[Math.floor(r() * o.widths.length)] : o.widths[k++ % o.widths.length]
      const w = Math.min(Math.round(f * S), S - sum)
      ws.push(w)
      sum += w
    }
    if (ws.length > 1 && ws[ws.length - 1] < S * 0.1) ws[ws.length - 2] += ws.pop() as number
    const shift = Math.round(o.offset(row) * S)
    let px = shift
    for (const w of ws) {
      const lum = o.blockLum + (r() - 0.5) * 2 * o.vary
      const hue = (r() - 0.5) * 2 * o.tint
      const col = `rgb(${Math.round(clamp01(lum * (1 + hue)) * 255)},${Math.round(clamp01(lum) * 255)},${Math.round(clamp01(lum * (1 - hue * 0.8)) * 255)})`
      const bx = px + o.mortar / 2
      const by = row * rowH + o.mortar / 2
      const bw = w - o.mortar
      const bh = rowH - o.mortar
      const bump = 0.65 + r() * 0.3
      const rough = o.roughness ? o.roughness[0] + r() * (o.roughness[1] - o.roughness[0]) : 0
      wrapped(S, bx, by, w + 2, (ax, ay) => {
        x.fillStyle = col
        rrect(x, ax, ay, bw, bh, o.radius)
        x.fill()
        hc.x.fillStyle = `rgb(${Math.round(bump * 255)},${Math.round(bump * 255)},${Math.round(bump * 255)})`
        rrect(hc.x, ax, ay, bw, bh, o.radius)
        hc.x.fill()
        if (o.roughness) {
          rc.x.fillStyle = `rgb(0,${Math.round(rough * 255)},0)`
          rrect(rc.x, ax, ay, bw, bh, o.radius)
          rc.x.fill()
        }
        // A lit top edge and a shaded bottom edge, so each block reads as slightly domed.
        x.fillStyle = 'rgba(255,255,255,0.16)'
        x.fillRect(ax + o.radius, ay + 2, bw - 2 * o.radius, 3)
        x.fillStyle = 'rgba(0,0,0,0.14)'
        x.fillRect(ax + o.radius, ay + bh - 5, bw - 2 * o.radius, 3)
        // Chips knocked out of the corners, down to the mortar.
        for (let n = 0; n < o.chips; n++) {
          if (r() < 0.55) continue
          const cx0 = ax + (r() < 0.5 ? 0 : bw)
          const cy0 = ay + (r() < 0.5 ? 0 : bh)
          const cr = 4 + r() * 9
          x.fillStyle = `rgb(${ml},${Math.round(ml * 0.97)},${Math.round(ml * 0.93)})`
          x.beginPath()
          x.moveTo(cx0, cy0)
          x.lineTo(cx0 + (cx0 > ax ? -cr : cr), cy0 + r() * 3)
          x.lineTo(cx0 + r() * 3, cy0 + (cy0 > ay ? -cr : cr))
          x.closePath()
          x.fill()
          hc.x.fillStyle = '#000'
          hc.x.beginPath()
          hc.x.moveTo(cx0, cy0)
          hc.x.lineTo(cx0 + (cx0 > ax ? -cr : cr), cy0)
          hc.x.lineTo(cx0, cy0 + (cy0 > ay ? -cr : cr))
          hc.x.closePath()
          hc.x.fill()
        }
      })
      px += w
    }
  }
  // Grain over everything, plus a few hairline cracks.
  const id = x.getImageData(0, 0, S, S)
  for (let i = 0; i < S * S; i++) {
    const g = 1 + (grainN[i] - 0.5) * 2 * o.grain + (r() - 0.5) * o.grain * 0.8
    id.data[i * 4] = clamp01((id.data[i * 4] / 255) * g) * 255
    id.data[i * 4 + 1] = clamp01((id.data[i * 4 + 1] / 255) * g) * 255
    id.data[i * 4 + 2] = clamp01((id.data[i * 4 + 2] / 255) * g) * 255
  }
  x.putImageData(id, 0, 0)
  const h = readHeight(hc.c)
  blur(h, S, S, 2)
  for (let i = 0; i < h.length; i++) h[i] += (grainN[i] - 0.5) * 0.12
  const out: Maps = { map: tex(c, true), normalMap: normalMap(h, S, S, o.strength) }
  if (o.roughness) {
    const rd = rc.x.getImageData(0, 0, S, S)
    for (let i = 0; i < S * S; i++) rd.data[i * 4 + 1] = clamp01(rd.data[i * 4 + 1] / 255 + (grainN[i] - 0.5) * 0.15) * 255
    rc.x.putImageData(rd, 0, 0)
    out.roughnessMap = tex(rc.c, false)
  }
  return out
}

/** Rounded rock: a few smooth bands of lighter and darker stone, no cracks. */
function rock(): Maps {
  const S = 256
  const r = rng(303)
  const wob = fbm(S, S, 2, 2, r)
  const layers = [1, 0.86, 0.96, 0.8, 0.92, 0.84]
  const albedo = paint(S, S, (i, _x, py) => {
    const v = ((py + wob[i] * 25) / S) * 6
    const l = layers[((Math.floor(v) % 6) + 6) % 6]
    return [l * 1.02, l * 0.98, l * 0.93]
  })
  return { map: tex(albedo, true) }
}

/** Wood planks laid along u: flat warm colour, a dark seam between planks and a few clean grain lines. */
function wood(): Maps {
  const S = 256
  const r = rng(404)
  const plankH = S / 4
  const tints = [1, 0.92, 1.05, 0.96]
  const albedo = paint(S, S, (_i, _x, py) => {
    const p = Math.floor(py / plankH)
    const inP = py - p * plankH
    const seam = inP < 3 ? 0.55 : 1
    const l = 0.9 * tints[p] * seam
    return [l, l * 0.82, l * 0.6]
  })
  const a = albedo.getContext('2d')!
  a.lineCap = 'round'
  for (let p = 0; p < 4; p++) {
    for (let n = 0; n < 4; n++) {
      const y = p * plankH + 9 + r() * (plankH - 18)
      const x0 = r() * S
      a.strokeStyle = 'rgba(110,64,28,0.28)'
      a.lineWidth = 1.5
      for (const ox of [0, -S]) {
        a.beginPath()
        a.moveTo(x0 + ox, y)
        a.bezierCurveTo(x0 + ox + 30, y - 3, x0 + ox + 60, y + 3, x0 + ox + 95 + r() * 40, y)
        a.stroke()
      }
    }
  }
  return { map: tex(albedo, true) }
}

/** A gold block's face: bevelled frame, four rivets and an embossed sun. */
function goldBlock(): Maps {
  const S = 512
  const r = rng(505)
  const { c, x } = makeCanvas(S)
  const hc = makeCanvas(S)
  const g = x.createLinearGradient(0, 0, S, S)
  g.addColorStop(0, '#fff0a8')
  g.addColorStop(0.5, '#f1bf2c')
  g.addColorStop(1, '#c98a14')
  x.fillStyle = g
  x.fillRect(0, 0, S, S)
  hc.x.fillStyle = '#000'
  hc.x.fillRect(0, 0, S, S)
  // The frame: a raised border, lit from the upper left.
  const B = 46
  x.fillStyle = 'rgba(255,248,200,0.75)'
  x.beginPath()
  x.moveTo(0, 0); x.lineTo(S, 0); x.lineTo(S - B, B); x.lineTo(B, B); x.lineTo(B, S - B); x.lineTo(0, S)
  x.closePath(); x.fill()
  x.fillStyle = 'rgba(120,70,0,0.55)'
  x.beginPath()
  x.moveTo(S, S); x.lineTo(0, S); x.lineTo(B, S - B); x.lineTo(S - B, S - B); x.lineTo(S - B, B); x.lineTo(S, 0)
  x.closePath(); x.fill()
  hc.x.fillStyle = '#777'
  hc.x.fillRect(0, 0, S, S)
  hc.x.fillStyle = '#222'
  hc.x.fillRect(B, B, S - 2 * B, S - 2 * B)
  // The inner panel, a touch darker toward its edges.
  const rg = x.createRadialGradient(S / 2, S / 2, 20, S / 2, S / 2, S * 0.5)
  rg.addColorStop(0, 'rgba(255,225,110,0.3)')
  rg.addColorStop(1, 'rgba(160,100,10,0.28)')
  x.fillStyle = rg
  x.fillRect(B, B, S - 2 * B, S - 2 * B)
  // Rivets in the four corners of the frame.
  for (const [rx, ry] of [[B / 2 + 3, B / 2 + 3], [S - B / 2 - 3, B / 2 + 3], [B / 2 + 3, S - B / 2 - 3], [S - B / 2 - 3, S - B / 2 - 3]]) {
    const rv = x.createRadialGradient(rx - 5, ry - 5, 1, rx, ry, 17)
    rv.addColorStop(0, '#fffbe0')
    rv.addColorStop(0.45, '#e9b42a')
    rv.addColorStop(1, '#8a5a08')
    x.fillStyle = rv
    x.beginPath(); x.arc(rx, ry, 16, 0, Math.PI * 2); x.fill()
    hc.x.fillStyle = '#fff'
    hc.x.beginPath(); hc.x.arc(rx, ry, 15, 0, Math.PI * 2); hc.x.fill()
  }
  // The sun: a disc with twelve rays, drawn dark and light offset first so it looks pressed in relief.
  const sun = (ctx: CanvasRenderingContext2D, ox: number, oy: number, fill: string, hfill?: boolean) => {
    ctx.fillStyle = fill
    ctx.save()
    ctx.translate(S / 2 + ox, S / 2 + oy)
    ctx.beginPath()
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 - Math.PI / 2
      const rad = i % 2 ? 78 : 150
      ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad)
    }
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.arc(0, 0, hfill ? 76 : 84, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  sun(x, 5, 6, 'rgba(110,60,0,0.6)')
  sun(x, -3, -4, 'rgba(255,250,210,0.8)')
  const sg = x.createRadialGradient(S / 2 - 20, S / 2 - 24, 4, S / 2, S / 2, 150)
  sg.addColorStop(0, '#ffe680')
  sg.addColorStop(1, '#e2a420')
  sun(x, 0, 0, sg as unknown as string)
  x.fillStyle = 'rgba(190,120,10,0.55)'
  x.beginPath(); x.arc(S / 2, S / 2, 42, 0, Math.PI * 2); x.fill()
  sun(hc.x, 0, 0, '#fff')
  hc.x.fillStyle = '#bbb'
  hc.x.beginPath(); hc.x.arc(S / 2, S / 2, 42, 0, Math.PI * 2); hc.x.fill()
  // Fine brushed scratches.
  x.lineWidth = 1
  for (let n = 0; n < 160; n++) {
    x.strokeStyle = `rgba(${r() < 0.5 ? '255,255,255' : '120,70,0'},0.06)`
    const y = r() * S
    x.beginPath(); x.moveTo(r() * S, y); x.lineTo(r() * S, y + (r() - 0.5) * 6); x.stroke()
  }
  const h = readHeight(hc.c)
  blur(h, S, S, 2)
  return { map: tex(c, true, false), normalMap: normalMap(h, S, S, 5) }
}

/** A coin face: a gold disc, a plain rim and an embossed spiral. */
function coinFace() {
  const S = 256
  const { c, x } = makeCanvas(S)
  const g = x.createRadialGradient(S * 0.4, S * 0.35, 8, S / 2, S / 2, S * 0.55)
  g.addColorStop(0, '#fff3b0')
  g.addColorStop(0.55, '#f6c82f')
  g.addColorStop(1, '#c58a12')
  x.fillStyle = g
  x.fillRect(0, 0, S, S)
  x.strokeStyle = 'rgba(150,90,5,0.85)'
  x.lineWidth = 10
  x.beginPath(); x.arc(S / 2, S / 2, S * 0.43, 0, Math.PI * 2); x.stroke()
  const spiral = (ox: number, oy: number, stroke: string, w: number) => {
    x.strokeStyle = stroke
    x.lineWidth = w
    x.lineCap = 'round'
    x.beginPath()
    for (let i = 0; i <= 140; i++) {
      const t = (i / 140) * Math.PI * 5.2
      const rad = 7 + t * 6.2
      const px = S / 2 + ox + Math.cos(t) * rad
      const py = S / 2 + oy + Math.sin(t) * rad
      if (i) x.lineTo(px, py)
      else x.moveTo(px, py)
    }
    x.stroke()
  }
  spiral(3, 4, 'rgba(120,70,0,0.6)', 17)
  spiral(-2, -2, 'rgba(255,250,210,0.8)', 17)
  spiral(0, 0, '#eeb523', 15)
  return tex(c, true, false)
}

/** The moon: a pale disc with soft darker seas and a few craters. */
function moonFace() {
  const S = 256
  const r = rng(808)
  const { c, x } = makeCanvas(S)
  x.fillStyle = '#efe8cc'
  x.fillRect(0, 0, S, S)
  for (let i = 0; i < 9; i++) {
    const px = S * (0.2 + r() * 0.6)
    const py = S * (0.2 + r() * 0.6)
    const rad = 16 + r() * 34
    const g = x.createRadialGradient(px, py, 0, px, py, rad)
    g.addColorStop(0, 'rgba(150,140,110,0.34)')
    g.addColorStop(1, 'rgba(150,140,110,0)')
    x.fillStyle = g
    x.fillRect(px - rad, py - rad, rad * 2, rad * 2)
  }
  for (let i = 0; i < 16; i++) {
    const px = S * (0.12 + r() * 0.76)
    const py = S * (0.12 + r() * 0.76)
    const rad = 4 + r() * 11
    x.fillStyle = 'rgba(120,112,88,0.28)'
    x.beginPath(); x.arc(px, py, rad, 0, Math.PI * 2); x.fill()
    x.fillStyle = 'rgba(255,252,235,0.45)'
    x.beginPath(); x.arc(px - rad * 0.22, py - rad * 0.22, rad * 0.78, 0, Math.PI * 2); x.fill()
  }
  return tex(c, true, false)
}

/** The stream's skin: bright blue with simple white ripple lines, tileable. */
function water(): Maps {
  const S = 256
  const r = rng(606)
  const { c, x } = makeCanvas(S)
  const g = x.createLinearGradient(0, 0, 0, S)
  g.addColorStop(0, '#3aa6f2')
  g.addColorStop(0.5, '#2f98ea')
  g.addColorStop(1, '#3aa6f2')
  x.fillStyle = g
  x.fillRect(0, 0, S, S)
  x.lineCap = 'round'
  for (let i = 0; i < 20; i++) {
    const px = r() * S
    const py = r() * S
    const len = 25 + r() * 35
    x.strokeStyle = `rgba(255,255,255,${0.55 + r() * 0.35})`
    x.lineWidth = 2 + r() * 1.5
    for (const ox of [0, -S]) {
      for (const oy of [0, -S, S]) {
        x.beginPath()
        x.moveTo(px + ox, py + oy)
        x.bezierCurveTo(px + ox + len * 0.3, py + oy - 4.5, px + ox + len * 0.7, py + oy + 4.5, px + ox + len, py + oy)
        x.stroke()
      }
    }
  }
  return { map: tex(c, true) }
}

/** Falling water: wide, smooth bands of two blues with a few soft white stripes, tileable top to bottom. */
function fall() {
  const W = 256
  const H = 512
  const r = rng(707)
  const { c, x } = makeCanvas(W, H)
  x.fillStyle = '#58b9f4'
  x.fillRect(0, 0, W, H)
  // Wide soft bands, running down.
  for (let i = 0; i < 6; i++) {
    const px = (i / 6) * W + (r() - 0.5) * 12
    const w = 22 + r() * 22
    const g = x.createLinearGradient(px, 0, px + w, 0)
    g.addColorStop(0, 'rgba(120,205,250,0)')
    g.addColorStop(0.5, 'rgba(150,222,252,0.85)')
    g.addColorStop(1, 'rgba(120,205,250,0)')
    x.fillStyle = g
    x.fillRect(px, 0, w, H)
  }
  // A few broad white streaks with soft sides, long enough to read as flow.
  for (let i = 0; i < 5; i++) {
    const px = r() * W
    const w = 8 + r() * 8
    const py = r() * H
    const len = 140 + r() * 120
    for (const oy of [0, -H, H]) {
      const g = x.createLinearGradient(px, 0, px + w, 0)
      g.addColorStop(0, 'rgba(255,255,255,0)')
      g.addColorStop(0.5, 'rgba(255,255,255,0.85)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      x.fillStyle = g
      x.fillRect(px, py + oy, w, len)
    }
  }
  return tex(c, true)
}

/** A soft round dot: white (mist) or black (a blob shadow) fading to clear. */
function soft(rgb: string, inner: number, size = 128) {
  const { c, x } = makeCanvas(size)
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, `rgba(${rgb},${inner})`)
  g.addColorStop(0.55, `rgba(${rgb},${inner * 0.5})`)
  g.addColorStop(1, `rgba(${rgb},0)`)
  x.fillStyle = g
  x.fillRect(0, 0, size, size)
  return tex(c, true, false)
}

/** The DSi's shadow: a firm core that fades out over its last third, so it reads at a glance. */
function shadowPlateau() {
  const size = 128
  const { c, x } = makeCanvas(size)
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.55, 'rgba(255,255,255,0.92)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, size, size)
  return tex(c, true, false)
}

export interface LevelTextures {
  grass: Maps
  brick: Maps
  stone: Maps
  rock: Maps
  wood: Maps
  gold: Maps
  coin: CanvasTexture
  moon: CanvasTexture
  water: Maps
  hill: Maps
  fall: CanvasTexture
  mist: CanvasTexture
  blob: CanvasTexture
  dsiShadow: CanvasTexture
}

let cached: LevelTextures | null = null
/** Paints every texture once; the page keeps them for its life. */
export function levelTextures(): LevelTextures {
  if (cached) return cached
  cached = {
    grass: grass(),
    brick: blocks({
      seed: 202, size: 256, rows: 4, widths: [0.5], offset: row => (row % 2 ? 0.25 : 0), random: false, mortar: 8, radius: 7,
      mortarLum: 0.58, blockLum: 0.97, vary: 0.015, tint: 0.01, chips: 0, grain: 0.0, strength: 2.2,
    }),
    stone: blocks({
      seed: 212, size: 256, rows: 8, widths: [0.14, 0.2, 0.26, 0.17], offset: row => (row % 3) * 0.11, random: true, mortar: 4, radius: 3,
      mortarLum: 0.7, blockLum: 0.97, vary: 0.04, tint: 0.03, chips: 0, grain: 0.0, strength: 1.4,
    }),
    rock: rock(),
    wood: wood(),
    gold: goldBlock(),
    coin: coinFace(),
    moon: moonFace(),
    water: water(),
    hill: hillSkin(),
    fall: fall(),
    mist: soft('255,255,255', 0.55),
    blob: soft('255,255,255', 0.8),
    dsiShadow: shadowPlateau(),
  }
  return cached
}
