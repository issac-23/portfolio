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
  LinearMipmapNearestFilter,
  Material,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Plane,
  PlaneGeometry,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Quaternion,
  Raycaster,
  SRGBColorSpace,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useMotion } from '@/components/dsi/prefs'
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
const INTRO_ELEV = 0.7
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
  grass: '#6fd04e', grassHi: '#8ee068', soil: '#d49a6a',
  brick: ['#e29a6c', '#e0986a', '#de9568', '#e29d70'],
  pipe: ['#2fbf49', '#29b343'], rim: '#42d65c',
  hillFar: '#b4e69a', hillNear: '#6ecb55', cloud: '#fbfdff',
  flag: '#e0604f', pole: '#f4f7f1', ball: '#f6cf4a',
  rock: ['#bdb6a8', '#aca498', '#c7bfb0', '#a29b8e'],
  bush: ['#4ea648', '#5dba56', '#439a41'],
  flowers: ['#ffffff', '#ffd84a', '#ff82ac', '#ff5a4a', '#a98bff'],
  tuft: ['#7fd45c', '#8ddd66', '#98e670', '#76cc56'],
  mountain: '#6b8cc6', snow: '#ffffff',
  wall: '#f1e6cf', roof: '#e0643a', trim: '#d6bf94', glass: '#3a4f7a', gate: '#6b5a48', moss: '#86c45c', brass: '#e0a840', bank: '#4f8a3a',
  water: '#ffffff', waterfall: '#ffffff', mist: '#ffffff', wood: '#f0cfa6', coin: '#ffffff', gold: '#ffffff', stone: '#d6ccb8',
  fill: { sky: [0.56, 0.64, 0.76], ground: [0.34, 0.38, 0.24], sun: [0.98, 0.9, 0.72], rim: [0.55, 0.68, 0.9] },
  sunDir: [-0.45, 0.8, 0.4], coinGlow: 0, windowGlow: 0, shadow: 0.42,
}
const NIGHT: typeof DAY = {
  skyTop: '#070c1a', skyMid: '#0d1830', skyHorizon: '#1b2d52',
  grass: '#4a8c78', grassHi: '#245036', soil: '#5a5470',
  brick: ['#bd8672', '#b68070', '#b27c6c', '#c08a76'],
  pipe: ['#3d8450', '#357a47'], rim: '#46985c',
  hillFar: '#37677a', hillNear: '#2c6a5e', cloud: '#2d3a5a',
  flag: '#b0605c', pole: '#bcc7da', ball: '#d6b64a',
  rock: ['#6e7488', '#656b80', '#767c92', '#5f6579'],
  bush: ['#3d9a7e', '#46a888', '#358e74'],
  flowers: ['#aeb8d8', '#c9bb5a', '#c4709a', '#c45e56', '#8a78d6'],
  tuft: ['#43806e', '#4a8a76', '#52937e', '#3d7867'],
  mountain: '#4a5f94', snow: '#c4d2f0',
  wall: '#8d92b0', roof: '#7a4658', trim: '#6c7090', glass: '#ffd27a', gate: '#2b2a3a', moss: '#4c7a64', brass: '#a58240', bank: '#22392f',
  water: '#3a6b66', waterfall: '#8fb8f0', mist: '#9fb6e0', wood: '#7e88ae', coin: '#ffffff', gold: '#ffffff', stone: '#9097b4',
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
  /** The intro's low camera, in the level's frame (the sky and the intro's collisions are placed for what it sees). */
  iCamY: number
  iCamZ: number
  icam: Vector3
  /** The level group's world placement and the camera's resting pose, to project points the way the open view sees them. */
  origin: Vector3
  tilt: number
  cam: Vector3
  elev: number
  /** The canvas size in px, rounded. */
  w: number
  h: number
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
const AX = new Vector3(1, 0, 0)
const _w = new Vector3()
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
/** Software GL (SwiftShader, llvmpipe, a blocklisted GPU) shades every pixel on the CPU: the level is drawn lighter there (see `lite`). */
export function softwareGL(c: WebGLRenderingContext | WebGL2RenderingContext) {
  const ext = c.getExtension('WEBGL_debug_renderer_info')
  return /swiftshader|basic render|llvmpipe|softpipe|software/i.test(String(c.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : c.RENDERER)))
}
/** Software GL only (`lite`): matte things drawn unlit, shaded by the same sky, sun and rim terms, instead of a physically based pass over five lights. */
function matteShader(m: MeshBasicMaterial, u: LightU) {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u)
    // The basic vertex shader only works out normals for env maps, so do it here (instancing included).
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'varying vec3 vNv;\nvoid main() {')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 objN = normal;
        #ifdef USE_INSTANCING
          mat3 im = mat3(instanceMatrix);
          objN = im * (objN / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])));
        #endif
        vNv = normalMatrix * objN;`,
      )
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform vec3 uSky;\nuniform vec3 uGround;\nuniform vec3 uSun;\nuniform vec3 uRim;\nuniform vec3 uSunDir;\nuniform mat3 uToLevel;\nvarying vec3 vNv;\nvoid main() {')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 nv = normalize(vNv);
          vec3 wn = normalize(uToLevel * (vec4(nv, 0.0) * viewMatrix).xyz);
          float up = wn.y * 0.5 + 0.5;
          vec3 add = mix(uGround, uSky, up);
          float nl = dot(wn, uSunDir);
          add += uSun * (0.1 + 0.42 * smoothstep(-0.05, 0.2, nl) + 0.48 * smoothstep(0.38, 0.62, nl));
          add += uRim * pow(1.0 - clamp(nv.z, 0.0, 1.0), 3.0) * (0.3 + 0.7 * up);
          diffuseColor.rgb *= add;
        }`,
      )
  }
  m.customProgramCacheKey = () => 'level-matte'
  return m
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
          float nl = dot(wn, uSunDir);
          add += uSun * (0.1 + 0.42 * smoothstep(-0.05, 0.2, nl) + 0.48 * smoothstep(0.38, 0.62, nl));
          float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
          add += uRim * rimF * (0.3 + 0.7 * up);
          totalEmissiveRadiance += diffuseColor.rgb * add * (1.0 - metalnessFactor);
        }`,
      )
  }
  m.customProgramCacheKey = () => (ibl ? 'level-lit-ibl' : 'level-lit')
  return m
}

/** Levels built since the page loaded (lab debug: a cold visit should build one). */
let builds = 0

function build(still: boolean, v: View, dark: boolean, tilt: number, lite = false) {
  builds++
  const P = dark ? NIGHT : DAY
  const T = levelTextures()
  const root = new Group()
  // A point at this fraction of the screen's half-width (-1 left, 1 right), at depth z down the level.
  const across = (f: number, z: number) => f * v.tanH * (v.camZ - z)
  // A point at screen position (nx, ny) in NDC, t units out along the view, and back again.
  const screenAt = (nx: number, ny: number, t: number): [number, number, number] => [
    nx * v.tanH * t,
    v.iCamY + t * (ny * TANV * COSG - SING),
    v.iCamZ - t * (ny * TANV * SING + COSG),
  ]
  const toScreen = (p: [number, number, number]) => {
    const dy = p[1] - v.iCamY
    const dz = p[2] - v.iCamZ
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
  const wideModeEarly = v.wide > 0.5
  const fallX = across(v.wide > 0.5 ? -0.6 : -0.7, -50)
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
  const flagBaseFor = (f: number) => f * (1 - v.wide) * (v.camY + flagDepth * Math.tan((1.1 * Math.PI) / 180))
  let flagBase = flagBaseFor(0.35)
  let poleH = v.wide > 0.5 ? 14.6 : 8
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
  const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0], ibl = false): Material => {
    if (!lite) return litShader(track(new MeshStandardMaterial({ toneMapped: false, envMapIntensity: 0.12, ...o })), U, ibl)
    // 8x anisotropic trilinear taps are the costliest part of a textured pixel on a CPU rasterizer.
    // shortcut: this changes the shared cached maps, fine while a page has one renderer (so one software answer); clone them if that changes.
    if (o?.map) (o.map.anisotropy = 1), (o.map.minFilter = LinearMipmapNearestFilter)
    return matteShader(track(new MeshBasicMaterial({ toneMapped: false, map: o?.map, color: o?.color, vertexColors: o?.vertexColors, side: o?.side })), U)
  }
  // Materials, each with the maps painted for it.
  const grassMat = std({ vertexColors: true, map: T.grass.map, roughness: 0.95 })
  const hillMat = std({ vertexColors: true, map: T.hill.map, roughness: 0.95 })
  const foliageMat = std({ vertexColors: true, roughness: 0.9 })
  const bladeMat = std({ vertexColors: true, side: DoubleSide, roughness: 0.9 })
  const brickMat = std({ map: T.brick.map, normalMap: T.brick.normalMap, normalScale: new Vector2(0.8, 0.8), roughness: 0.7 })
  const rockMat = std({ map: T.rock.map, roughness: 0.9 })
  const woodMat = std({ map: T.wood.map, color: P.wood, roughness: 0.8 })
  const goldMat = std({ map: T.gold.map, normalMap: T.gold.normalMap, normalScale: new Vector2(1.2, 1.2), metalness: 0.7, roughness: 0.3, envMapIntensity: 1.1, emissive: new Color('#f6c030'), emissiveIntensity: P.coinGlow * 0.15 }, true)
  const coinMat = std({ map: T.coin, metalness: 0.8, roughness: 0.3, envMapIntensity: 2.4, emissive: new Color('#f6c030'), emissiveIntensity: 0.14 + P.coinGlow * 0.35 }, true)
  const pipeMat = lite ? std({ vertexColors: true }) : litShader(track(new MeshPhysicalMaterial({ toneMapped: false, vertexColors: true, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.85 })), U, true)
    const castleMat = std({ map: T.stone.map, normalMap: T.stone.normalMap, normalScale: new Vector2(0.6, 0.6), vertexColors: true, roughness: 0.85 })
  const mountainMat = std({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.05 })
  const flagMat = std({ vertexColors: true, side: DoubleSide, roughness: 0.45, metalness: 0.25, envMapIntensity: 0.5 }, true)
  const waterMat = std({ vertexColors: true, color: P.water, map: T.water.map, roughness: 0.3, metalness: 0, envMapIntensity: 0.35 }, true)
  const bankMat = std({ vertexColors: true, roughness: 1 })
  const brassMat = std({ color: P.brass, metalness: 0.85, roughness: 0.3, envMapIntensity: 1.6 }, true)
  const foamMat = track(new MeshBasicMaterial({ color: dark ? '#7f93b4' : '#ffffff', vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }))
  foamMat.forceSinglePass = true
  const splashMat = track(new MeshBasicMaterial({ map: T.mist, color: P.mist, transparent: true, opacity: dark ? 0.45 : 0.9, depthWrite: false, toneMapped: false }))
  const fallMat = track(new MeshBasicMaterial({ map: T.fall, color: P.waterfall, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }))
  fallMat.forceSinglePass = true
  const windowMat = track(new MeshBasicMaterial({ color: P.glass, toneMapped: false }))
  const shadowMat = track(new MeshBasicMaterial({ map: T.blob, transparent: true, opacity: P.shadow * 1.4, depthWrite: false, toneMapped: false, color: '#0c1a14', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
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

  // ---- Keeping props off the DSi, the Music button and the frame edges, as seen from both camera poses
  // (the intro's low one, which the layout is built for, and the open view's high one).
  const makeProj = (cam: Vector3, elev: number) => (p: [number, number, number]) => {
    _w.set(p[0], p[1], p[2]).multiplyScalar(SCALE).applyAxisAngle(AX, v.tilt).add(v.origin).sub(cam)
    const depth = -(_w.y * Math.sin(elev) + _w.z * Math.cos(elev))
    if (depth < 0.05) return { x: 9, y: 9, t: 1 }
    return { x: _w.x / (depth * v.tanH), y: (_w.y * Math.cos(elev) - _w.z * Math.sin(elev)) / (depth * TANV), t: depth / SCALE }
  }
  const toOpen = makeProj(v.cam, v.elev)
  // Half way through the intro's rise: the camera between its low and high poses.
  const toMid = makeProj(new Vector3().lerpVectors(v.icam, v.cam, 0.5), (INTRO_ELEV + v.elev) / 2)
  const lerpW = (a: number, b: number) => a + (b - a) * v.wide
  // The shut and spinning DSi in the intro, as one box (wide: a broad low box; tall: nearly the width of the screen).
  const introRect: Rect = [-lerpW(0.87, 0.6), -lerpW(0.32, 0.72), lerpW(0.87, 0.6), lerpW(0.34, 0.62)]
  const openRects = deviceRects(0.05 / A, 0.05)
  // The case-colour swatches and the Music button, top right: about 232 by 56 px of the corner.
  const buttonBox: Rect = [1 - 232 / (v.w / 2), 1 - 56 / (v.h / 2), 1, 1]
  const boxFor = (proj: (p: [number, number, number]) => { x: number; y: number; t: number }, p: [number, number, number], hw: number, up: number, down: number): Rect => {
    const c = proj(p)
    return [c.x - hw / (c.t * v.tanH), c.y - down / (c.t * TANV), c.x + hw / (c.t * v.tanH), c.y + up / (c.t * TANV)]
  }
  const cut = (b: Rect) => (b[0] < -0.97 && b[2] > -0.97) || (b[0] < 0.97 && b[2] > 0.97) || (b[1] < -0.97 && b[3] > -0.97) || (b[1] < 0.97 && b[3] > 0.97)
  /** A prop of this half-width, height above and depth below its point is clear of the DSi and the button in both poses (and, if asked, whole in the frame). */
  const clearOf = (p: [number, number, number], hw: number, up: number, down: number, edges: boolean, pad = 0) => {
    for (const [proj, rects] of [[toScreen, [introRect]], [toOpen, openRects], [toMid, [introRect]]] as const) {
      const b = boxFor(proj, p, hw, up, down)
      if (rects.some(rr => overlaps(b, [rr[0] - pad, rr[1] - pad, rr[2] + pad, rr[3] + pad])) || overlaps(b, buttonBox)) return false
      if (edges && cut(b)) return false
    }
    return true
  }

  // On a tall window the flag (pole and pennant) must stay whole and clear of the top bar in the intro, the mid-spin and the open pose:
  // lower the flag's hill and shorten the pole until it does.
  if (v.wide <= 0.5) {
    const flagOk = (fb: number, ph: number) => {
      for (const f of [toScreen, toMid, toOpen]) {
        const top = f([pathX(FZ), fb + 1.4 + ph + 1.6, FZ])
        const left = f([pathX(FZ) - 3.8, fb + 1.4 + ph, FZ])
        if (top.y > 0.8 || overlaps([left.x, left.y - 0.1, top.x + 0.05, top.y], [buttonBox[0], buttonBox[1] - 0.06, 1, 1])) return false
      }
      return true
    }
    for (const [f, ph] of [[0.35, 8], [0.25, 6.5], [0.15, 5.5], [0.05, 5], [0, 4.5]]) {
      flagBase = flagBaseFor(f)
      poleH = ph
      if (flagOk(flagBase, poleH)) break
    }
  }

  // The meadow: a patched, textured grass top over a layer of soil rock, running far off.
  const LEN = 200
  const gr = rng(5)
  const grassGeo = track(new PlaneGeometry(240, LEN, 60, 50))
  grassGeo.rotateX(-Math.PI / 2)
  grassGeo.translate(0, 0, 9 - LEN / 2)
  {
    // Big soft patches of lighter and darker grass, from a few overlapping bumps.
    const bumps = Array.from({ length: 110 }, () => ({ x: (gr() - 0.5) * 240, z: 9 - gr() * LEN, r: 5 + gr() * 14, k: gr() < 0.5 ? 1 : -1 }))
    const gc = new Color(P.grass)
    const hi = new Color(P.grassHi)
    const mixc = new Color()
    paintVertices(scaleUV(grassGeo, 240 / 12, LEN / 12), p => {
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
        p: [cx + k * Math.cos(ry), 0.1 + r() * 0.012, z - k * Math.sin(ry)],
        s: [1.1, 0.22, 1.36],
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
  ].filter(([x, z, h]) => !inStream(x, z, 3.2) && clearOf([x, 0, z], 1.1, h, 0, false)) as [number, number, number][]
  const bodies: Item[] = []
  const rims: Item[] = []
  const bands: Item[] = []
  const rivets: Item[] = []
  const shadows: Item[] = []
  const pipeColors = P.pipe
  pipeSpots.forEach(([x, z, h], i) => {
    const color = pipeColors[i % pipeColors.length]
    bodies.push({ p: [x, (h - 0.55) / 2, z], s: [1, h - 0.55, 1], color })
    rims.push({ p: [x, h - 0.275, z], s: [1, 0.55, 1], color: P.rim })
    shadows.push({ p: [x + 0.4, 0.035, z - 0.1], s: [3.3, 1, 3.3] })
    // A brass band just under the rim, with rivets round it.
    const by = h - 0.55 - 0.14
    bands.push({ p: [x, by, z] })
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2
      rivets.push({ p: [x + Math.cos(a) * 0.87, by, z + Math.sin(a) * 0.87] })
    }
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
  add(new CylinderGeometry(0.83, 0.83, 0.26, 28, 1, true), brassMat, bands)
  add(new SphereGeometry(0.085, 8, 6), brassMat, rivets)

  // Floating platforms: gold crates (alone or on a mossy stone slab) and little pairs of bricks. Each is whole on
  // screen and clear of the DSi and the button, in both camera poses, and clear of the path's far end.
  const blocks: Item[] = []
  const goldBlocks: Item[] = []
  const flagTop = toScreen([pathX(FZ), flagBase + poleH + 2, FZ])
  const roadNearEnd = toScreen([pathX(-80), 0, -80])
  const roadEnd = toScreen([pathX(FZ), flagBase, FZ])
  const endBox: Rect = [
    Math.min(roadNearEnd.x, roadEnd.x, flagTop.x) - 0.12,
    Math.min(roadEnd.y, roadNearEnd.y) - 0.08,
    Math.max(roadNearEnd.x, roadEnd.x, flagTop.x) + 0.2,
    flagTop.y + 0.08,
  ]
  const taken: Rect[] = []
  const coins: Item[] = []
  const pipeBoxes = [toScreen, toOpen, toMid].map(f => pipeSpots.map(([x, z, h]) => boxFor(f, [x, 0, z], 1.5, h + 0.4, 0)))
  const platform = (kind: 'crate' | 'slab' | 'bricks', cx: number, z: number, y: number) => {
    const hw = kind === 'bricks' ? 1.5 : 1.15
    if (!clearOf([cx, y, z], hw + 0.2, 1, 1.2, true)) return
    // Never in line with a pipe: a pipe poking up behind a block reads as sitting on it.
    if ([toScreen, toOpen, toMid].some((f, i) => pipeBoxes[i].some(b => overlaps(b, boxFor(f, [cx, y, z], hw + 0.5, 1.4, 1.5))))) return
    const c = toScreen([cx, y, z])
    const box = around(c.x, c.y, (hw + 0.5) / (c.t * v.tanH), 1.4 / (c.t * TANV))
    if (overlaps(box, endBox) || taken.some(b => overlaps(b, box))) return
    taken.push(box)
    if (kind === 'bricks') {
      blocks.push({ p: [cx - 0.72, y, z], s: [1.3, 1.3, 1.3], color: P.brick[0] }, { p: [cx + 0.72, y, z], s: [1.3, 1.3, 1.3], color: P.brick[2] })
    } else {
      if (kind === 'slab') stones.push({ p: [cx, y - 0.95, z], s: [1.9, 0.42, 1.6], ry: cx, color: P.moss })
      goldBlocks.push({ p: [cx, y, z], s: [1.25, 1.25, 1.25], ry: (cx % 1) * 0.3 })
    }
  }
  platform('crate', pathX(-14), -14, 6.2)
  platform('bricks', pathX(-36), -36, 5.8)
  platform('slab', pathX(-26), -26, 7)
  platform('crate', pathX(-50), -50, 6.8)
  platform('bricks', pathX(-64), -64, 6)
  platform('slab', across(-0.82, -18), -18, 5.6)
  platform('crate', across(-0.84, -34), -34, 6.6)
  platform('bricks', across(-0.86, -8), -8, 5.2)
  platform('crate', across(-0.56, -22), -22, 6.2)
  platform('slab', across(-0.9, -28), -28, 5)
  // The flag's base is a block too.
  blocks.push({ p: [pathX(FZ), flagBase + 0.7, FZ], s: [2.4, 1.4, 2.4], color: P.brick[2] })
  blocks.push(...bricks)

  // One deliberate arc of coins down the middle of the path, standing on edge and spinning slowly. A coin is kept only if
  // it is clear of the DSi and the edges, and does not touch another coin on screen from any of the three poses.
  {
    const coinBoxes: Rect[][] = [[], [], []]
    for (let i = 0; i < 14 && coins.length < 6; i++) {
      const t = i / 13
      const z = -9 - t * 17
      const cx = pathX(z)
      const y = 1.3 + Math.sin(Math.PI * t) * 1.9
      if (inStream(cx, z, 1) || !clearOf([cx, y, z], 0.5, 0.5, 0.5, true, 0.08)) continue
      const boxes = [toScreen, toOpen, toMid].map(f => boxFor(f, [cx, y, z], 0.75, 0.75, 0.75))
      if (boxes.some((b, k) => coinBoxes[k].some(o => overlaps(b, o)))) continue
      boxes.forEach((b, k) => coinBoxes[k].push(b))
      coins.push({ p: [cx, y, z], s: [1, 1, 1], ry: 0.5 })
    }
  }
  const coinGeo = track(new CylinderGeometry(0.42, 0.42, 0.1, 22).rotateX(Math.PI / 2))
  const coinMesh = add(coinGeo, coinMat, coins)
  const coinPhase = coins.map((_, i) => i * 0.3)

  // The wooden bridge where the path meets the stream: planks on a shallow arch, with posts and rails.
  const planks: Item[] = []
  {
    const span = 2 * (STREAM_W + 1.5)
    const yAt = (_t: number) => 0.27
    const side = (z: number, off: number): [number, number, number] => {
      const ry = pathRy(z)
      return [pathX(z) + off * Math.cos(ry), 0, z - off * Math.sin(ry)]
    }
    // The deck: a few long, flat boards (the texture draws the planks) over one dark beam, so no gaps and no steps show.
    const pieces = 4
    for (let i = 0; i < pieces; i++) {
      const z = bridgeZ + span / 2 - ((i + 0.5) / pieces) * span
      const c = side(z, 0)
      planks.push({ p: [c[0], 0.27 - 0.08, z], s: [4.1, 0.16, span / pieces + 0.14], ry: pathRy(z) })
    }
    {
      const c = side(bridgeZ, 0)
      planks.push({ p: [c[0], 0.27 - 0.26, bridgeZ], s: [4.2, 0.24, span + 0.1], ry: pathRy(bridgeZ), color: '#4a382a' })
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
  // The stream: a darker wet bank, the water (darker down the middle, with white ripple lines) and a foam line at each
  // edge, with stones in clusters along the banks, some half in the water.
  {
    const x0 = -62
    const x1 = 56
    const seg = 90
    const ribbon = (halfW: number, shift: number, cols: number[], yAt: (a: number) => number, colorAt: (a: number, i: number) => number[], uvU: number) => {
      const pos: number[] = []
      const col: number[] = []
      const uvs: number[] = []
      const idx: number[] = []
      const n = cols.length
      for (let i = 0; i <= seg; i++) {
        const x = x0 + (i / seg) * (x1 - x0)
        const zc = streamZ(x) + shift
        cols.forEach((a, j) => {
          pos.push(x, yAt(a), zc + a * halfW)
          col.push(...colorAt(a, i))
          uvs.push(x / uvU, (a + 1) * 0.5 * 0.5)
        })
        if (i) for (let j = 0; j < n - 1; j++) {
          const a = (i - 1) * n + j
          const b = i * n + j
          idx.push(a, a + 1, b, a + 1, b + 1, b)
        }
      }
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(pos, 3))
      g.setAttribute('color', new Float32BufferAttribute(col, col.length / pos.length * 3))
      g.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
      g.setIndex(idx)
      g.computeVertexNormals()
      return g
    }
    const gcol = new Color(P.grass)
    const bcol = new Color(P.bank)
    const mixc = new Color()
    const bank = track(ribbon(STREAM_W + 1.1, 0, [-1, -0.8, -0.55, 0.55, 0.8, 1], () => 0.022, a => {
      mixc.copy(gcol).lerp(bcol, smooth((0.95 - Math.abs(a)) / 0.4))
      return [mixc.r, mixc.g, mixc.b]
    }, 5))
    root.add(new Mesh(bank, bankMat))
    const water = track(ribbon(STREAM_W, 0, [-1, -0.82, -0.35, 0.35, 0.82, 1], a => (Math.abs(a) > 0.9 ? 0.04 : 0.065), a => {
      const c = 0.74 + 0.26 * Math.min(1, Math.abs(a) ** 1.3 * 1.15)
      return [c, c, c]
    }, 5))
    root.add(new Mesh(water, waterMat))
    const fr = rng(81)
    const phase = Array.from({ length: seg + 1 }, () => 0.5 + fr() * 0.5)
    const foam = (sd: number) => ribbon(0.36, sd * (STREAM_W - 0.14), [-1, 0, 1], () => 0.085, (a, i) => [1, 1, 1, (1 - Math.abs(a)) * phase[i]], 5)
    const foams = track(mergeGeometries([foam(-1), foam(1)]) as BufferGeometry)
    const foamMesh = new Mesh(foams, foamMat)
    foamMesh.renderOrder = 2
    root.add(foamMesh)
    // Stones: a few clusters, one big stone and smaller ones round it, on the bank or in the water.
    const sc2 = rng(63)
    for (let tries = 0, made = 0; tries < 120 && made < 16; tries++) {
      const cxs = x0 + 6 + sc2() * (x1 - x0 - 12)
      if (Math.abs(cxs - pathX(streamZ(cxs))) < 5) continue
      const sd = sc2() < 0.5 ? -1 : 1
      const base = streamZ(cxs) + sd * (STREAM_W + (sc2() - 0.6) * 1.3)
      made++
      const cnt = 2 + Math.floor(sc2() * 4)
      for (let k = 0; k < cnt; k++) {
        const sz = k === 0 ? 0.8 + sc2() * 0.7 : 0.25 + sc2() * 0.5
        const ox = k === 0 ? 0 : (sc2() - 0.5) * 2.4
        const oz = k === 0 ? 0 : (sc2() - 0.5) * 1.5
        stones.push({ p: [cxs + ox, sz * 0.1, base + oz], s: [sz * (0.9 + sc2() * 0.4), sz * 0.62, sz], ry: sc2() * 6, color: P.rock[Math.floor(sc2() * P.rock.length)] })
        if (k === 0) shadows.push({ p: [cxs + sz * 0.5, 0.035, base - sz * 0.3], s: [sz * 3, 1, sz * 3] })
      }
    }
  }

  // Where things may grow: off the path, the stream, the pipes and the fence.
  // The ground just under the DSi, in each pose, is kept bare so its shadow shows there.
  const shadowZones = (() => {
    const introB = lerpW(-0.15, -0.36)
    const hw = Math.min(0.92, halfX * 0.9)
    return [0, 0.25, 0.5, 0.75, 1].map(t => {
      const f = makeProj(new Vector3().lerpVectors(v.icam, v.cam, t), INTRO_ELEV + (v.elev - INTRO_ELEV) * t)
      const yb = introB * (1 - t) + -halfY * t
      return [f, [-hw * 0.8, yb - 0.2, hw * 0.8, yb + 0.03] as Rect] as const
    })
  })()
  const inShadowZone = (x: number, z: number) => shadowZones.some(([f, rect]) => { const q = f([x, 0, z]); return q.x > rect[0] && q.x < rect[2] && q.y > rect[1] && q.y < rect[3] })
  const free = (x: number, z: number, pad = 0) =>
    !inShadowZone(x, z) && Math.abs(x - pathX(z)) > 3.1 + pad && !inStream(x, z, 0.9 + pad) && !pipeSpots.some(([px, pz]) => Math.hypot(px - x, pz - z) < 1.9 + pad)
  const sr = rng(77)

  // The waterfall: rounded boulders piled either side of a curved sheet of water with a soft edge, a splash pool with foam, mist.
  const fallZ = -52
  const fallH = 13
  const cliffs: Item[] = []
  // Smaller on a tall window, where the level is seen narrow.
  const fk = wideModeEarly ? 1 : 0.5
  {
    const boulder = (x: number, z: number, sx: number, sy: number, sz: number, c: number) => cliffs.push({ p: [fallX + x * fk, sy * 0.3 * fk, fallZ + z * fk], s: [sx * 0.85 * fk, sy * 0.85 * fk, sz * 0.85 * fk], ry: sr() * 6, color: P.rock[c % P.rock.length] })
    boulder(0, -4.4, 11.5, 15, 5.5, 0)
    boulder(-5.4, -2, 4.8, 9.5, 4.4, 1)
    boulder(5.4, -1.8, 4.6, 10.5, 4.2, 2)
    boulder(-8.8, -3.4, 4.6, 6, 4.6, 3)
    boulder(8.8, -3, 4.2, 5.2, 4.2, 0)
    boulder(-3.3, 0.4, 2.6, 3.2, 2.4, 2)
    boulder(3.6, 0.6, 2.5, 2.8, 2.3, 1)
    // The sheet: a ribbon that leaves the cliff top in a curved lip, drops, and bulges a little at the foot; clear at its sides.
    const cols = [-1, -0.62, 0, 0.62, 1]
    const rows = 16
    const pos: number[] = []
    const col: number[] = []
    const uvs: number[] = []
    const idx: number[] = []
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      const y = 0.4 + fallH * (1 - t)
      const z = -1.1 * (1 - smooth(t / 0.16)) + 0.5 * smooth((t - 0.6) / 0.4)
      cols.forEach((a, i) => {
        const w = 2.5 * (1 + 0.1 * t)
        pos.push(a * w, y - (1 - smooth(t / 0.12)) * 0.5, z)
        const edge = Math.abs(a) > 0.9 ? 0 : Math.abs(a) > 0.6 ? 0.85 : 1
        col.push(1, 1, 1, edge * (t < 0.04 ? 0.7 : 1))
        uvs.push((a + 1) * 0.5, t * 2.4)
        if (j && i) {
          const b = j * cols.length + i
          const aa = (j - 1) * cols.length + i - 1
          idx.push(aa, b - 1, aa + 1, aa + 1, b - 1, b)
        }
      })
    }
    const sheet = track(new BufferGeometry())
    sheet.setAttribute('position', new Float32BufferAttribute(pos, 3))
    sheet.setAttribute('color', new Float32BufferAttribute(col, 4))
    sheet.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    sheet.setIndex(idx)
    const fall = new Mesh(sheet, fallMat)
    fall.position.set(fallX, 0, fallZ)
    fall.renderOrder = 3
    fall.scale.setScalar(fk)
    root.add(fall)
    // The splash pool at the foot, with foam on it.
    const pool = track(flatColor(scaleUV(new PlaneGeometry(13, 7).rotateX(-Math.PI / 2), 1.6, 1)))
    const poolMesh = new Mesh(pool, waterMat)
    poolMesh.position.set(fallX, 0.07, fallZ + 3.6 * fk)
    poolMesh.scale.setScalar(fk)
    root.add(poolMesh)
    const splash = track(mergeGeometries([
      new PlaneGeometry(6.5, 3).rotateX(-Math.PI / 2).translate(0, 0.14, 0.6),
      new PlaneGeometry(9.5, 5.2).rotateX(-Math.PI / 2).translate(0, 0.13, 2.8),
      new PlaneGeometry(4.5, 2.2).rotateX(-Math.PI / 2).translate(-2.8, 0.15, 4.6),
      new PlaneGeometry(6.2, 2.2).rotateX(-Math.PI / 2).translate(0, fallH + 0.55, -0.7),
    ]) as BufferGeometry)
    const splashMesh = new Mesh(splash, splashMat)
    splashMesh.position.set(fallX, 0, fallZ)
    splashMesh.renderOrder = 2
    splashMesh.scale.setScalar(fk)
    root.add(splashMesh)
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
  const mist = new Points(mistGeo, track(new PointsMaterial({ map: T.mist, color: P.mist, size: wideModeEarly ? 5.5 : 3, sizeAttenuation: true, transparent: true, opacity: (wideModeEarly ? 0.42 : 0.2) * (dark ? 0.35 : 1), depthWrite: false, toneMapped: false })))
  mist.frustumCulled = false
  if (!lite) root.add(mist)

  // The landmark at the path's far end: a hillside fort (one squat tower, a gatehouse, a stepped wall), a stone arch bridge
  // and a windmill. It is placed to the left of the path's end, away from the flag, and only if it fits whole in the frame
  // clear of the DSi and the button; otherwise it is left out (the hills and mountains carry the skyline).
  const wideMode = v.wide > 0.5
  const LM_X0 = wideMode ? -38 : -17
  const LM_X1 = wideMode ? 36 : 12
  const lm = (() => {
    const fx0 = pathX(FZ)
    const cz = FZ - 14
    for (const dx of wideMode ? [-34, -28, -42, -22, 34] : [-12, -18, -6, 14]) {
      for (let k = wideMode ? 0.62 : 0.55; k > 0.26; k *= 0.93) {
        const cx = fx0 + dx
        if (Math.abs(cx - 8 * k - fx0) < 9 || Math.abs(cx + 6 * k - fx0) < 9) continue
        const H = 9 + flagBase / k
        const topY = -1.2 + (H + 16) * k
        const pts = [[cx + LM_X0 * k, -1.2], [cx + LM_X1 * k, -1.2], [cx + LM_X0 * k, topY], [cx + LM_X1 * k, topY]].map(([x, y]) => toScreen([x, y, cz]))
        const box: Rect = [Math.min(...pts.map(q => q.x)), Math.min(...pts.map(q => q.y)), Math.max(...pts.map(q => q.x)), Math.max(...pts.map(q => q.y))]
        if (box[0] < -0.9 || box[2] > 0.9 || box[3] > 0.86 || overlaps(box, buttonBox) || (!wideMode && overlaps(box, introRect))) continue
        return { cx, cz, k, H, box }
      }
    }
    return null
  })()

  // Round hills in layers, paler the further they are, with a crest that catches the light.
  const hills: Item[] = []
  const hr = rng(21)
  const hillAt = (x: number, z: number, w: number, hgt: number, far: number) => {
    if (Math.abs(x - pathX(z)) < w + 8) return
    if (lm && z < -45 && Math.abs(x - lm.cx) < w + 44 * lm.k) return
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
  if (lm) {
    hills.push({ p: [lm.cx, -1.2, lm.cz], s: [24 * lm.k, lm.H * lm.k, 21.6 * lm.k], color: P.hillNear })
    if (wideMode) {
      hills.push({ p: [lm.cx + 31 * lm.k, -1.2, lm.cz - 4 * lm.k], s: [8 * lm.k, 4 * lm.k, 7.2 * lm.k], color: P.hillNear })
      hills.push({ p: [lm.cx - 33 * lm.k, -1.2, lm.cz + 5 * lm.k], s: [7 * lm.k, 6.2 * lm.k, 6.3 * lm.k], color: P.hillNear })
    }
  }
  add(scaleUV(bakeAO(new SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0.86), 4, 2), hillMat, hills)

  // Snowy mountains on the skyline: a handful of big, closed, rounded peaks with a simple snow cap, set in two rows for depth.
  {
    const rock = new Color(P.mountain)
    const snow = new Color(P.snow)
    const mix = new Color()
    const profile = [[1, 0], [0.9, 0.18], [0.74, 0.4], [0.55, 0.6], [0.35, 0.78], [0.17, 0.92], [0.05, 0.99], [0, 1]].map(([x, y]) => new Vector2(x, y))
    const peak = new LatheGeometry(profile, 16)
    const pp = peak.getAttribute('position')
    // A small, smooth radial wobble (by angle, so the seam closes).
    for (let i = 0; i < pp.count; i++) {
      const a = Math.atan2(pp.getZ(i), pp.getX(i))
      const k = 1 + 0.06 * Math.sin(a * 3 + 0.7) + 0.04 * Math.sin(a * 5)
      pp.setXYZ(i, pp.getX(i) * k, pp.getY(i), pp.getZ(i) * k)
    }
    peak.computeVertexNormals()
    paintVertices(peak, (q, n) => {
      const edge = 0.6 + 0.025 * Math.sin(Math.atan2(q.z, q.x) * 6)
      const sn = smooth((q.y - edge) / 0.05)
      const shade = 0.9 + 0.1 * Math.max(0, n.y)
      mix.copy(rock).lerp(snow, sn).multiplyScalar(shade)
      return [mix.r, mix.g, mix.b]
    })
    const ms: Item[] = []
    const mr = rng(33)
    for (let i = 0; i < 12; i++) {
      const back = i % 2
      const w = 22 + mr() * 12
      ms.push({ p: [-185 + i * 34 + (mr() - 0.5) * 8, -1, back ? -198 : -180], s: [w, (back ? 24 : 17) + mr() * 7, w * 0.8], ry: mr() * 6.28 })
    }
    add(peak, mountainMat, ms)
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
  const MOON_R = v.wide > 0.5 ? 3.6 : 3.3
  const moonAt = (() => {
    const spots = v.wide > 0.5 ? [[-0.78, 0.72], [0.55, 0.7], [0.12, 0.8], [-0.4, 0.66]] : [[-0.6, 0.78], [0.1, 0.8], [-0.2, 0.7], [0.45, 0.7]]
    const hw = (MOON_R * 1.7) / (150 * v.tanH)
    const hh = (MOON_R * 1.7) / (150 * TANV)
    const keepOut: Rect = [buttonBox[0] - 0.14, buttonBox[1] - 0.14, 1, 1]
    for (const [x, y] of spots) {
      const b = around(x, y, hw, hh)
      if (b[0] < -0.93 || b[2] > 0.93 || b[3] > 0.95 || overlaps(b, keepOut) || (lm && overlaps(b, around((lm.box[0] + lm.box[2]) / 2, (lm.box[1] + lm.box[3]) / 2, (lm.box[2] - lm.box[0]) / 2 + 0.03, (lm.box[3] - lm.box[1]) / 2 + 0.03)))) continue
      return { x, y }
    }
    return { x: spots[0][0], y: spots[0][1] }
  })()
  // A cloud is fine where it is whole in the frame and either fully behind the device or clear of its
  // outline by a margin (4% of the view height); anywhere else it is shrunk away, so none grazes an edge.
  const inner = deviceRects(0, 0)
  const outer = deviceRects(0.08 / A, 0.08)
  // The moon and the flag (pennant included) also keep clouds off them, as they drift by.
  const moonBox = around(moonAt.x, moonAt.y, (MOON_R * 2.5) / (150 * v.tanH) + 0.04, (MOON_R * 2.5) / (150 * TANV) + 0.04)
  const flagBox: Rect = [flagTop.x - 3.8 / (flagTop.t * v.tanH) - 0.05, roadEnd.y - 0.03, flagTop.x + 0.6 / (flagTop.t * v.tanH) + 0.05, flagTop.y + 0.05]
  const cloudClear = (nx: number, ny: number, w: number, h: number) => {
    const box = around(nx, ny, w, h)
    if (overlaps(box, moonBox) || overlaps(box, flagBox)) return false
    if (Math.max(Math.abs(box[0]), Math.abs(box[2])) > 0.95 && Math.min(Math.abs(box[0]), Math.abs(box[2])) < 1.05) return false
    if (box[3] > 0.9) return false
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
    const s = Math.min((near ? 0.7 + cr() * 0.4 : 1.2 + cr() * 1.0) * (0.7 + cr() * 0.4), (0.2 * t * v.tanH) / 3.3)
    const nx = -1 + cr() * 2
    const ny = HORIZON + 0.08 + cr() * 0.26
    const w = (3.3 * s) / (t * v.tanH)
    const h = (1.65 * s) / (t * TANV)
    const cy = ny + (0.45 * s) / (t * TANV)
    if (cy - h < HORIZON + 0.02 || lm && overlaps(around(nx, cy, w, h), lm.box) || Math.hypot(nx - moonAt.x, (cy - moonAt.y) * 0.9) < 0.2 + w) continue
    if (!cloudClear(nx, cy, w, h)) continue
    // Staggered, not stacked: never within 1.2 cloud widths sideways of another.
    if (placed.some(b => Math.abs(nx - (b[0] + b[2]) / 2) < 1.2 * (w + (b[2] - b[0]) / 2))) continue
    placed.push(around(nx, cy, w, h))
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

  // The landmark: built in its own units (the hill's ellipse is 24 by 21.6, H high), then scaled and set down.
  if (lm) {
    const H = lm.H
    const surf = (x: number, z: number, h = H, w = 24, d = 21.6, ox = 0, oz = 0) => h * Math.sqrt(Math.max(0, 1 - ((x - ox) / w) ** 2 - ((z - oz) / d) ** 2))
    const TILE = 4
    const fixUV = (g: BufferGeometry, dims: [number, number][] | null) => {
      const uv = g.getAttribute('uv')
      if (dims) for (let i = 0; i < uv.count; i++) {
        const [a, b] = dims[Math.floor(i / 4)] ?? dims[0]
        uv.setXY(i, (uv.getX(i) * a) / TILE, (uv.getY(i) * b) / TILE)
      }
      return g
    }
    const paint1 = (g: BufferGeometry, color: string, floor = 0.78) => tint(bakeAO(g, floor), color)
    const cube = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, ry = 0, floor?: number) =>
      paint1(fixUV(new BoxGeometry(w, h, d), [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]).rotateY(ry).translate(x, y, z), color, floor)
    const round = (r0: number, r1: number, h: number, x: number, y: number, z: number, color: string, seg = 18) => {
      const g = new CylinderGeometry(r0, r1, h, seg).translate(x, y, z)
      const uv = g.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (r0 * 6.28)) / TILE, (uv.getY(i) * h) / TILE)
      return paint1(g, color)
    }
    // A gable roof: a three-sided prism, apex up, ridge along z before the turn.
    const gable = (w: number, h: number, len: number, x: number, y: number, z: number, ry: number) => {
      const g = new CylinderGeometry(1, 1, 1, 3, 1).rotateX(-Math.PI / 2).scale(w / 1.732, h / 1.5, len).translate(0, (0.5 * h) / 1.5, 0)
      const uv = g.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 2)
      return paint1(g.rotateY(ry).translate(x, y, z), P.roof, 0.85)
    }
    const parts: BufferGeometry[] = []
    const wins: BufferGeometry[] = []
    const win = (x: number, y: number, z: number, w = 0.8, h = 1.5) => wins.push(new BoxGeometry(w, h, 0.3).translate(x, y, z).toNonIndexed())
    // The squat round tower, with a crenellated top and a little hut on one side of it.
    const tx = 6
    const tz = -1
    const ty = surf(tx, tz) - 0.6
    parts.push(round(3.9, 4.3, 9, tx, ty + 4.5, tz, P.wall), round(4.6, 4.6, 0.9, tx, ty + 9.2, tz, P.trim))
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      parts.push(cube(1.2, 1.1, 1.0, tx + Math.cos(a) * 4.2, ty + 10.2, tz + Math.sin(a) * 4.2, P.wall, -a))
    }
    parts.push(cube(2.8, 2.2, 2.8, tx - 1.6, ty + 10.65, tz - 0.8, P.wall), gable(3.6, 1.7, 3.4, tx - 1.6, ty + 11.75, tz - 0.8, 0.4))
    win(tx, ty + 6, tz + 4.15, 0.9, 1.8)
    win(tx + 2.8, ty + 6.4, tz + 3.0, 0.8, 1.6)
    // The gatehouse, low, with a gabled roof and a dark arched door, left of the tower.
    const gx = -8
    const gz = 3.5
    const gy = surf(gx, gz) - 0.5
    parts.push(cube(6.4, 5.4, 4.6, gx, gy + 2.7, gz, P.wall, 0.12), gable(5.4, 2.6, 7, gx, gy + 5.4, gz, Math.PI / 2 + 0.12))
    parts.push(cube(2.4, 3.3, 0.5, gx - 0.3, gy + 1.65, gz + 2.5, P.gate, 0.12, 0.95), paint1(new CylinderGeometry(1.2, 1.2, 0.5, 14).rotateX(Math.PI / 2).translate(gx - 0.3, gy + 3.3, gz + 2.5), P.gate, 0.95))
    win(gx + 2, gy + 3.6, gz + 2.35, 0.8, 1.2)
    // A stepped curtain wall running down the slope from the tower, and a long low one behind.
    const wy1 = surf(-1, 1.5) - 0.6
    parts.push(cube(8.5, 5.4, 2.2, -1, wy1 + 2.7, 1.5, P.wall, 0.1))
    for (let i = 0; i < 4; i++) parts.push(cube(1.2, 1, 1.1, -4.5 + i * 2.4, wy1 + 5.9, 1.5 - i * 0.24, P.wall, 0.1))
    const wy2 = surf(-16, 5.5) - 0.5
    parts.push(cube(8, 4.2, 2.2, -16, wy2 + 2.1, 5.5, P.wall, 0.3), cube(10, 4.6, 2.2, 3, surf(3, -9) - 0.5 + 2.3, -9, P.wall, -0.15))
    // The keep behind, taller than the wall, with its own gabled roof set off to one side.
    const ky = surf(-1, -6.5) - 0.5
    parts.push(cube(7, 7, 5, -1, ky + 3.5, -6.5, P.wall, -0.1), gable(6, 3, 7.4, -1, ky + 7, -6.5, Math.PI / 2 - 0.1))
    win(-1.4, ky + 4.4, -6.5 + 2.6, 0.9, 1.6)
    win(1.4, ky + 4.4, -6.5 + 2.6, 0.9, 1.6)
    if (wideMode) {
      // The arch bridge: a deck on two arches between the fort's hill and a rocky outcrop.
      const bz = 6
      const by = 4.2
      parts.push(cube(15, 0.8, 3.4, -25.5, by, bz, P.trim), cube(15, 0.9, 0.5, -25.5, by + 0.85, bz - 1.4, P.trim), cube(15, 0.9, 0.5, -25.5, by + 0.85, bz + 1.4, P.trim))
      for (const xc of [-21.5, -29.5]) {
        for (let i = 0; i <= 10; i++) {
          const th = (i / 10) * Math.PI
          parts.push(cube(0.9, 1.4, 3.2, xc + Math.cos(th) * 3.3, by - 0.4 - Math.sin(th) * 3.3, bz, P.trim, 0).rotateZ(0))
        }
      }
      parts.push(cube(2.6, by, 3.4, -32.4, by / 2, bz, P.trim), cube(2.6, by, 3.4, -18.6, by / 2, bz, P.trim))
      // The windmill, on a mound to the right: a tapering white tower, a rust cap and four sails.
      const mx = 31
      const mz = -4
      const my = surf(mx, mz, 4, 8, 7.2, mx, mz) * 0 + 3.6
      parts.push(round(1.8, 2.7, 9.5, mx, my + 4.75, mz, P.wall, 16), round(2.8, 2.8, 0.5, mx, my + 0.3, mz, P.trim, 16))
      parts.push(paint1(new ConeGeometry(2.3, 3, 16).translate(mx, my + 11, mz), P.roof, 0.85))
      parts.push(cube(1.1, 1.9, 0.4, mx, my + 1, mz + 2.55, P.gate, 0, 0.95))
      win(mx, my + 6, mz + 2.05, 0.8, 1.2)
      for (let i = 0; i < 4; i++) {
        const a = i * (Math.PI / 2) + 0.5
        const sail = (w: number, len: number, d: number, color: string) => paint1(new BoxGeometry(w, len, d).translate(0, len / 2 + 0.4, 0).rotateZ(a).translate(mx, my + 8.6, mz + 2.7), color, 0.95)
        parts.push(sail(0.45, 6.4, 0.14, P.trim), sail(1.2, 4.6, 0.1, '#fff6e2'))
      }
    }
    const castleGeo = mergeGeometries(parts.map(g => (g.index ? g.toNonIndexed() : g))) as BufferGeometry
    const k = lm.k
    castleGeo.scale(k, k, k).translate(lm.cx, -1.2, lm.cz)
    add(castleGeo, castleMat, [{ p: [0, 0, 0] }])
    for (const g of wins) {
      g.deleteAttribute('uv')
      g.deleteAttribute('normal')
    }
    const winGeo = mergeGeometries(wins) as BufferGeometry
    winGeo.scale(k, k, k).translate(lm.cx, -1.2, lm.cz)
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
      const col = [0.8, 0.8, 0.9, 0.9, 1]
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
    // A clump is five fat, rounded leaves leaning out from the middle, darker at the foot: toy-like, not spiky.
    const leaves: BufferGeometry[] = []
    for (let i = 0; i < 5; i++) {
      const g = new SphereGeometry(1, 6, 4).scale(0.2, 0.52, 0.15).translate(0, 0.4, 0).rotateZ(-0.32).translate(0.13, 0, 0).rotateY((i / 5) * Math.PI * 2 + i * 0.4)
      paintVertices(g, q => {
        const v2 = 0.78 + 0.22 * smooth(q.y / 0.9)
        return [v2, v2, v2]
      })
      leaves.push(g)
    }
    const tuftGeo = mergeGeometries(leaves) as BufferGeometry
    for (let tries = 0, sites = 0; tries < 1500 && sites < 70; tries++) {
      const z = 5 - Math.pow(sr(), 1.35) * 45
      const x = (sr() - 0.5) * 2 * (11 + (5 - z) * 0.5)
      if (!free(x, z, -0.5)) continue
      sites++
      for (let k = 0; k < 2; k++) {
        const sc = 1 + sr() * 0.6
        tufts.push({ p: [x + (sr() - 0.5) * 1.3, 0, z + (sr() - 0.5) * 1.1], s: [sc, sc * (0.8 + sr() * 0.3), sc], ry: sr() * 6.28, color: P.tuft[Math.floor(sr() * P.tuft.length)] })
      }
    }

    // Flowers: fewer, bigger clumps near the camera. A head is a small cup of rounded petals round a gold middle; its stem is a tall blade in the tufts' mesh.
    const heads: BufferGeometry[] = []
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.28
      const g = new SphereGeometry(1, 5, 3).scale(0.17, 0.07, 0.27).rotateX(0.55).translate(0, 0.07, -0.22).rotateY(a).toNonIndexed()
      flatColor(g, 1)
      heads.push(g)
    }
    const mid = new SphereGeometry(0.15, 6, 4).scale(1, 0.7, 1).translate(0, 0.1, 0).toNonIndexed()
    paintVertices(mid, () => [1, 0.78, 0.18])
    heads.push(mid)
    const flowerGeo = mergeGeometries(heads.map(g => { g.deleteAttribute('uv'); return g })) as BufferGeometry
    const stemGeo = blade(0.4, 1, 0.1, 0.05)
    const stems: Item[] = []
    const fl = rng(123)
    const spots: [number, number][] = []
    for (let tries = 0, clumps = 0; tries < 300 && clumps < 14; tries++) {
      const cz = 3 - Math.pow(fl(), 1.2) * 18
      const cx = (fl() - 0.5) * 2 * (9 + (3 - cz) * 0.5)
      if (!free(cx, cz, 0.4) || spots.some(([sx, sz]) => Math.hypot(sx - cx, sz - cz) < 5.5)) continue
      // Nothing on the strip along the bottom of the frame, in either pose: that margin is kept clear.
      if ([toScreen, toOpen].some(f => f([cx, 0, cz]).y < -0.82)) continue
      spots.push([cx, cz])
      clumps++
      const hue = [Math.floor(fl() * P.flowers.length), Math.floor(fl() * P.flowers.length)]
      const n = 4 + Math.floor(fl() * 4)
      for (let k = 0; k < n; k++) {
        const x = cx + (fl() - 0.5) * 1.5
        const z = cz + (fl() - 0.5) * 1.3
        if (!free(x, z, 0)) continue
        const sc = 0.9 + fl() * 0.6
        const h = (0.55 + fl() * 0.45) * sc
        flowers.push({ p: [x, h, z], s: [sc, sc, sc], ry: fl() * 6.28, color: P.flowers[hue[k % 2]] })
        stems.push({ p: [x, 0, z], s: [0.7, h, 0.7], ry: fl() * 6.28, color: P.tuft[3] })
        tufts.push({ p: [x, 0, z], s: [sc, sc * 0.7, sc], ry: fl() * 6.28, color: P.tuft[1] })
      }
    }
    // Still placed when lite, so the shared random sequence (and so every later prop) is the same; just not drawn.
    if (!lite) {
      add(tuftGeo, bladeMat, tufts)
      add(stemGeo, bladeMat, stems)
      add(flowerGeo, foliageMat, flowers)
    }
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
    add(bushGeo, foliageMat, bushes)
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
    // Rounded rocks: a lumpy, smooth-shaded ball (a low-frequency wobble of the radius, the same for every rock).
    const lump = (g: BufferGeometry, amp: number) => {
      g.deleteAttribute('normal')
      g.deleteAttribute('uv')
      const merged = mergeVertices(g)
      const pp = merged.getAttribute('position')
      for (let i = 0; i < pp.count; i++) {
        const x = pp.getX(i)
        const y = pp.getY(i)
        const z = pp.getZ(i)
        const k = 1 + amp * (Math.sin(x * 3.1 + 1.3) * Math.cos(z * 2.7) + 0.6 * Math.sin(y * 4.2 + z * 1.9))
        pp.setXYZ(i, x * k, y * k, z * k)
      }
      merged.computeVertexNormals()
      // Spherical UVs, so the strata run round.
      const uv = new Float32Array(pp.count * 2)
      for (let i = 0; i < pp.count; i++) {
        const l = Math.hypot(pp.getX(i), pp.getY(i), pp.getZ(i)) || 1
        uv[i * 2] = Math.atan2(pp.getZ(i), pp.getX(i)) / 6.283 + 0.5
        uv[i * 2 + 1] = pp.getY(i) / l * 0.5 + 0.5
      }
      merged.setAttribute('uv', new Float32BufferAttribute(uv, 2))
      return merged
    }
    add(lump(new IcosahedronGeometry(1, 1), 0.1), rockMat, stones)
    if (cliffs.length) add(lump(new IcosahedronGeometry(1, 2), 0.12), rockMat, cliffs)
  }
  add(box(), woodMat, [...planks, ...rails])
  {
    // Posts run grain-up: the box's UVs swapped.
    const g = box()
    const uv = g.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i))
    add(g, woodMat, posts)
  }
  // The DSi's own soft shadow. The ground straight below a hovering DSi is off the bottom of the frame, so the shadow is not
  // placed there: each frame it is set on the ground just below the device as it appears on screen (the device's lower edge
  // moves as the camera rises), a dark, soft oval about as wide as the device.
  const dsiShadowMat = track(new MeshBasicMaterial({ map: T.dsiShadow, transparent: true, opacity: dark ? 0.5 : 0.6, depthWrite: false, toneMapped: false, color: dark ? '#050c1a' : '#030806', polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))
  dsiShadowMat.forceSinglePass = true
  const dsiShadow = new Mesh(track(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), dsiShadowMat)
  dsiShadow.frustumCulled = false
  dsiShadow.renderOrder = 2
  dsiShadow.visible = false
  root.add(dsiShadow)
  const sRay = new Raycaster()
  const sInv = new Matrix4()
  const sNdc = new Vector2()
  const sFwd = new Vector3()
  const sPlane = new Plane(new Vector3(0, 1, 0), 0)
  const sA = new Vector3()
  const sB = new Vector3()
  const sC = new Vector3()
  const hitGround = (cam: PerspectiveCamera, nx: number, ny: number, out: Vector3) => {
    sRay.setFromCamera(sNdc.set(nx, ny), cam)
    sRay.ray.applyMatrix4(sInv)
    return sRay.ray.intersectPlane(sPlane, out)
  }
  const placeDsiShadow = (cam: PerspectiveCamera) => {
    root.updateWorldMatrix(true, false)
    cam.updateMatrixWorld()
    sInv.copy(root.matrixWorld).invert()
    cam.getWorldDirection(sFwd)
    const e = Math.asin(Math.max(-1, Math.min(1, -sFwd.y)))
    const t = smooth((e - INTRO_ELEV) / (v.elev - INTRO_ELEV))
    const yb = lerpW(-0.15, -0.36) * (1 - t) + -halfY * t
    // A small, tight oval just under the device's lower edge.
    const yc = yb - 0.015
    const hh = 0.055
    const hw = Math.min(0.62, halfX * 0.72)
    if (!hitGround(cam, 0, yc + hh, sA) || !hitGround(cam, 0, yc - hh, sB) || !hitGround(cam, hw, yc, sC)) {
      dsiShadow.visible = false
      return
    }
    dsiShadow.visible = true
    dsiShadow.position.set(0, 0.07, (sA.z + sB.z) / 2)
    dsiShadow.scale.set(Math.abs(sC.x) * 2.05, 1, Math.abs(sA.z - sB.z) * 1.6)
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
    const moon = new Mesh(track(new SphereGeometry(MOON_R, 28, 18)), track(new MeshBasicMaterial({ map: T.moon, fog: false, toneMapped: false })))
    moon.position.set(...screenAt(moonAt.x, moonAt.y, 150))
    root.add(moon)
    // A soft glow: a big additive disc behind the moon, turned to face the camera.
    const halo = new Mesh(track(new PlaneGeometry(MOON_R * 6.5, MOON_R * 6.5)), track(new MeshBasicMaterial({ map: T.mist, color: '#a9bdf0', fog: false, transparent: true, opacity: 0.85, depthWrite: false, blending: AdditiveBlending, toneMapped: false })))
    halo.position.copy(moon.position)
    halo.rotation.x = -CAMERA_ELEVATION - v.tilt
    halo.renderOrder = -1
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
  const ripple = T.water.map
  const drift = (dt: number) => {
    clock += dt
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i]
      c.p[0] += dt * (0.25 + (i % 3) * 0.08)
      if (c.p[0] > 80) c.p[0] -= 160
      // Shrink away while crossing the device's outline or the frame's edge, grow back once clear.
      const sp = toScreen(c.p)
      const ok = cloudClear(sp.x, sp.y + (0.45 * (c.s as number[])[0]) / (sp.t * TANV), (3.3 * (c.s as number[])[0]) / (sp.t * v.tanH), (1.65 * (c.s as number[])[0]) / (sp.t * TANV))
      grow[i] += ((ok ? 1 : 0) - grow[i]) * Math.min(1, dt * 3)
      const k = (c.s as number[])[0] * Math.max(grow[i], 0.001)
      m.compose(pos.set(c.p[0], c.p[1], c.p[2]), q, sc.set(k, k, k))
      cloudMesh.setMatrixAt(i, m)
    }
    cloudMesh.instanceMatrix.needsUpdate = true
    coins.forEach((c, i) => {
      c.ry = 0.5 + 0.55 * Math.sin(clock * 1.3 + coinPhase[i])
    })
    writeItems(coinMesh, coins)
    if (ripple) ripple.offset.x = (ripple.offset.x - dt * 0.03) % 1
    T.fall.offset.y = (T.fall.offset.y + dt * 0.7) % 1
    setMist(clock)
  }
  const meshes: Mesh[] = []
  root.traverse(o => ((o as Mesh).isMesh || (o as Points).isPoints) && meshes.push(o as Mesh))
  return { root, placeDsiShadow, dsiShadowState: () => ({ visible: dsiShadow.visible, pos: dsiShadow.position.toArray(), scale: dsiShadow.scale.toArray(), parentVisible: dsiShadow.parent === root }),  cloudTops: clouds.map(c => { const q = toScreen([c.p[0], c.p[1] + 1.7 * (c.s as number[])[0], c.p[2]]); return [Math.round(q.x * 100) / 100, Math.round(q.y * 100) / 100] }), landmark: lm ? [Math.round(lm.cx), Math.round(lm.k * 100) / 100] : null, clouds: () => clouds.map(c => c.p.map(n => Math.round(n * 100) / 100)), drift: still ? null : drift, dispose: () => {
      // The instance buffers go with each InstancedMesh; the rest only hold tracked geometry and materials. The painted textures are cached, so they stay.
      instances.forEach(mm => mm.dispose())
      toDispose.forEach(o => o.dispose())
    }, triangles: meshes.reduce((t, mesh) => t + ((mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3) * ((mesh as InstancedMesh).count ?? 1), 0), draws: meshes.length, perMesh: meshes.map(mesh => Math.round(((mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3) * ((mesh as InstancedMesh).count ?? 1))) }
}

type Level = ReturnType<typeof build>

// How long a resize must have stopped changing the layout before the level is built again for it.
const SETTLE_MS = 150

/** The 3D level behind the DSi. `still` freezes its drift (reduced motion). */
export default function Level3D({ still, night: dark, prebuild, onBuilt }: { still: boolean; night: boolean; prebuild: boolean; onBuilt: () => void }) {
  const { scene, camera, gl } = useThree()
  // Read off the context here, not from DsiScene's state, which can land after the first build and so build the level twice.
  const software = useMemo(() => softwareGL(gl.getContext()), [gl])
  const motion = useMotion()
  // Rounded, so dragging a window edge does not rebuild the level at every step.
  const liveAspect = useThree(st => Math.round((st.size.width / Math.max(1, st.size.height)) * 20) / 20)
  // The scene fits the camera to the DSi after this renders, so the camera's real position
  // (height and distance) is read back, and the level is laid out again if it moved.
  const [camAt, setCamAt] = useState<[number, number] | null>(null)
  const [introAt, setIntroAt] = useState<[number, number] | null>(null)
  // Both of the camera's poses, read back from the camera, kept only when they moved.
  const readPoses = () => {
    // The resting pose DsiScene fits, not the camera's position mid-way through the opening rise.
    const { y, z } = (camera.userData.rest as { y: number; z: number } | undefined) ?? camera.position
    if (!camAt || Math.abs(y - camAt[0]) > 0.05 || Math.abs(z - camAt[1]) > 0.05) setCamAt([Math.round(y * 100) / 100, Math.round(z * 100) / 100])
    const intro = camera.userData.intro as { y: number; z: number } | undefined
    if (intro && (!introAt || Math.abs(intro.y - introAt[0]) > 0.05 || Math.abs(intro.z - introAt[1]) > 0.05)) setIntroAt([Math.round(intro.y * 100) / 100, Math.round(intro.z * 100) / 100])
  }
  // The DSi fits the camera in an effect that runs after this one, so the poses are read just after. No frame is drawn
  // until the shaders are compiled, so the level is built before the first frame and its shaders compile under the loading screen.
  useEffect(() => {
    const id = window.setTimeout(readPoses)
    return () => window.clearTimeout(id)
    // Once, on mount; the frames below follow any later move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // The canvas size in px, to the nearest 40, so the level knows where the Music button sits without rebuilding at every step.
  const livePxKey = useThree(st => `${Math.max(1, Math.round(st.size.width / 40)) * 40}x${Math.max(1, Math.round(st.size.height / 40)) * 40}`)
  // What the level is built for. A resize moves the size buckets first and the camera's poses a frame or more later,
  // so the first layout is taken at once and a later one only once all of it has stopped changing: one build per resize.
  const [layout, setLayout] = useState<{ aspect: number; pxKey: string; camAt: [number, number]; introAt: [number, number] | null } | null>(null)
  useEffect(() => {
    if (!camAt) return
    const next = { aspect: liveAspect, pxKey: livePxKey, camAt, introAt }
    setLayout(l => l ?? next)
    const id = window.setTimeout(() => setLayout(next), SETTLE_MS)
    return () => window.clearTimeout(id)
  }, [liveAspect, livePxKey, camAt, introAt])
  const aspect = layout?.aspect ?? liveAspect
  const pxKey = layout?.pxKey ?? livePxKey
  const builtCam = layout?.camAt ?? null
  const builtIntro = layout?.introAt ?? null
  const px = useMemo(() => pxKey.split('x').map(Number) as [number, number], [pxKey])
  const view = useMemo(() => {
    const dir = new Vector3(0, Math.sin(CAMERA_ELEVATION), Math.cos(CAMERA_ELEVATION))
    const tilt = -(CAMERA_ELEVATION - GAZE)
    const up = new Vector3(0, Math.cos(tilt), Math.sin(tilt))
    const fwd = new Vector3(0, -Math.sin(tilt), Math.cos(tilt))
    const origin = up.clone().multiplyScalar(-GAP).addScaledVector(dir, -PUSH)
    const cam = builtCam ? new Vector3(0, builtCam[0], builtCam[1]) : dir.clone().multiplyScalar(8)
    const camWorld = cam.clone()
    const rel = cam.sub(origin)
    const iw = builtIntro ? new Vector3(0, builtIntro[0], builtIntro[1]).sub(origin) : rel
    const v: View = {
      camY: rel.dot(up) / SCALE,
      camZ: rel.dot(fwd) / SCALE,
      iCamY: iw.dot(up) / SCALE,
      iCamZ: iw.dot(fwd) / SCALE,
      icam: builtIntro ? new Vector3(0, builtIntro[0], builtIntro[1]) : camWorld.clone(),
      tanH: Math.tan((30 * Math.PI) / 360) * aspect,
      wide: Math.max(0, Math.min(1, (aspect - 0.9) / 0.5)),
      origin,
      tilt,
      cam: camWorld,
      elev: 0.95,
      w: px[0],
      h: px[1],
    }
    return { tilt, origin, v }
  }, [aspect, builtCam, builtIntro, px])
  // Nothing is built until the camera's poses are known, so the page does not pay for a throw-away first build.
  // Each look (day, night) is built once per layout and kept, so switching theme only swaps which one is shown; the other
  // one is built a moment after the first, while nothing is happening.
  const store = useMemo(() => (builtCam ? { day: null as Level | null, night: null as Level | null, still, v: view.v, tilt: view.tilt, lite: software } : null), [still, view, builtCam, software])
  const level = useMemo(() => {
    if (!store) return null
    const k = dark ? 'night' : 'day'
    return (store[k] ??= build(store.still, store.v, dark, store.tilt, store.lite))
  }, [store, dark])
  useEffect(() => {
    if (!store || !prebuild) return
    const other = dark ? 'day' : 'night'
    if (store[other]) return
    const id = window.setTimeout(() => {
      store[other] ??= build(store.still, store.v, !dark, store.tilt, store.lite)
    }, 1500)
    return () => window.clearTimeout(id)
  }, [store, dark, prebuild])
  // The sky is the scene's background; the fog fades the far ground into it.
  useEffect(() => {
    const sky = skyTexture(dark)
    const prevBg = scene.background
    const prevFog = scene.fog
    scene.background = sky
    scene.fog = new Fog((dark ? NIGHT : DAY).skyHorizon, 16, 135)
    // The level sits on layer 1: the camera draws it, the contact shadow pass does not.
    camera.layers.enable(1)
    return () => {
      scene.background = prevBg
      scene.fog = prevFog
      sky.dispose()
    }
  }, [scene, camera, dark])
  useEffect(() => {
    if (!level) return
    const w = window as unknown as { __dsiLab?: Record<string, unknown> }
    const lab = (w.__dsiLab ??= {})
    lab.levelStats = () => ({ builds, software, look: dark ? 'night' : 'day', looks: [!!store?.day, !!store?.night], draws: level.draws, triangles: level.triangles, clouds: level.clouds(), landmark: level.landmark, shadow: level.dsiShadowState(), cloudTops: level.cloudTops, perMesh: level.perMesh })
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
  }, [camera, level, store, dark, software])
  useEffect(() => {
    if (level) onBuilt()
  }, [level, onBuilt])
  useEffect(
    () => () => {
      store?.day?.dispose()
      store?.night?.dispose()
    },
    [store],
  )

  useFrame((_, dt) => {
    readPoses()
    level?.placeDsiShadow(camera as PerspectiveCamera)
    // Both looks keep moving, so a switch shows the clouds and coins where they are. Reduce motion, switched on in
    // System Settings, stops them where they are.
    if (motion === 'reduce') return
    store?.day?.drift?.(Math.min(dt, 0.1))
    store?.night?.drift?.(Math.min(dt, 0.1))
  })

  return (
    <group position={view.origin} rotation={[view.tilt, 0, 0]} scale={SCALE}>
      {level && <primitive object={level.root} />}
      {/* Cool lights from behind and the left keep the black DSi's edges against the night. They are always there (dark in the day): a change in the number of lights makes three.js recompile every lit material, which would stall the switch. */}
      <directionalLight position={[0, 4, -8]} intensity={dark ? 3.2 : 0} color="#8fb4f4" />
      <directionalLight position={[-7, 2, -2]} intensity={dark ? 1.4 : 0} color="#7aa4ee" />
    </group>
  )
}
