'use client'

import { useEffect, useMemo, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Material,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Plane,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  Raycaster,
  SRGBColorSpace,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { levelTextures, rng } from './levelTextures'

/**
 * A little platformer level behind the DSi: a brick path winding away over a
 * grassy meadow, glossy green pipes, floating brick and gold blocks, spinning
 * coins, round hills, snowy mountains, a waterfall feeding a stream (with a plank
 * bridge where the path crosses it), puffy clouds, and a flagpole and a castle at
 * the far end of the path, fading into a bright sky.
 *
 * It is built in its own frame (x right, y up, the path running toward -z)
 * and the whole group is tilted so the camera, which really looks down on the
 * DSi at CAMERA_ELEVATION, sees the level from a shallow angle: a horizon
 * near the top of the view and the ground receding to it. Once the DSi is open
 * the camera is higher and sees mostly the near ground, so that is where the
 * small detail (grass tufts, flowers, rocks, fence, stream) goes.
 *
 * Cheap on purpose: every kind of thing is one InstancedMesh or one merged
 * geometry (about thirty draw calls), the textures are painted once at runtime
 * (levelTextures.ts) and the level lights itself in the shader, so the scene's
 * lights, which are tuned for the black plastic, are never touched. Nothing here
 * has a pointer handler, so clicks and drags go to the DSi.
 */

// The angle the level was laid out for (DsiScene's INTRO_ELEVATION); it is placed for the camera's resting pose, read back from the scene.
const CAMERA_ELEVATION = 0.7
// How far the camera looks down on the level itself.
const GAZE = 0.14
// The level's ground sits this far below the DSi's middle, and is pushed this
// far back along the view, so the device hovers over it.
const GAP = 2.6
const PUSH = 3
// The level is modelled big and drawn at this scale, so it reads as far off next to the DSi.
const SCALE = 0.45
// Where the stream crosses the path, as a z down the level.
const STREAM_Z = -7

// The home page's stage palette, in 3D: a day and a night one.
const DAY = {
  skyTop: '#3d98e4', skyMid: '#86caf6', skyHorizon: '#c4e8fb',
  grass: '#78c05e', grassHi: '#8ccc6c', soil: '#c9926a',
  brick: ['#e0a070', '#d89468', '#d28a5e', '#e2aa7c'],
  pipe: ['#3fb24c', '#38a846'], rim: '#4cc45a',
  hillFar: '#b6dca0', hillNear: '#7fc268', cloud: '#fbfdff',
  flag: '#e0604f', pole: '#f4f7f1', ball: '#f6cf4a',
  rock: ['#bdb6a8', '#aca498', '#c7bfb0', '#a29b8e'],
  bush: ['#4ea648', '#5dba56', '#439a41'],
  flowers: ['#ffffff', '#ffd84a', '#ff82ac', '#ff5a4a', '#a98bff'],
  tuft: ['#5fb04c', '#78c45a', '#8fd468', '#4a9c42'],
  mountain: '#8197bd', snow: '#f7fbff',
  wall: '#efe4cf', roof: '#3f74d4', trim: '#d2bf9b', glass: '#3a4f7a', gate: '#6b5a48',
  water: '#2f9bdc', waterfall: '#ffffff', mist: '#ffffff', wood: '#ffffff', coin: '#ffffff', gold: '#ffffff', stone: '#d6ccb8',
  fill: { sky: [0.56, 0.64, 0.76], ground: [0.34, 0.38, 0.24], sun: [0.98, 0.9, 0.72], rim: [0.55, 0.68, 0.9] },
  sunDir: [-0.45, 0.8, 0.4], coinGlow: 0, windowGlow: 0, shadow: 0.42,
}
const NIGHT: typeof DAY = {
  skyTop: '#070c1a', skyMid: '#0d1830', skyHorizon: '#1b2d52',
  grass: '#4a8c78', grassHi: '#245036', soil: '#5a5470',
  brick: ['#8a6a62', '#7e605a', '#745a52', '#90706a'],
  pipe: ['#2f9a74', '#2a8c6a'], rim: '#3aa886',
  hillFar: '#37677a', hillNear: '#2c6a5e', cloud: '#2d3a5a',
  flag: '#b0605c', pole: '#bcc7da', ball: '#d6b64a',
  rock: ['#6e7488', '#656b80', '#767c92', '#5f6579'],
  bush: ['#2d7a62', '#338a6c', '#276c58'],
  flowers: ['#aeb8d8', '#c9bb5a', '#c4709a', '#c45e56', '#8a78d6'],
  tuft: ['#3f8a78', '#4c9a84', '#5aa890', '#357868'],
  mountain: '#4a5f94', snow: '#c4d2f0',
  wall: '#8d92b0', roof: '#34498f', trim: '#6c7090', glass: '#ffd27a', gate: '#2b2a3a',
  water: '#1f4f96', waterfall: '#8fb8f0', mist: '#9fb6e0', wood: '#7e88ae', coin: '#ffffff', gold: '#ffffff', stone: '#9097b4',
  fill: { sky: [0.17, 0.25, 0.46], ground: [0.07, 0.1, 0.17], sun: [0.34, 0.44, 0.78], rim: [0.25, 0.42, 0.8] },
  sunDir: [0.4, 0.78, 0.3], coinGlow: 0.5, windowGlow: 1, shadow: 0.5,
}
const STAR = '#c8d3ea'
const MOON = '#e6dfbf'

/** A screen rectangle in NDC: x0, y0, x1, y1. */
type Rect = [number, number, number, number]
const overlaps = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
const within = (a: Rect, b: Rect) => a[0] >= b[0] && a[2] <= b[2] && a[1] >= b[1] && a[3] <= b[3]
const around = (x: number, y: number, w: number, h: number): Rect => [x - w, y - h, x + w, y + h]

type Item = { p: [number, number, number]; s?: [number, number, number]; ry?: number; color?: string }

/** What the camera sees, in the level's own units: its height and distance, and how wide the view is per unit of depth. */
interface View {
  camY: number
  camZ: number
  tanH: number
  /** 0 for a tall window, where the DSi covers the middle and the level shows above and below it, to 1 for a wide one, where it shows at the sides. */
  wide: number
}
const smooth = (t: number) => {
  const k = Math.max(0, Math.min(1, t))
  return k * k * (3 - 2 * k)
}

/** One InstancedMesh for a list of items. */
function instanced(geo: BufferGeometry, mat: Material, items: Item[]) {
  const mesh = new InstancedMesh(geo, mat, Math.max(1, items.length))
  mesh.count = items.length
  writeItems(mesh, items)
  const col = new Color()
  items.forEach((it, i) => mesh.setColorAt(i, col.set(it.color ?? '#ffffff')))
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.frustumCulled = false
  return mesh
}

const _m = new Matrix4()
const _q = new Quaternion()
const _p = new Vector3()
const _s = new Vector3()
const UP = new Vector3(0, 1, 0)
function writeItems(mesh: InstancedMesh, items: Item[]) {
  items.forEach((it, i) => {
    const s = it.s ?? [1, 1, 1]
    _m.compose(_p.set(...it.p), _q.setFromAxisAngle(UP, it.ry ?? 0), _s.set(s[0], s[1], s[2]))
    mesh.setMatrixAt(i, _m)
  })
  mesh.instanceMatrix.needsUpdate = true
}

const TANV = Math.tan((15 * Math.PI) / 180)
const SING = Math.sin(GAZE)
const COSG = Math.cos(GAZE)
/** Where the horizon is on screen (NDC y). */
const HORIZON = Math.tan(GAZE) / TANV

function skyTexture(dark: boolean) {
  const P = dark ? NIGHT : DAY
  const c = document.createElement('canvas')
  c.width = 2
  c.height = 256
  const x = c.getContext('2d')!
  const g = x.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, P.skyTop)
  g.addColorStop(0.13, P.skyMid)
  g.addColorStop(0.27, P.skyHorizon)
  g.addColorStop(1, P.skyHorizon)
  x.fillStyle = g
  x.fillRect(0, 0, 2, 256)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

/** Paints a colour per vertex from a function of position and normal. */
function paintVertices<T extends BufferGeometry>(g: T, f: (p: Vector3, n: Vector3) => [number, number, number]) {
  const pos = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const c = new Float32Array(pos.count * 3)
  const p = new Vector3()
  const n = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    const [r, gg, b] = f(p.fromBufferAttribute(pos, i), n.fromBufferAttribute(nor, i))
    c[i * 3] = r
    c[i * 3 + 1] = gg
    c[i * 3 + 2] = b
  }
  g.setAttribute('color', new Float32BufferAttribute(c, 3))
  return g
}
const flatColor = <T extends BufferGeometry>(g: T, v = 1) => paintVertices(g, () => [v, v, v])
/** A darker underside and base, a lit top: the soft ambient shading the lights alone do not give. */
const bakeAO = <T extends BufferGeometry>(g: T, floor = 0.62) => paintVertices(g, (p, n) => {
  const v = floor + (1 - floor) * smooth(0.5 + n.y * 0.6)
  return [v, v, v]
})
const scaleUV = <T extends BufferGeometry>(g: T, u: number, v = u) => {
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v)
  uv.needsUpdate = true
  return g
}
const tint = (g: BufferGeometry, color: string) => {
  const c = new Color(color)
  const a = g.getAttribute('color')
  for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i) * c.r, a.getY(i) * c.g, a.getZ(i) * c.b)
  return g
}

/** The level's own lighting, injected into its materials: a sky and ground fill, a sun or moon, and a soft rim. The DSi, which shares the scene, never sees it. */
interface LightU {
  uSky: { value: Color }
  uGround: { value: Color }
  uSun: { value: Color }
  uRim: { value: Color }
  uSunDir: { value: Vector3 }
  uToLevel: { value: Matrix3 }
}
function litShader<M extends MeshStandardMaterial>(m: M, u: LightU, ibl = false) {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u)
    // Matte things skip the environment lookups (the costly part of a standard shader); glossy ones keep them for their reflections.
    sh.fragmentShader = (ibl ? sh.fragmentShader : sh.fragmentShader.replace('#include <lights_fragment_maps>', ''))
      .replace('void main() {', 'uniform vec3 uSky;\nuniform vec3 uGround;\nuniform vec3 uSun;\nuniform vec3 uRim;\nuniform vec3 uSunDir;\nuniform mat3 uToLevel;\nvoid main() {')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec3 wn = normalize(uToLevel * inverseTransformDirection(normal, viewMatrix));
          float up = wn.y * 0.5 + 0.5;
          vec3 add = mix(uGround, uSky, up);
          add += uSun * max(dot(wn, uSunDir), 0.0);
          float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
          add += uRim * rimF * (0.3 + 0.7 * up);
          totalEmissiveRadiance += diffuseColor.rgb * add * (1.0 - metalnessFactor);
        }`,
      )
  }
  m.customProgramCacheKey = () => (ibl ? 'level-lit-ibl' : 'level-lit')
  return m
}

function build(still: boolean, v: View, dark: boolean, tilt: number) {
  const P = dark ? NIGHT : DAY
  const T = levelTextures()
  const root = new Group()
  // A point at this fraction of the screen's half-width (-1 left, 1 right), at depth z down the level.
  const across = (f: number, z: number) => f * v.tanH * (v.camZ - z)
  // A point at screen position (nx, ny) in NDC, t units out along the view, and back again.
  const screenAt = (nx: number, ny: number, t: number): [number, number, number] => [
    nx * v.tanH * t,
    v.camY + t * (ny * TANV * COSG - SING),
    v.camZ - t * (ny * TANV * SING + COSG),
  ]
  const toScreen = (p: [number, number, number]) => {
    const dy = p[1] - v.camY
    const dz = p[2] - v.camZ
    const t = -dy * SING - dz * COSG
    return { x: p[0] / (t * v.tanH), y: (dy * COSG - dz * SING) / (t * TANV), t }
  }
  // Where the open DSi covers the screen (NDC): the lid over the base, fitted the way DsiScene fits it.
  const A = v.tanH / TANV
  const halfX0 = (1.17 * 0.9) / A
  const halfX = Math.min(0.97, halfX0)
  const halfY = halfX0 > 0.97 ? (0.97 * A) / 1.17 : 0.9
  const deviceRects = (mx: number, my: number): Rect[] => [
    [-0.83 * halfX - mx, -0.04 - my, 0.83 * halfX + mx, halfY + my],
    [-halfX - mx, -halfY - my, halfX + mx, -0.04 + my],
  ]
  // The path hugs the right gutter of a wide window, so it stays in view beside the DSi
  // and recedes to the horizon; on a tall one it runs up the middle and bends right at the far end.
  const FZ = -125
  const f0 = v.wide * 0.95
  const f1 = v.wide * 0.66 + (1 - v.wide) * 0.5
  const pathX = (z: number) => across(f0 + (f1 - f0) * smooth(-z / -FZ), z) + (1.6 - 0.7 * v.wide) * Math.sin(z * 0.11)
  const pathRy = (z: number) => {
    const dz = 0.1
    return Math.atan2(pathX(z - dz) - pathX(z + dz), -2 * dz)
  }
  // The waterfall pours off a cliff at the stream's head, on the left.
  const fallX = across(-0.6, -50)
  // The stream wanders across the meadow; the bridge is where the path meets it.
  const streamZ = (x: number) => STREAM_Z + 1.5 * Math.sin(x * 0.075 + 0.8) + 0.8 * Math.sin(x * 0.19)
  const STREAM_W = 1.9
  let bridgeZ = STREAM_Z
  for (let z = 14, best = Infinity; z > -30; z -= 0.05) {
    const d = Math.abs(z - streamZ(pathX(z)))
    if (d < best) (best = d), (bridgeZ = z)
  }
  // The flag: on a wide window it stands on the ground at the road's end; on a tall one, where
  // the DSi hides everything near the horizon, it stands on a far hill that rises into the sky above it.
  const flagDepth = v.camZ - FZ
  const flagBase = (1 - v.wide) * (v.camY + flagDepth * Math.tan((1.1 * Math.PI) / 180))
  const poleH = v.wide > 0.5 ? 14.6 : 8
  const toDispose: { dispose(): void }[] = []
  const track = <T extends { dispose(): void }>(o: T) => (toDispose.push(o), o)
  const U: LightU = {
    uSky: { value: new Color().setRGB(...(P.fill.sky as [number, number, number])) },
    uGround: { value: new Color().setRGB(...(P.fill.ground as [number, number, number])) },
    uSun: { value: new Color().setRGB(...(P.fill.sun as [number, number, number])) },
    uRim: { value: new Color().setRGB(...(P.fill.rim as [number, number, number])).multiplyScalar(0.55) },
    uSunDir: { value: new Vector3(...P.sunDir).normalize() },
    uToLevel: { value: new Matrix3().setFromMatrix4(new Matrix4().makeRotationX(-tilt)) },
  }
  const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0], ibl = false) => litShader(track(new MeshStandardMaterial({ toneMapped: false, envMapIntensity: 0.12, ...o })), U, ibl)
  // Materials, each with the maps painted for it.
  const grassMat = std({ vertexColors: true, map: T.grass.map, normalMap: T.grass.normalMap, normalScale: new Vector2(0.8, 0.8), roughness: 0.95 })
  const bladeMat = std({ vertexColors: true, side: DoubleSide, roughness: 0.9 })
  const brickMat = std({ map: T.brick.map, normalMap: T.brick.normalMap, normalScale: new Vector2(1.1, 1.1), roughnessMap: T.brick.roughnessMap, roughness: 1 })
  const rockMat = std({ map: T.rock.map, normalMap: T.rock.normalMap, roughness: 0.92, flatShading: false })
  const woodMat = std({ map: T.wood.map, normalMap: T.wood.normalMap, color: P.wood, roughness: 0.82 })
  const goldMat = std({ map: T.gold.map, normalMap: T.gold.normalMap, normalScale: new Vector2(1.2, 1.2), metalness: 0.7, roughness: 0.3, envMapIntensity: 1.1, emissive: new Color('#f6c030'), emissiveIntensity: P.coinGlow * 0.15 }, true)
  const coinMat = std({ map: T.coin, metalness: 0.8, roughness: 0.3, envMapIntensity: 2.4, emissive: new Color('#f6c030'), emissiveIntensity: 0.14 + P.coinGlow * 0.35 }, true)
  const pipeMat = litShader(track(new MeshPhysicalMaterial({ toneMapped: false, vertexColors: true, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.85 })), U, true)
    const castleMat = std({ map: T.stone.map, normalMap: T.stone.normalMap, vertexColors: true, roughness: 0.9 })
  const mountainMat = std({ vertexColors: true, flatShading: true, roughness: 0.95, envMapIntensity: 0.05 })
  const flagMat = std({ vertexColors: true, side: DoubleSide, roughness: 0.45, metalness: 0.25, envMapIntensity: 0.5 }, true)
  const waterMat = std({ vertexColors: true, color: P.water, normalMap: T.ripples.normalMap, normalScale: new Vector2(0.7, 0.7), roughness: 0.22, metalness: 0.05, envMapIntensity: 0.4 }, true)
  const fallMat = track(new MeshBasicMaterial({ map: T.fall, color: P.waterfall, toneMapped: false }))
  const windowMat = track(new MeshBasicMaterial({ color: P.glass, toneMapped: false }))
  const shadowMat = track(new MeshBasicMaterial({ map: T.blob, transparent: true, opacity: P.shadow, depthWrite: false, toneMapped: false, color: '#10201a', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
  shadowMat.forceSinglePass = true
  const flat = track(new MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: DoubleSide }))
  const instances: InstancedMesh[] = []
  const add = (geo: BufferGeometry, mat: Material, items: Item[]) => {
    track(geo)
    const m = instanced(geo, mat, items)
    instances.push(m)
    root.add(m)
    return m
  }
  const box = (g = new BoxGeometry(1, 1, 1)) => bakeAO(g, 0.7)

  // The meadow: a patched, textured grass top over a layer of soil rock, running far off.
  const LEN = 170
  const gr = rng(5)
  const grassGeo = track(new PlaneGeometry(240, LEN, 80, 68))
  grassGeo.rotateX(-Math.PI / 2)
  grassGeo.translate(0, 0, 9 - LEN / 2)
  {
    // Big soft patches of lighter and darker grass, from a few overlapping bumps.
    const bumps = Array.from({ length: 110 }, () => ({ x: (gr() - 0.5) * 240, z: 9 - gr() * LEN, r: 5 + gr() * 14, k: gr() < 0.5 ? 1 : -1 }))
    const gc = new Color(P.grass)
    const hi = new Color(P.grassHi)
    const mixc = new Color()
    paintVertices(scaleUV(grassGeo, 240 / 7, LEN / 7), p => {
      let t = 0
      for (const b of bumps) t += b.k * Math.max(0, 1 - Math.hypot(p.x - b.x, p.z - b.z) / b.r) ** 2
      mixc.copy(gc).lerp(hi, 0.5 + Math.max(-0.5, Math.min(0.5, t * 0.6)))
      return [mixc.r, mixc.g, mixc.b]
    })
  }
  const ground = new Mesh(grassGeo, grassMat)
  root.add(ground)
  add(box(), rockMat, [{ p: [0, -2.6, 9 - LEN / 2], s: [240, 4, LEN], color: P.soil }])

  // The brick path, laid in tiles that follow the bends (and stopping short of the stream, where the bridge goes).
  const bricks: Item[] = []
  const r = rng(7)
  const inStream = (x: number, z: number, pad: number) => Math.abs(z - streamZ(x)) < STREAM_W + pad
  const stones: Item[] = []
  const posts: Item[] = []
  const rails: Item[] = []
  for (let z = 8; z > FZ - 4; z -= 1.25) {
    const ry = pathRy(z)
    const cx = pathX(z)
    if (inStream(cx, z, 1.4)) continue
    for (let k = -1.5; k <= 1.5; k += 1) {
      bricks.push({
        p: [cx + k * Math.cos(ry), 0.1, z - k * Math.sin(ry)],
        s: [0.97, 0.22, 1.2],
        ry,
        color: P.brick[Math.floor(r() * P.brick.length)],
      })
    }
    // Edge stones either side of the path, a little different each time.
    for (const side of [-1, 1]) {
      const sz = 0.75 + r() * 0.55
      const off = side * (2.35 + r() * 0.12)
      stones.push({ p: [cx + off * Math.cos(ry), 0.08, z - off * Math.sin(ry)], s: [0.5 * sz, 0.32 * sz, 0.46 * sz], ry: r() * 6, color: P.rock[Math.floor(r() * P.rock.length)] })
    }
  }

  // Green pipes of three heights, each a body with a wider rim, beside the path.
  // Beside the path and out in the other gutter, [x, z, height].
  const pipeSpots: [x: number, z: number, h: number][] = [
    [pathX(-5) + 3.9, -5, 2.4], [pathX(-12) - 3.9, -12, 3.4], [pathX(-20) + 3.9, -20, 3.4], [pathX(-28) - 3.9, -28, 4.4],
    [pathX(-37) + 3.9, -37, 2.4], [pathX(-48) - 3.9, -48, 3.4], [pathX(-58) + 3.9, -58, 4.4], [pathX(-68) - 3.9, -68, 2.4],
    [across(-0.8, -10), -10, 3.4], [across(-0.78, -26), -26, 2.4], [across(-0.8, -42), -42, 4.4], [across(-0.72, -60), -60, 3.4],
  ].filter(([x, z]) => !inStream(x, z, 3.2)) as [number, number, number][]
  const bodies: Item[] = []
  const rims: Item[] = []
  const shadows: Item[] = []
  const pipeColors = P.pipe
  pipeSpots.forEach(([x, z, h], i) => {
    const color = pipeColors[i % pipeColors.length]
    bodies.push({ p: [x, (h - 0.55) / 2, z], s: [1, h - 0.55, 1], color })
    rims.push({ p: [x, h - 0.275, z], s: [1, 0.55, 1], color: P.rim })
    shadows.push({ p: [x + 0.25, 0.035, z + 0.2], s: [2.9, 1, 2.9] })
  })
  // The body darkens toward the ground; the rim is a lathe with a rounded lip and a dark hollow.
  add(paintVertices(new CylinderGeometry(0.78, 0.78, 1, 24, 4, true), p => {
    const v = 0.62 + 0.38 * smooth((p.y + 0.5) * 1.4)
    return [v, v, v]
  }), pipeMat, bodies)
  const rimProfile = [
    [0.98, -0.5], [0.99, -0.38], [0.99, 0.36], [0.96, 0.46], [0.9, 0.5], [0.8, 0.5], [0.74, 0.46], [0.72, 0.3], [0.7, -0.1], [0.0, -0.1],
  ].map(([x, y]) => new Vector2(x, y))
  add(paintVertices(new LatheGeometry(rimProfile, 28), p => {
    const hollow = Math.hypot(p.x, p.z) < 0.735 ? 0.3 + 0.35 * smooth((p.y + 0.1) * 2.5) : 1
    return [hollow, hollow, hollow]
  }), pipeMat, rims)

  // Floating blocks, in short rows: bricks, with a gold block in the middle of the longer ones.
  const blocks: Item[] = []
  const goldBlocks: Item[] = []
  // The path's last stretch and the flag, on screen: nothing else goes there.
  const flagTop = toScreen([pathX(FZ), flagBase + poleH + 2, FZ])
  const roadNearEnd = toScreen([pathX(-80), 0, -80])
  const roadEnd = toScreen([pathX(FZ), flagBase, FZ])
  const endBox: Rect = [
    Math.min(roadNearEnd.x, roadEnd.x, flagTop.x) - 0.12,
    Math.min(roadEnd.y, roadNearEnd.y) - 0.08,
    Math.max(roadNearEnd.x, roadEnd.x, flagTop.x) + 0.2,
    flagTop.y + 0.08,
  ]
  // Rows of blocks are kept only where they are whole on screen, do not overlap one another and
  // leave the path's end clear; on a wide window that leaves one or two on the right.
  const rowBoxes: Rect[] = []
  const coins: Item[] = []
  const row = (cx: number, z: number, y: number, n: number) => {
    const c = toScreen([cx, y, z])
    const box = around(c.x, c.y, ((n * 1.35) / 2 + 0.2) / (c.t * v.tanH), 0.9 / (c.t * TANV))
    const edgeOk = Math.max(Math.abs(box[0]), Math.abs(box[2])) < 0.97 || Math.min(Math.abs(box[0]), Math.abs(box[2])) > 1.03
    if (!edgeOk || overlaps(box, endBox) || rowBoxes.some(b => overlaps(b, around(c.x, c.y, (box[2] - box[0]) / 2 + 0.04, (box[3] - box[1]) / 2 + 0.04)))) return
    rowBoxes.push(box)
    for (let i = 0; i < n; i++) {
      const p: [number, number, number] = [cx + (i - (n - 1) / 2) * 1.35, y, z]
      if (n >= 3 && i === Math.floor(n / 2)) goldBlocks.push({ p, s: [1.3, 1.3, 1.3], ry: 0 })
      else blocks.push({ p, s: [1.3, 1.3, 1.3], color: P.brick[(i + n) % P.brick.length] })
      shadows.push({ p: [p[0] + 0.5, 0.035, p[2] + 0.4], s: [2.1, 1, 2.1] })
    }
    // A coin hovering over the middle of the row.
    coins.push({ p: [cx, y + 1.6, z] })
  }
  row(pathX(-14), -14, 6.2, 4)
  row(pathX(-36), -36, 5.8, 3)
  row(pathX(-26), -26, 7, 3)
  row(pathX(-50), -50, 6.8, 3)
  row(pathX(-64), -64, 6, 4)
  row(across(-0.82, -18), -18, 5.6, 3)
  row(across(-0.84, -34), -34, 6.6, 4)
  row(across(-0.86, -8), -8, 5.2, 2)
  // A tall window has no room for the rows above: add a short row of small bricks hovering in the open
  // band to the left of the path, below the DSi, placed from a screen target.
  if (v.wide < 0.5) {
    const ny = -0.62
    const ground2 = v.camY / (SING - ny * TANV * COSG)
    const base = screenAt(-0.74, ny, ground2 * 0.7)
    for (let i = 0; i < 3; i++) blocks.push({ p: [base[0] + (i - 1) * 0.48, base[1], base[2]], s: [0.45, 0.45, 0.45], color: P.brick[i % P.brick.length] })
  }
  // The flag's base is a block too.
  blocks.push({ p: [pathX(FZ), flagBase + 0.7, FZ], s: [2.4, 1.4, 2.4], color: P.brick[2] })
  blocks.push(...bricks)

  // Coin arcs over the path, standing on edge and spinning slowly.
  const arcs: [z: number, n: number, radius: number][] = [[-15, 7, 2.6], [-28, 7, 2.8], [-42, 7, 3], [-58, 7, 3.2]]
  for (const [z, n, rad] of arcs) {
    const cx = pathX(z)
    if (inStream(cx, z, 0.5)) continue
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * Math.PI
      coins.push({ p: [cx - Math.cos(t) * rad, 1.15 + Math.sin(t) * rad * 0.85, z], s: [1, 1, 1], ry: 0.5 })
    }
  }
  const coinGeo = track(new CylinderGeometry(0.42, 0.42, 0.1, 22).rotateX(Math.PI / 2))
  const coinMesh = add(coinGeo, coinMat, coins)
  const coinPhase = coins.map((_, i) => i * 0.55)

  // The wooden bridge where the path meets the stream: planks on a shallow arch, with posts and rails.
  const planks: Item[] = []
  {
    const span = 2 * (STREAM_W + 0.9)
    const n = Math.round(span / 0.62)
    const yAt = (t: number) => 0.3 + 0.42 * Math.sin(Math.PI * t)
    const side = (z: number, off: number): [number, number, number] => {
      const ry = pathRy(z)
      return [pathX(z) + off * Math.cos(ry), 0, z - off * Math.sin(ry)]
    }
    for (let i = 0; i <= n; i++) {
      const z = bridgeZ + span / 2 - (i / n) * span
      const c = side(z, 0)
      planks.push({ p: [c[0], yAt(i / n) - 0.08, z], s: [4.0, 0.16, 0.5], ry: pathRy(z) + (r() - 0.5) * 0.03 })
    }
    for (const off of [-1.85, 1.85]) {
      const m = 6
      const pts: [number, number, number][] = []
      for (let i = 0; i <= m; i++) {
        const z = bridgeZ + span / 2 - (i / m) * span
        const c = side(z, off)
        pts.push([c[0], yAt(i / m) + 0.55, c[2]])
        posts.push({ p: [c[0], yAt(i / m) + 0.25, c[2]], s: [0.2, 0.9, 0.2] })
      }
      for (let i = 0; i < m; i++) {
        const a = pts[i]
        const b = pts[i + 1]
        rails.push({ p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.2, (a[2] + b[2]) / 2], s: [Math.hypot(b[0] - a[0], b[2] - a[2]) + 0.1, 0.14, 0.16], ry: Math.atan2(-(b[2] - a[2]), b[0] - a[0]) })
      }
    }
  }

  // A rail fence along the path: posts every five units, two rails between them, skipping where a pipe stands.
  for (const sd of [-1, 1]) {
    let prev: [number, number, number] | null = null
    for (let z = 9; z > -72; z -= 4.5) {
      const ry = pathRy(z)
      const off = sd * 3.25
      const p: [number, number, number] = [pathX(z) + off * Math.cos(ry), 0, z - off * Math.sin(ry)]
      const blocked = inStream(p[0], p[2], 1.6) || pipeSpots.some(([px, pz]) => Math.hypot(px - p[0], pz - p[2]) < 2.4)
      if (blocked) {
        prev = null
        continue
      }
      posts.push({ p: [p[0], 0.55, p[2]], s: [0.3, 1.1, 0.3] })
      shadows.push({ p: [p[0] + 0.15, 0.035, p[2] + 0.1], s: [0.9, 1, 0.9] })
      if (prev) {
        for (const h of [0.42, 0.85]) {
          rails.push({ p: [(p[0] + prev[0]) / 2, h, (p[2] + prev[2]) / 2], s: [Math.hypot(p[0] - prev[0], p[2] - prev[2]), 0.14, 0.15], ry: Math.atan2(-(p[2] - prev[2]), p[0] - prev[0]) })
        }
      }
      prev = p
    }
  }
  // The stream: a ribbon along the meadow, foam-pale at its edges, with stones along both banks.
  {
    const x0 = -62
    const x1 = 56
    const seg = 90
    const across6 = [-1, -0.82, -0.35, 0.35, 0.82, 1]
    const pos: number[] = []
    const col: number[] = []
    const uvs: number[] = []
    const idx: number[] = []
    for (let i = 0; i <= seg; i++) {
      const x = x0 + (i / seg) * (x1 - x0)
      const zc = streamZ(x)
      across6.forEach((a, j) => {
        pos.push(x, a === -1 || a === 1 ? 0.035 : 0.06, zc + a * STREAM_W)
        const e = Math.abs(a) > 0.9 ? 1.6 : Math.abs(a) > 0.7 ? 1.25 : 0.9
        col.push(0.6 * e, 0.8 * e, 1)
        uvs.push(x / 7, j * 0.25)
      })
      if (i) for (let j = 0; j < 5; j++) {
        const a = (i - 1) * 6 + j
        const b = i * 6 + j
        idx.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
    const geo = track(new BufferGeometry())
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new Float32BufferAttribute(col.map(c => Math.min(1, c)), 3))
    geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const water = new Mesh(geo, waterMat)
    root.add(water)
    // Stones along the banks.
    for (let x = x0 + 2; x < x1 - 2; x += 0.9 + r() * 0.7) {
      for (const sd of [-1, 1]) {
        if (Math.abs(x - pathX(streamZ(x))) < 2.9) continue
        const sz = 0.5 + r() * 0.7
        stones.push({ p: [x, 0.05, streamZ(x) + sd * (STREAM_W + 0.25 + r() * 0.35)], s: [0.55 * sz, 0.32 * sz, 0.5 * sz], ry: r() * 6, color: P.rock[Math.floor(r() * P.rock.length)] })
      }
    }
  }

  // Where things may grow: off the path, the stream, the pipes and the fence.
  const free = (x: number, z: number, pad = 0) =>
    Math.abs(x - pathX(z)) > 3.1 + pad && !inStream(x, z, 0.9 + pad) && !pipeSpots.some(([px, pz]) => Math.hypot(px - x, pz - z) < 1.9 + pad)
  const sr = rng(77)

  // The waterfall: boulders piled either side of a falling sheet of water, mist at its foot.
  const fallZ = -52
  const fallH = 13
  {
    const boulder = (x: number, z: number, sx: number, sy: number, sz: number, c: number) => stones.push({ p: [fallX + x, sy * 0.35, fallZ + z], s: [sx * 0.8, sy * 0.8, sz * 0.8], ry: sr() * 6, color: P.rock[c % P.rock.length] })
    boulder(0, -4.2, 11, 15, 5, 0)
    // A pool at the foot of the fall.
    const pool = track(flatColor(scaleUV(new PlaneGeometry(9, 6).rotateX(-Math.PI / 2), 1.3, 0.9)))
    const poolMesh = new Mesh(pool, waterMat)
    poolMesh.position.set(fallX, 0.07, fallZ + 3.2)
    root.add(poolMesh)
    boulder(-5.2, -1.6, 4.6, 9.5, 4.2, 1)
    boulder(5.2, -1.4, 4.4, 10.5, 4, 2)
    boulder(-8.5, -3, 4.5, 6, 4.5, 3)
    boulder(8.5, -2.6, 4, 5.2, 4, 0)
    boulder(-3, 0.6, 2.6, 3.4, 2.2, 2)
    boulder(3.4, 0.9, 2.4, 3, 2.1, 1)
    boulder(0, 0.5, 2.8, 1.1, 2, 3)
    const sheet = track(scaleUV(new PlaneGeometry(3.4, fallH), 1, 2.4))
    const fall = new Mesh(sheet, fallMat)
    fall.position.set(fallX, fallH / 2 + 0.2, fallZ + 0.05)
    fall.rotation.x = -0.04
    root.add(fall)
  }
  const mistN = 34
  const mistPos = new Float32Array(mistN * 3)
  const mistSeed = Array.from({ length: mistN }, () => ({ a: sr() * 6.28, r: sr() * 2.8, y: sr() * 4, k: 0.25 + sr() * 0.3 }))
  const mistGeo = track(new BufferGeometry())
  mistGeo.setAttribute('position', new Float32BufferAttribute(mistPos, 3))
  const setMist = (t: number) => {
    // The attribute copies its source array, so write into the attribute's own.
    const mp = mistGeo.getAttribute('position').array as Float32Array
    mistSeed.forEach((m, i) => {
      const y = (m.y + t * m.k) % 4.5
      mp[i * 3] = fallX + Math.cos(m.a + t * 0.1) * m.r
      mp[i * 3 + 1] = 0.4 + y
      mp[i * 3 + 2] = fallZ + 1.4 + Math.sin(m.a + t * 0.1) * m.r * 0.6
    })
    mistGeo.getAttribute('position').needsUpdate = true
  }
  setMist(0)
  const mist = new Points(mistGeo, track(new PointsMaterial({ map: T.mist, color: P.mist, size: 7, sizeAttenuation: true, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false })))
  mist.frustumCulled = false
  root.add(mist)

  // Round hills in layers, paler the further they are, with a crest that catches the light.
  const hills: Item[] = []
  const hr = rng(21)
  const hillAt = (x: number, z: number, w: number, hgt: number, far: number) => {
    if (Math.abs(x - pathX(z)) < w + 8) return
    hills.push({ p: [x, -1.2, z], s: [w, hgt, w * 0.9], color: new Color(P.hillNear).lerp(new Color(P.hillFar), far).getStyle() })
  }
  for (let i = 0; i < 18; i++) {
    const z = -22 - i * 6.5 - hr() * 4
    const side = i % 2 ? 1 : -1
    const far = Math.min(1, (-z - 20) / 100)
    hillAt(side * (12 + hr() * 30), z, 6 + hr() * 7, 2.5 + hr() * 5 + far * 3, far)
  }
  // A middle layer of bigger hills, and a far one rolling along the skyline.
  for (let i = 0; i < 12; i++) hillAt(-70 + i * 12.5 + (hr() - 0.5) * 8, -70 - hr() * 30, 11 + hr() * 8, 7 + hr() * 7, 0.55 + hr() * 0.2)
  for (let i = 0; i < 12; i++) hillAt(-90 + i * 16 + (hr() - 0.5) * 8, -118 - hr() * 22, 16 + hr() * 12, 9 + hr() * 9, 0.85)
  // On a tall window the flag stands on a far hill of its own.
  if (flagBase > 0) hills.push({ p: [pathX(FZ), -1.4, FZ], s: [flagBase * 2.6, flagBase + 1.4, flagBase * 2.2], color: P.hillFar })
  add(scaleUV(bakeAO(new SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0.82), 5, 2.5), grassMat, hills)

  // Snowy mountains on the skyline: ridges of faceted cones, snow above a ragged line.
  {
    const mr = rng(33)
    const rock = new Color(P.mountain)
    const snow = new Color(P.snow)
    const mix = new Color()
    const peak = (rad: number, hgt: number, x: number, z: number) => {
      const cone = new ConeGeometry(rad, hgt, 8, 4, true).translate(0, hgt / 2, 0)
      const p = cone.getAttribute('position')
      // The same nudge for every vertex at one spot, so the cone's seam does not tear open.
      const nudge = new Map<string, [number, number]>()
      for (let i = 0; i < p.count; i++) {
        const k = 1 - p.getY(i) / hgt
        const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`
        if (!nudge.has(key)) nudge.set(key, [mr() - 0.5, mr() - 0.5])
        const [a, b] = nudge.get(key) as [number, number]
        p.setXYZ(i, p.getX(i) * (1 + a * 0.28 * k), p.getY(i) + b * hgt * 0.04 * k, p.getZ(i) * (1 + a * 0.28 * k))
      }
      return cone.translate(x, 0, z).toNonIndexed()
    }
    const ridge = mergeGeometries([peak(1, 1, 0, 0), peak(0.72, 0.68, 0.95, 0.2), peak(0.62, 0.55, -0.9, 0.1)]) as BufferGeometry
    ridge.computeVertexNormals()
    paintVertices(ridge, (p, n) => {
      const s = smooth((p.y - 0.58) / 0.1)
      const shade = 0.74 + 0.26 * Math.max(0, n.y) + 0.08 * n.x
      mix.copy(rock).lerp(snow, s).multiplyScalar(shade)
      return [mix.r, mix.g, mix.b]
    })
    const ms: Item[] = []
    for (let i = 0; i < 18; i++) {
      const w = 13 + mr() * 9
      ms.push({ p: [-190 + i * 22 + (mr() - 0.5) * 12, -1, -150 - mr() * 10], s: [w, 12 + mr() * 12, w * 0.75], ry: mr() * 6.28 })
    }
    add(ridge, mountainMat, ms)
  }

  // Puffy clouds: a handful of overlapping round puffs, merged into one shape.
  const puff = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => new SphereGeometry(1, 11, 7).scale(sx, sy, sz).translate(x, y, z)
  const cloudGeo = paintVertices(mergeGeometries([puff(2.0, 0.8, 1.1, 0, 0, 0), puff(1.3, 0.95, 1, -0.9, 0.55, 0), puff(1.4, 1.1, 1.1, 0.8, 0.6, 0.1), puff(0.9, 0.7, 0.8, 1.9, -0.05, 0.1), puff(0.9, 0.7, 0.8, -1.9, -0.05, 0.1)]) as BufferGeometry, (p, n) => {
    const f = n.y < -0.5 ? 0.55 : 0.66 + 0.34 * Math.max(0, n.dot(new Vector3(-0.45, 0.8, 0.4).normalize()))
    const c = 0.82 + 0.18 * f
    return [c, c, c]
  })
  const cloudMat = track(new MeshBasicMaterial({ vertexColors: true, toneMapped: false, ...(dark ? { transparent: true, opacity: 0.7, depthWrite: false } : {}) }))
  // The moon's place on screen; clouds keep clear of it, and of the frame's edges and the horizon.
  const moonAt = v.wide > 0.5 ? { x: 0.8, y: 0.72 } : { x: -0.6, y: 0.72 }
  // A cloud is fine where it is whole in the frame and either fully behind the device or clear of its
  // outline by a margin (4% of the view height); anywhere else it is shrunk away, so none grazes an edge.
  const inner = deviceRects(0, 0)
  const outer = deviceRects(0.08 / A, 0.08)
  // The moon and the flag (pennant included) also keep clouds off them, as they drift by.
  const moonBox = around(moonAt.x, moonAt.y, 5.5 / (150 * v.tanH) + 0.04, 5.5 / (150 * TANV) + 0.04)
  const flagBox: Rect = [flagTop.x - 3.8 / (flagTop.t * v.tanH) - 0.05, roadEnd.y - 0.03, flagTop.x + 0.6 / (flagTop.t * v.tanH) + 0.05, flagTop.y + 0.05]
  const cloudClear = (nx: number, ny: number, w: number, h: number) => {
    const box = around(nx, ny, w, h)
    if (overlaps(box, moonBox) || overlaps(box, flagBox)) return false
    if (Math.max(Math.abs(box[0]), Math.abs(box[2])) > 0.95 && Math.min(Math.abs(box[0]), Math.abs(box[2])) < 1.05) return false
    if (box[3] > 0.95 && box[1] < 1.05) return false
    if (inner.some(rr => within(box, rr))) return true
    return !outer.some(rr => overlaps(box, rr))
  }
  const cr = rng(3)
  const clouds: Item[] = []
  const placed: Rect[] = []
  const maxClouds = v.wide > 0.5 ? 9 : 2
  for (let tries = 0; clouds.length < maxClouds && tries < 600; tries++) {
    const near = clouds.length < 3
    const t = near ? 35 + cr() * 25 : 70 + cr() * 60
    // No wider on screen than a fifth of the view, so a narrow window is not swamped.
    const s = Math.min((near ? 0.7 + cr() * 0.4 : 1.2 + cr() * 1.0) * (0.7 + cr() * 0.4), (0.2 * t * v.tanH) / 2.9)
    const nx = -1 + cr() * 2
    const ny = HORIZON + 0.08 + cr() * 0.26
    const w = (2.9 * s) / (t * v.tanH)
    const h = (1.5 * s) / (t * TANV)
    if (ny - h < HORIZON + 0.02 || Math.hypot(nx - moonAt.x, (ny - moonAt.y) * 0.9) < 0.2 + w) continue
    if (!cloudClear(nx, ny, w, h)) continue
    // Staggered, not stacked: never within 1.2 cloud widths sideways of another.
    if (placed.some(b => Math.abs(nx - (b[0] + b[2]) / 2) < 1.2 * (w + (b[2] - b[0]) / 2))) continue
    placed.push(around(nx, ny, w, h))
    clouds.push({ p: screenAt(nx, ny, t), s: [s, s, s], color: P.cloud })
  }
  const cloudMesh = add(cloudGeo, cloudMat, clouds)

  // The flagpole, far down the path: a pole, a gold ball and a pennant, in one shape.
  const fx = pathX(FZ)
  {
    const nonIdx = (g: BufferGeometry, color: string) => {
      const n = g.index ? g.toNonIndexed() : g
      const c = new Color(color)
      paintVertices(n, () => [c.r, c.g, c.b])
      if (!n.getAttribute('uv')) n.setAttribute('uv', new Float32BufferAttribute(new Float32Array(n.getAttribute('position').count * 2), 2))
      return n
    }
    const pennant = new BufferGeometry()
    pennant.setAttribute('position', new Float32BufferAttribute([0, 0, 0, -3.6, -1.1, 0, 0, -2.2, 0], 3))
    pennant.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
    const base = flagBase + 1.4
    const flagGeo = mergeGeometries([
      nonIdx(new CylinderGeometry(0.16, 0.16, poleH, 10).translate(0, base + poleH / 2 - 0.4, 0), P.pole),
      nonIdx(new SphereGeometry(0.44, 14, 10).translate(0, base + poleH - 0.2, 0), P.ball),
      nonIdx(pennant.translate(-0.16, base + poleH - 1, 0), P.flag),
    ]) as BufferGeometry
    add(flagGeo, flagMat, [{ p: [fx, 0, FZ] }])
  }

  // The castle where the path ends: cream walls, round towers with blue roofs, a keep, a gate and battlements.
  {
    const TILE = 4
    const fix = (g: BufferGeometry, dims: [number, number][] | null, color: string, floor = 0.72) => {
      const uv = g.getAttribute('uv')
      if (dims) for (let i = 0; i < uv.count; i++) {
        const [a, b] = dims[Math.floor(i / 4)] ?? dims[0]
        uv.setXY(i, (uv.getX(i) * a) / TILE, (uv.getY(i) * b) / TILE)
      }
      bakeAO(g, floor)
      return tint(g, color)
    }
    const cube = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, floor?: number) =>
      fix(new BoxGeometry(w, h, d).translate(x, y, z), [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]], color, floor)
    const round = (r0: number, r1: number, h: number, x: number, y: number, z: number, color: string, seg = 16) => {
      const g = new CylinderGeometry(r0, r1, h, seg).translate(x, y, z)
      const uv = g.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (r0 * 6.28)) / TILE, (uv.getY(i) * h) / TILE)
      return tint(bakeAO(g, 0.72), color)
    }
    const roof = (r0: number, h: number, x: number, y: number, z: number, seg: number, rot = 0) => {
      const g = new ConeGeometry(r0, h, seg).rotateY(rot).translate(x, y, z)
      const uv = g.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 1.5)
      return tint(bakeAO(g, 0.8), P.roof)
    }
    const parts: BufferGeometry[] = [
      cube(26, 7, 3.2, 0, 3.5, 3.5, P.wall),
      cube(9, 15, 7, 0, 7.5, -2.2, P.wall),
      cube(5, 7, 5, 0, 18.5, -2.2, P.wall),
      roof(4.6, 7.5, 0, 25.6, -2.2, 4, Math.PI / 4),
      cube(4.2, 5.2, 0.5, 0, 2.6, 5.3, P.gate, 0.9),
      round(2.1, 2.1, 0.5, 0, 5.2, 5.3, P.gate, 14).rotateX(Math.PI / 2),
      cube(26.6, 0.7, 3.6, 0, 7.2, 3.5, P.trim, 0.8),
    ]
    for (const sx of [-1, 1]) {
      parts.push(round(2.5, 2.7, 14, sx * 13, 7, 3.5, P.wall), round(3, 3, 0.9, sx * 13, 14.4, 3.5, P.trim), roof(3.5, 6.5, sx * 13, 18.1, 3.5, 14))
      parts.push(round(1.9, 2.0, 11, sx * 6.2, 5.5, -2.4, P.wall, 12), roof(2.6, 5, sx * 6.2, 13.9, -2.4, 12))
    }
    for (let x = -11.5; x <= 11.6; x += 2.3) parts.push(cube(1.2, 1.1, 1, x, 8.1, 4.9, P.wall, 0.8))
    const castleGeo = mergeGeometries(parts.map(g => (g.index ? g.toNonIndexed() : g))) as BufferGeometry
    const k = 1.25
    const cx = fx
    const cz = FZ - 15
    castleGeo.scale(k, k, k).translate(cx, flagBase, cz)
    add(castleGeo, castleMat, [{ p: [0, 0, 0] }])
    // Windows: dark glass by day, warm light at night.
    const win = (x: number, y: number, z: number, w = 0.9, h = 1.7) => new BoxGeometry(w, h, 0.25).translate(x, y, z).toNonIndexed()
    const wins: BufferGeometry[] = [win(-2.4, 11, 1.4), win(2.4, 11, 1.4), win(0, 17.5, 0.5, 0.9, 1.6), win(-6.2, 10, -0.4 + 1.5, 0.7, 1.4), win(6.2, 10, -0.4 + 1.5, 0.7, 1.4)]
    for (const sx of [-1, 1]) wins.push(win(sx * 13, 10.5, 3.5 + 2.55, 0.8, 1.8), win(sx * 13, 5.5, 3.5 + 2.55, 0.8, 1.6), win(sx * 8, 4, 5.2, 1.0, 1.5), win(sx * 4, 4.2, 5.2, 1.0, 1.5))
    for (const g of wins) g.deleteAttribute('uv')
    const winGeo = mergeGeometries(wins.map(g => { g.deleteAttribute('normal'); return g })) as BufferGeometry
    winGeo.scale(k, k, k).translate(cx, flagBase, cz)
    add(winGeo, windowMat, [{ p: [0, 0, 0] }])
  }

  // Grass tufts, scattered thickest near the camera where the open view looks; flowers stand in a few of them.
  const tufts: Item[] = []
  const flowers: Item[] = []
  {
    const blade = (ang: number, h: number, lean: number, w: number) => {
      const c = Math.cos(ang)
      const s = Math.sin(ang)
      const pts: [number, number, number][] = [[-w, 0, 0], [w, 0, 0], [-w * 0.75, h * 0.55, lean * 0.4], [w * 0.75, h * 0.55, lean * 0.4], [0, h, lean]]
      const rot = pts.map(([x, y, z]) => [x * c + z * s, y, -x * s + z * c])
      const tri = [0, 1, 2, 1, 3, 2, 2, 3, 4]
      const col = [0.5, 0.5, 0.74, 0.74, 1]
      const pos: number[] = []
      const cs: number[] = []
      for (const i of tri) {
        pos.push(...rot[i])
        cs.push(col[i], col[i], col[i])
      }
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(pos, 3))
      g.setAttribute('color', new Float32BufferAttribute(cs, 3))
      g.computeVertexNormals()
      // Blades light as if facing up, so a tuft is not black on its far side.
      const n = g.getAttribute('normal')
      for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * 0.35, 0.94, n.getZ(i) * 0.35)
      return g
    }
    const tr = rng(91)
    const tuftGeo = mergeGeometries([0, 1, 2, 3].map(i => blade((i / 4) * 6.28 + tr() * 0.8, 0.55 + tr() * 0.5, 0.18 + tr() * 0.16, 0.085 + tr() * 0.04))) as BufferGeometry
    for (let tries = 0; tries < 5000 && tufts.length < 1500; tries++) {
      const z = 5 - Math.pow(sr(), 1.35) * 45
      const x = (sr() - 0.5) * 2 * (11 + (5 - z) * 0.5)
      if (!free(x, z, -0.5)) continue
      const sc = 0.42 + sr() * 0.4
      tufts.push({ p: [x, 0, z], s: [sc, sc * (0.8 + sr() * 0.5), sc], ry: sr() * 6.28, color: P.tuft[Math.floor(sr() * P.tuft.length)] })
    }
    // A flower head: five round petals around a gold middle, tilted up, on the tuft beneath it.
    const heads: BufferGeometry[] = []
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.28
      const g = new PlaneGeometry(0.36, 0.44, 1, 1).rotateX(-Math.PI / 2 + 0.35).translate(0, 0, -0.2).rotateY(a).toNonIndexed()
      flatColor(g, 1)
      heads.push(g)
    }
    const mid = new PlaneGeometry(0.24, 0.24).rotateX(-Math.PI / 2).translate(0, 0.02, 0).toNonIndexed()
    paintVertices(mid, () => [1, 0.8, 0.2])
    heads.push(mid)
    const flowerGeo = mergeGeometries(heads.map(g => { g.deleteAttribute('uv'); return g })) as BufferGeometry
    for (let tries = 0; tries < 1200 && flowers.length < 190; tries++) {
      const z = 5 - Math.pow(sr(), 1.3) * 32
      const x = (sr() - 0.5) * 2 * (10 + (5 - z) * 0.5)
      if (!free(x, z, 0)) continue
      const sc = 0.5 + sr() * 0.35
      const h = 0.45 + sr() * 0.3
      flowers.push({ p: [x, h * sc, z], s: [sc, sc, sc], ry: sr() * 6.28, color: P.flowers[Math.floor(sr() * P.flowers.length)] })
      tufts.push({ p: [x, 0, z], s: [sc * 1.1, sc * 0.9, sc * 1.1], ry: sr() * 6.28, color: P.tuft[1] })
    }
    add(tuftGeo, bladeMat, tufts)
    add(flowerGeo, bladeMat, flowers)
  }

  // Bushes: three round lumps merged, in the textured grass material, here and there along the path and out in the meadow.
  {
    const lump = (r0: number, x: number, y: number, z: number) => new SphereGeometry(r0, 12, 8).translate(x, y, z)
    const bushGeo = scaleUV(paintVertices(mergeGeometries([lump(0.9, 0, 0.6, 0), lump(0.7, 0.8, 0.45, 0.2), lump(0.65, -0.75, 0.4, -0.15)]) as BufferGeometry, p => {
      const v = 0.6 + 0.4 * smooth(p.y / 1.3)
      return [v, v, v]
    }), 2, 2)
    const bushes: Item[] = []
    for (let tries = 0; tries < 400 && bushes.length < 34; tries++) {
      const z = 10 - Math.pow(sr(), 1.3) * 75
      const x = (sr() - 0.5) * 2 * (12 + (10 - z) * 0.6)
      if (!free(x, z, 1.2)) continue
      const sc = 0.7 + sr() * 0.9
      bushes.push({ p: [x, 0, z], s: [sc * (1 + sr() * 0.4), sc, sc], ry: sr() * 6.28, color: P.bush[Math.floor(sr() * P.bush.length)] })
      shadows.push({ p: [x + 0.35 * sc, 0.035, z + 0.3 * sc], s: [3.3 * sc, 1, 3 * sc] })
    }
    add(bushGeo, grassMat, bushes)
  }

  // Loose rocks in the meadow.
  for (let tries = 0, n = 0; tries < 400 && n < 40; tries++) {
    const z = 12 - Math.pow(sr(), 1.3) * 60
    const x = (sr() - 0.5) * 2 * (14 + (12 - z) * 0.7)
    if (!free(x, z, 0.6)) continue
    n++
    const sc = 0.35 + sr() * sr() * 1.3
    stones.push({ p: [x, sc * 0.12, z], s: [sc * (0.9 + sr() * 0.5), sc * 0.6, sc], ry: sr() * 6.28, color: P.rock[Math.floor(sr() * P.rock.length)] })
    shadows.push({ p: [x + 0.2 * sc, 0.035, z + 0.2 * sc], s: [2.2 * sc, 1, 2 * sc] })
  }

  // The meshes that gathered items from every section above.
  add(box(), brickMat, blocks)
  if (goldBlocks.length) add(box(), goldMat, goldBlocks)
  {
    const rg = new IcosahedronGeometry(1, 0)
    // Lumpy, not a perfect ball: a seeded nudge per vertex (the same on every rock).
    const rp = rg.getAttribute('position')
    const jr = rng(55)
    const seen = new Map<string, number>()
    for (let i = 0; i < rp.count; i++) {
      const key = `${rp.getX(i).toFixed(3)},${rp.getY(i).toFixed(3)},${rp.getZ(i).toFixed(3)}`
      if (!seen.has(key)) seen.set(key, 0.82 + jr() * 0.36)
      const k = seen.get(key) as number
      rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * k, rp.getZ(i) * k)
    }
    rg.computeVertexNormals()
    add(rg, rockMat, stones)
  }
  add(box(), woodMat, [...planks, ...rails])
  {
    // Posts run grain-up: the box's UVs swapped.
    const g = box()
    const uv = g.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i))
    add(g, woodMat, posts)
  }
  // Soft blob shadows under the props.
  add(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMat, shadows).renderOrder = 1

  if (dark) {
    // Stars: one Points object scattered over the sky above the horizon, and a round moon with a halo.
    const srr = rng(11)
    const pts: number[] = []
    for (let i = 0; i < 220; i++) {
      const depth = 150
      const elev = (0.4 + srr() * 9) * (Math.PI / 180)
      pts.push(-170 + srr() * 340, v.camY + depth * Math.tan(elev), v.camZ - depth)
    }
    const sg = track(new BufferGeometry())
    sg.setAttribute('position', new Float32BufferAttribute(pts, 3))
    const stars = new Points(sg, track(new PointsMaterial({ color: STAR, size: 2, sizeAttenuation: false, fog: false, toneMapped: false })))
    stars.frustumCulled = false
    root.add(stars)
    const moon = new Mesh(track(new SphereGeometry(5.5, 24, 16)), track(new MeshBasicMaterial({ color: MOON, fog: false, toneMapped: false })))
    moon.position.set(...screenAt(moonAt.x, moonAt.y, 150))
    root.add(moon)
    const hg = track(new BufferGeometry())
    hg.setAttribute('position', new Float32BufferAttribute(moon.position.toArray(), 3))
    const halo = new Points(hg, track(new PointsMaterial({ map: T.mist, color: '#9fb4e8', size: 150, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.4, depthWrite: false, blending: AdditiveBlending, toneMapped: false })))
    halo.frustumCulled = false
    root.add(halo)
  }

  // The level lives on layer 1, which the camera also draws: the contact shadow's depth pass (layer 0 only) skips it.
  root.traverse(o => o.layers.set(1))

  // Slow drift: the clouds slide sideways and wrap round, coins turn, water runs, mist rises. Still stays still.
  const m = new Matrix4()
  const q = new Quaternion()
  const pos = new Vector3()
  const sc = new Vector3()
  const grow = clouds.map(() => 1)
  let clock = 0
  const ripple = T.ripples.normalMap
  const drift = (dt: number) => {
    clock += dt
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i]
      c.p[0] += dt * (0.25 + (i % 3) * 0.08)
      if (c.p[0] > 80) c.p[0] -= 160
      // Shrink away while crossing the device's outline or the frame's edge, grow back once clear.
      const sp = toScreen(c.p)
      const ok = cloudClear(sp.x, sp.y, (2.9 * (c.s as number[])[0]) / (sp.t * v.tanH), (1.5 * (c.s as number[])[0]) / (sp.t * TANV))
      grow[i] += ((ok ? 1 : 0) - grow[i]) * Math.min(1, dt * 3)
      const k = (c.s as number[])[0] * Math.max(grow[i], 0.001)
      m.compose(pos.set(c.p[0], c.p[1], c.p[2]), q, sc.set(k, k, k))
      cloudMesh.setMatrixAt(i, m)
    }
    cloudMesh.instanceMatrix.needsUpdate = true
    coins.forEach((c, i) => {
      c.ry = clock * 0.9 + coinPhase[i]
    })
    writeItems(coinMesh, coins)
    if (ripple) ripple.offset.x = (ripple.offset.x - dt * 0.03) % 1
    T.fall.offset.y = (T.fall.offset.y + dt * 0.7) % 1
    setMist(clock)
  }
  const meshes: Mesh[] = []
  root.traverse(o => ((o as Mesh).isMesh || (o as Points).isPoints) && meshes.push(o as Mesh))
  return { root, clouds: clouds.map(c => c.p.map(n => Math.round(n))), drift: still ? null : drift, dispose: () => {
      // The instance buffers go with each InstancedMesh; the rest only hold tracked geometry and materials. The painted textures are cached, so they stay.
      instances.forEach(mm => mm.dispose())
      toDispose.forEach(o => o.dispose())
    }, triangles: meshes.reduce((t, mesh) => t + ((mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3) * ((mesh as InstancedMesh).count ?? 1), 0), draws: meshes.length }
}

/** The 3D level behind the DSi. `still` freezes its drift (reduced motion). */
export default function Level3D({ still }: { still: boolean }) {
  const { scene, camera } = useThree()
  // Rounded, so dragging a window edge does not rebuild the level at every step.
  const aspect = useThree(st => Math.round((st.size.width / Math.max(1, st.size.height)) * 20) / 20)
  // The scene fits the camera to the DSi after this renders, so the camera's real position
  // (height and distance) is read back, and the level is laid out again if it moved.
  const [camAt, setCamAt] = useState<[number, number] | null>(null)
  const view = useMemo(() => {
    const dir = new Vector3(0, Math.sin(CAMERA_ELEVATION), Math.cos(CAMERA_ELEVATION))
    const tilt = -(CAMERA_ELEVATION - GAZE)
    const up = new Vector3(0, Math.cos(tilt), Math.sin(tilt))
    const fwd = new Vector3(0, -Math.sin(tilt), Math.cos(tilt))
    const origin = up.clone().multiplyScalar(-GAP).addScaledVector(dir, -PUSH)
    const cam = camAt ? new Vector3(0, camAt[0], camAt[1]) : dir.clone().multiplyScalar(8)
    const rel = cam.sub(origin)
    const v: View = {
      camY: rel.dot(up) / SCALE,
      camZ: rel.dot(fwd) / SCALE,
      tanH: Math.tan((30 * Math.PI) / 360) * aspect,
      wide: Math.max(0, Math.min(1, (aspect - 0.9) / 0.5)),
    }
    return { tilt, origin, v }
  }, [aspect, camAt])
  // The site's theme is the `dark` class on <html>; follow it live.
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  useEffect(() => {
    const el = document.documentElement
    const read = () => setDark(el.classList.contains('dark'))
    read()
    const mo = new MutationObserver(read)
    mo.observe(el, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [])
  const level = useMemo(() => build(still, view.v, dark, view.tilt), [still, view, dark])
  // The sky is the scene's background; the fog fades the far ground into it.
  useEffect(() => {
    const sky = skyTexture(dark)
    const prevBg = scene.background
    const prevFog = scene.fog
    scene.background = sky
    scene.fog = new Fog((dark ? NIGHT : DAY).skyHorizon, 16, 135)
    // The level sits on layer 1: the camera draws it, the contact shadow pass does not.
    camera.layers.enable(1)
    const w = window as unknown as { __dsiLab?: Record<string, unknown> }
    const lab = (w.__dsiLab ??= {})
    lab.levelStats = () => ({ draws: level.draws, triangles: level.triangles, clouds: level.clouds })
    // Lab-only debug: where the ray through a screen point (NDC) meets the level's ground, in the level's own units.
    lab.groundAt = (nx: number, ny: number) => {
      level.root.updateWorldMatrix(true, false)
      camera.updateMatrixWorld()
      const rc = new Raycaster()
      rc.setFromCamera(new Vector2(nx, ny), camera)
      rc.ray.applyMatrix4(new Matrix4().copy(level.root.matrixWorld).invert())
      const hit = rc.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3())
      return hit ? [hit.x, hit.z].map(n => Math.round(n * 10) / 10) : null
    }
    return () => {
      scene.background = prevBg
      scene.fog = prevFog
      sky.dispose()
    }
  }, [scene, camera, level, dark])
  useEffect(() => () => level.dispose(), [level])

  useFrame((_, dt) => {
    // The resting pose DsiScene fits, not the camera's position mid-way through the opening rise.
    const { y, z } = (camera.userData.rest as { y: number; z: number } | undefined) ?? camera.position
    if (!camAt || Math.abs(y - camAt[0]) > 0.05 || Math.abs(z - camAt[1]) > 0.05) setCamAt([Math.round(y * 100) / 100, Math.round(z * 100) / 100])
    level.drift?.(Math.min(dt, 0.1))
  })

  return (
    <group position={view.origin} rotation={[view.tilt, 0, 0]} scale={SCALE}>
      <primitive object={level.root} />
      {/* A cool light from behind keeps the black DSi's edges against the night. */}
      {dark && <directionalLight position={[0, 4, -8]} intensity={1.6} color="#7aa4ee" />}
    </group>
  )
}
