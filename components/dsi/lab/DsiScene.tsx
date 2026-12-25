'use client'

import { createPortal as domPortal } from 'react-dom'
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { Canvas, createPortal, invalidate, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { ContactShadows, Environment, Html, Lightformer, PerformanceMonitor, useGLTF, useProgress } from '@react-three/drei'
import {
  ACESFilmicToneMapping,
  Box3,
  BoxGeometry,
  Color,
  DataTexture,
  Group,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Plane,
  Quaternion,
  Ray,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import DsiMenu, { type ScreenNodes } from '@/components/dsi/DsiMenu'
import { CreditContext } from '@/components/dsi/SettingsApp'
import ScreenSurface, { deviceAttrs } from '@/components/dsi/ScreenSurface'
import type { Button } from '@/components/dsi/input'
import { useConsoleValue, type Console } from '@/components/dsi/useConsole'
import { lessMotion, useLessMotion } from '@/components/dsi/prefs'
import Level3D from './Level3D'
import { softwareGL } from './softwareGL'
import { CASES, type CaseKey } from './caseColors'
import { CAMERA_ELEVATION, INTRO_ELEVATION } from './camera'
import { labHooks, type ButtonSpot } from './labHooks'

// CC-BY-4.0 attribution for the model, shown under System Settings > Credits.
const CREDIT = {
  model: 'https://sketchfab.com/3d-models/dsi-2d03bc1178a54658872030e22ac77c35',
  author: 'https://sketchfab.com/Cleanman00',
  license: 'http://creativecommons.org/licenses/by/4.0/',
}

// The opening: the closed DSi starts with its back to the viewer, rests there a
// moment, spins half a turn round to face them, and the lid lifts as the spin
// settles, the two overlapping a little so it reads as one movement.
const HOLD_SECONDS = 0.3
const TURN_SECONDS = 1.6
const LID_START = HOLD_SECONDS + TURN_SECONDS - 0.3
const LID_SECONDS = 1.0
const INTRO_SECONDS = LID_START + LID_SECONDS
// The intro is timed by the frames actually drawn, not the wall clock: a frame
// longer than this counts as this much, and the first few are not counted, so a
// slow phone (model, background and shaders all arriving at once) still shows it.
const MAX_FRAME_SECONDS = 1 / 30
const WARMUP_FRAMES = 3
const MAX_YAW = 0.7
const MAX_PITCH = 0.3
// Shut, the DSi faces away: half a turn from the front.
const INTRO_YAW = Math.PI
// Shut, the DSi is drawn this much smaller so its turning fits a narrow window too.
const CLOSED_SCALE = 0.85
// Where the camera sits, as an angle above the table, and how much of the view
// the open model may fill (NDC, 1 is the edge). The bottom edge leaves a margin below the model.
const FILL_X = 0.97
const FILL_Y = 0.9
// The live screens are laid out at this many CSS px and scaled onto the model.
const PANEL_W = 400
const PANEL_H = 300
// drei's <Html transform> draws one CSS px as 1/40 of a world unit.
const PX = 0.025

type Drag = { active: boolean; id: number; x: number; y: number; yaw: number; pitch: number }
interface Frame {
  center: number[]
  right: number[]
  up: number[]
  normal: number[]
  width: number
  height: number
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const unit = (t: number) => Math.max(0, Math.min(1, t))

type Kind = 'power' | 'dpad' | 'a' | 'b'

// The mesh behind each pressable button, and the invisible larger target built around it.
const BUTTONS: { kind: Kind; mesh: string; hit: string; radius: number }[] = [
  { kind: 'power', mesh: 'Power_button', hit: 'PowerHit', radius: 0.0065 },
  // The model's textures swap two labels: the mesh named Y_button shows the letter A (left), and A_button shows Y (right). A is the button a visitor sees as A.
  // Centre distances in mm, from the glb: A-B 9.4, A-X 9.4, B-Y 9.4, A-Y 13, D-pad to POWER 29 (A and Y as drawn). A and B targets of 4.5 mm leave 0.4 mm between them, and
  // reach 4.8 mm short of X and Y's own 3.1 mm edge; the D-pad (12.5) and POWER (6.5) are far apart. hitGaps() below measures the real numbers.
  { kind: 'a', mesh: 'Y_button', hit: 'AHit', radius: 0.0045 },
  { kind: 'b', mesh: 'B_button', hit: 'BHit', radius: 0.0045 },
  { kind: 'dpad', mesh: 'D_pad', hit: 'DpadHit', radius: 0.0125 },
]
const KIND_OF_NAME = new Map<string, Kind>(BUTTONS.flatMap(b => [[b.mesh, b.kind], [b.hit, b.kind]] as [string, Kind][]))
const HIT_NAMES = BUTTONS.map(b => b.hit)

// Moulded plastic: a dielectric with a thin glossy skin over a fairly matte body,
// so the softbox reflections show as crisp streaks on the edges while the
// faces stay even. The shell and the buttons differ only in how glossy.
const PLASTIC: Record<string, { roughness: number; clearcoat: number; clearcoatRoughness: number }> = {
  // The shell has no roughness map, so its value is used as is; the others scale their maps.
  Matte_plastic: { roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.28 },
  Shiny: { roughness: 0.7, clearcoat: 0.4, clearcoatRoughness: 0.25 },
  Buttons1: { roughness: 0.62, clearcoat: 0.5, clearcoatRoughness: 0.2 },
}

/** A small tiling noise as a normal map: the faint grain of moulded plastic. */
let grainTex: DataTexture | null = null
function grain() {
  if (grainTex) return grainTex
  const n = 128
  const data = new Uint8Array(n * n * 4)
  let seed = 7
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < n * n; i++) {
    data[i * 4] = 128 + (rnd() - 0.5) * 120
    data[i * 4 + 1] = 128 + (rnd() - 0.5) * 120
    data[i * 4 + 2] = 255
    data[i * 4 + 3] = 255
  }
  grainTex = new DataTexture(data, n, n, RGBAFormat)
  grainTex.wrapS = grainTex.wrapT = RepeatWrapping
  grainTex.repeat.set(14, 14)
  grainTex.generateMipmaps = true
  grainTex.minFilter = LinearMipmapLinearFilter
  grainTex.needsUpdate = true
  return grainTex
}

/** The shell's colour, shared by its material: black keeps the model's own texture; any other colour tints the shell and keeps the printed marks readable. */
const caseUniforms = { uCase: { value: new Color('#ffffff') }, uMark: { value: new Color('#ffffff') }, uUse: { value: 0 } }
// Set once the shell's shader really compiles with the tint, so the headless check sees a drawn shell, not just the uniform.
let shellCompiled = false
function shellShader(m: MeshPhysicalMaterial) {
  m.onBeforeCompile = sh => {
    shellCompiled = true
    Object.assign(sh.uniforms, caseUniforms)
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform vec3 uCase;\nuniform vec3 uMark;\nuniform float uUse;\nvoid main() {')
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, vMapUv );
          float mk = smoothstep(0.2, 0.5, dot(sampledDiffuseColor.rgb, vec3(0.3333)));
          diffuseColor.rgb *= mix(sampledDiffuseColor.rgb, mix(uCase, uMark, mk), uUse);
          diffuseColor.a *= sampledDiffuseColor.a;
        #endif`,
      )
  }
  m.customProgramCacheKey = () => 'dsi-shell'
}

/** Swaps the loader's standard materials for physical ones carrying the same maps. */
function plasticize(root: Object3D) {
  const made = new Map<MeshStandardMaterial, MeshPhysicalMaterial>()
  root.traverse(o => {
    const m = o as Mesh
    if (!m.isMesh) return
    const src = m.material as MeshStandardMaterial
    const kind = PLASTIC[src.name]
    if (!kind) return
    let mat = made.get(src)
    if (!mat) {
      mat = new MeshPhysicalMaterial({
        name: src.name,
        color: src.color,
        map: src.map,
        // The shell's scanned maps were dropped from the model (they showed as crumpled streaks); it gets a fine uniform grain instead.
        normalMap: src.normalMap ?? grain(),
        normalScale: src.normalMap ? src.normalScale : new Vector2(0.12, 0.12),
        roughnessMap: src.roughnessMap,
        metalness: 0,
        envMapIntensity: 1,
        ...kind,
      })
      if (src.name === 'Matte_plastic') shellShader(mat)
      made.set(src, mat)
    }
    m.material = mat
  })
}

/** A thin sample of the model's vertices as they are with the lid open (call after updateMatrixWorld). */
function openPoints(root: Object3D, center: Vector3, scale: number) {
  const meshes: Mesh[] = []
  let total = 0
  root.traverse(o => {
    const m = o as Mesh
    if (m.isMesh && !HIT_NAMES.includes(m.name)) {
      meshes.push(m)
      total += m.geometry.getAttribute('position').count
    }
  })
  const stride = Math.max(1, Math.ceil(total / 30000))
  const out: number[] = []
  const v = new Vector3()
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position')
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).sub(center).multiplyScalar(scale)
      out.push(v.x, v.y, v.z)
    }
  }
  return new Float32Array(out)
}

/** Hangs a DOM panel on a screen: a CSS3D plane glued to the model's screen frame. */
function ScreenPanel({ which, frame, container, setEl }: { which: 'top' | 'bottom'; frame: Frame; container: Object3D; setEl: (el: HTMLDivElement | null) => void }) {
  const q = useMemo(
    () => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(...frame.right), new Vector3(...frame.up), new Vector3(...frame.normal))),
    [frame],
  )
  const pos = useMemo(() => new Vector3(...frame.center).addScaledVector(new Vector3(...frame.normal), 0.0002), [frame])
  // The 4:3 panel is stretched to the screen's own shape (1.32 and 1.31, #78): one scale for both sides letterboxed it and the lit glass showed as pale strips.
  const sx = frame.width / (PX * PANEL_W)
  const sy = frame.height / (PX * PANEL_H)
  const group = useRef<Group>(null)
  const div = useRef<HTMLDivElement | null>(null)
  const ref = useCallback((el: HTMLDivElement | null) => {
    div.current = el
    setEl(el)
  }, [setEl])

  // For the headless checks: the drawn screen's edges and the model's screen mesh's, in mm on the screen's own axes.
  useEffect(() => {
    const fits = (labHooks().screenFit ??= {})
    fits[which] = () => {
      const g = group.current
      const screen = div.current?.querySelector<HTMLElement>('.dsi-screen')
      if (!g || !div.current || !screen) return null
      const right = new Vector3(...frame.right)
      const up = new Vector3(...frame.up)
      const center = new Vector3(...frame.center)
      const edges = (pts: Vector3[]) => {
        const r = pts.map(p => p.clone().sub(center).dot(right))
        const u = pts.map(p => p.clone().sub(center).dot(up))
        const mm = (v: number) => v * 1000
        return { left: mm(Math.min(...r)), right: mm(Math.max(...r)), bottom: mm(Math.min(...u)), top: mm(Math.max(...u)) }
      }
      g.updateMatrix()
      const mesh = container.getObjectByName(which === 'top' ? 'ScreenTop' : 'ScreenBottom') as Mesh
      container.updateMatrixWorld(true)
      const toContainer = new Matrix4().copy(container.matrixWorld).invert().multiply(mesh.matrixWorld)
      const pa = mesh.geometry.getAttribute('position')
      const meshPts = Array.from({ length: pa.count }, (_, i) => new Vector3().fromBufferAttribute(pa, i).applyMatrix4(toContainer))
      // Where .dsi-screen sits in the panel, in untransformed CSS px (offsets ignore the CSS3D transform), taken through the panel group's real matrix.
      const at = (e: HTMLElement) => {
        let x = 0
        let y = 0
        for (let n: HTMLElement | null = e; n; n = n.offsetParent as HTMLElement | null) {
          x += n.offsetLeft
          y += n.offsetTop
        }
        return { x, y }
      }
      const a = at(screen)
      const b = at(div.current)
      const x0 = a.x - b.x - PANEL_W / 2
      const y0 = PANEL_H / 2 - (a.y - b.y)
      const corners = [
        [x0, y0],
        [x0 + screen.offsetWidth, y0 - screen.offsetHeight],
      ].map(([x, y]) => new Vector3(x * PX, y * PX, 0).applyMatrix4(g.matrix))
      return { mesh: edges(meshPts), surface: edges(corners) }
    }
    return () => {
      delete fits[which]
    }
  }, [which, frame, container])

  return createPortal(
    <group ref={group} position={pos} quaternion={q} scale={[sx, sy, sx]}>
      <Html transform>
        <div ref={ref} style={{ width: PANEL_W, height: PANEL_H }} />
      </Html>
    </group>,
    container,
  )
}

// How long the shader compile may go without one more program ready before the scene starts anyway.
const STALL_MS = 15_000

/**
 * Compiles every shader the scene needs before its first frame, without blocking the page where the browser can
 * (KHR_parallel_shader_compile), and reports how many are done. Compiled on first draw instead, they held the page
 * for seconds on a first visit, with nothing on screen moving.
 */
function Precompile({ onProgress, onDone }: { onProgress: (share: number) => void; onDone: () => void }) {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    let live = true
    let finished = false
    let readyCount = -1
    let stall = 0
    const done = () => {
      if (finished) return
      finished = true
      window.clearInterval(id)
      window.clearTimeout(stall)
      if (live) onDone()
    }
    // compileAsync never settles if a material is disposed mid-poll (a resize rebuilds the level) or the context is
    // lost, so the scene goes ahead anyway once nothing more has compiled for a while.
    const wait = () => {
      window.clearTimeout(stall)
      stall = window.setTimeout(done, STALL_MS)
    }
    const tick = () => {
      // three's own programs (the types call them WebGL's), each with a non-blocking isReady().
      const programs = (gl.info.programs ?? []) as unknown as { isReady: () => boolean }[]
      if (!programs.length) return
      const n = programs.filter(p => p.isReady()).length
      onProgress(n / programs.length)
      if (n > readyCount) {
        readyCount = n
        wait()
      }
    }
    const id = window.setInterval(tick, 50)
    // A failed compile still draws (three logs the error then), so the scene is never held back for good.
    gl.compileAsync(scene, camera).then(done, done)
    wait()
    return () => {
      live = false
      window.clearInterval(id)
      window.clearTimeout(stall)
    }
    // Once, for the scene as first mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

interface DeviceBits {
  drag: MutableRefObject<Drag>
  still: boolean
  lit: boolean
  freeze: number | null
  onPress: () => void
  /** The model's A, B or D-pad was pressed. */
  onButton: (b: Button) => void
  onOpened: () => void
  registerSkip: (skip: () => void) => void
  setTopEl: (el: HTMLDivElement | null) => void
  setBottomEl: (el: HTMLDivElement | null) => void
  onReady: () => void
  /** Bumped when the WebGL context comes back, so the soft shadow is drawn again. */
  gen: number
}

function Device({ drag, still, lit, freeze, onPress, onButton, onOpened, registerSkip, setTopEl, setBottomEl, onReady, gen }: DeviceBits) {
  const { scene } = useGLTF('/models/dsi.glb', false)
  const { camera, gl } = useThree()
  const pivot = useRef<Group>(null)
  const started = useRef(false)
  // Frames drawn so far and the intro time they add up to.
  const frames = useRef(0)
  const introTime = useRef(0)
  const pose = useRef({ yaw: 0, lid: 0 })
  const [opened, setOpened] = useState(false)
  // The intro's end happens once, however many frames run before React commits `opened`.
  const openedRef = useRef(false)
  // Set when POWER is pressed mid-intro: the intro is over at once.
  const skipped = useRef(false)
  // Whether the DSi is moving (the intro, a drag or its ease back), so the contact shadow is only redrawn then.
  const [moving, setMoving] = useState(true)
  const hovering = useRef<Kind | null>(null)
  const litRef = useRef(lit)
  litRef.current = lit
  // Where the camera looks, so the shut DSi can be brought to it.
  const aim = useRef(new Vector3())

  const rig = useMemo(() => {
    // useGLTF hands every mount the same cached scene, still carrying the centring
    // offset the last mount's <primitive> gave it, so everything below would be
    // measured shifted by it (hit targets off their buttons, the fit off-centre).
    // Measure from the model's own origin instead.
    scene.position.set(0, 0, 0)
    scene.rotation.set(0, 0, 0)
    scene.scale.set(1, 1, 1)
    scene.removeFromParent()
    plasticize(scene)
    const lid = scene.getObjectByName('Lid') as Object3D
    const base = scene.getObjectByName('Base') as Object3D
    const axis = new Vector3(...(lid.userData.hingeAxis as [number, number, number]))
    const closeAngle = lid.userData.closeAngle as number
    const screenMat = new MeshStandardMaterial({ color: new Color('#050607'), roughness: 0.14, metalness: 0, envMapIntensity: 1.4 })
    for (const name of ['ScreenTop', 'ScreenBottom']) {
      const m = scene.getObjectByName(name) as Mesh | undefined
      if (m) m.material = screenMat
    }
    // POWER, A, B and the D-pad each get their own material so they can light up
    // on hover, and a larger invisible target so a 4 mm button is not hard to hit.
    const buttonMats = new Map<Kind, MeshPhysicalMaterial>()
    for (const b of BUTTONS) {
      const mesh = scene.getObjectByName(b.mesh) as Mesh
      const mat = (mesh.material as MeshPhysicalMaterial).clone()
      mesh.material = mat
      buttonMats.set(b.kind, mat)
    }
    lid.quaternion.setFromAxisAngle(axis, 0)
    scene.updateMatrixWorld(true)
    // useGLTF hands every mount the same cached scene, so drop what an earlier
    // mount added before measuring or adding again.
    for (const name of [...HIT_NAMES, 'HingeBacking']) scene.getObjectByName(name)?.removeFromParent()
    const hits = new Map<Kind, Mesh>()
    for (const b of BUTTONS) {
      const bb = new Box3().setFromObject(scene.getObjectByName(b.mesh) as Object3D)
      const target = new Mesh(new SphereGeometry(b.radius, 12, 8), new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
      target.name = b.hit
      target.position.copy(bb.getCenter(new Vector3()))
      scene.add(target)
      hits.set(b.kind, target)
    }
    const hit = hits.get('power') as Mesh
    // Real gaps between targets, and from each to the X and Y buttons it must not swallow (a button's size is its largest box side over two).
    const hitGaps: { a: string; b: string; gap: number }[] = []
    const centreOf = (o: Object3D) => new Box3().setFromObject(o).getCenter(new Vector3())
    BUTTONS.forEach((x, i) => {
      for (const y of BUTTONS.slice(i + 1)) {
        hitGaps.push({ a: x.hit, b: y.hit, gap: hits.get(x.kind)!.position.distanceTo(hits.get(y.kind)!.position) - x.radius - y.radius })
      }
      for (const other of ['X_button', 'A_button']) {
        const o = scene.getObjectByName(other) as Object3D
        const r = new Box3().setFromObject(o).getSize(new Vector3())
        hitGaps.push({ a: x.hit, b: other, gap: hits.get(x.kind)!.position.distanceTo(centreOf(o)) - x.radius - Math.max(r.x, r.y, r.z) / 2 })
      }
    })
    scene.updateMatrixWorld(true)
    const box = new Box3().setFromObject(scene)
    const center = box.getCenter(new Vector3())
    const size = box.getSize(new Vector3())
    const scale = 3.4 / Math.max(size.x, size.y, size.z)
    const points = openPoints(scene, center, scale)
    // Shut, the DSi lies lower than its open middle; the opening lifts it from there.
    lid.quaternion.setFromAxisAngle(axis, closeAngle)
    scene.updateMatrixWorld(true)
    const closedAt = new Box3().setFromObject(scene).getCenter(new Vector3()).sub(center).multiplyScalar(scale)
    lid.quaternion.setFromAxisAngle(axis, 0)
    scene.updateMatrixWorld(true)
    // The lowest point of the open model, in scene units, where the contact shadow sits.
    let floor = Infinity
    for (let i = 1; i < points.length; i += 3) floor = Math.min(floor, points[i])
    // Where the lid's lower rim meets the hinge, a gap shows the page through the model as thin pale lines. A thin dark bar right behind it, as seen from the camera, fills the gap without being seen anywhere else.
    {
      const hinge = scene.worldToLocal(lid.getWorldPosition(new Vector3()))
      const toCam = new Vector3(0, Math.sin(CAMERA_ELEVATION), Math.cos(CAMERA_ELEVATION))
      const camUp = new Vector3(0, Math.cos(CAMERA_ELEVATION), -Math.sin(CAMERA_ELEVATION))
      const bar = new Mesh(new BoxGeometry(size.x * 0.84, 0.004, 0.004), new MeshBasicMaterial({ color: '#0b0c0e' }))
      bar.name = 'HingeBacking'
      bar.raycast = () => {}
      bar.position.copy(hinge).addScaledVector(camUp, 0.0036).addScaledVector(toCam, -0.004)
      scene.add(bar)
    }
    return {
      floor,
      lid,
      base,
      axis,
      closeAngle,
      screenMat,
      buttonMats,
      hitGaps,
      hits,
      hit,
      center,
      scale,
      closedAt,
      // The open model's points, relative to its centre and in scene units, for the camera to fit.
      points,
      top: lid.userData.screen as Frame,
      bottom: base.userData.screen as Frame,
    }
  }, [scene])

  const setOpen = (t: number) => rig.lid.quaternion.setFromAxisAngle(rig.axis, rig.closeAngle * (1 - t))

  useEffect(() => {
    setOpen(still ? 1 : 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rig, still])

  // Dark until powered on, then lit.
  useEffect(() => {
    rig.screenMat.color.set(lit ? '#cfe8f6' : '#050607')
    rig.screenMat.emissive.set(lit ? '#9fd0ea' : '#000000')
    rig.screenMat.emissiveIntensity = lit ? 0.55 : 0
    invalidate()
  }, [rig, lit])

  // Frames the open model for the window's shape: as close as it can get with
  // every point of it still inside the view. A wide window is limited by
  // height, a tall phone by width, so the distance is worked out from the
  // window's aspect rather than fixed.
  const aspect = useThree(s => s.size.width / Math.max(1, s.size.height))
  // The camera's two poses: the intro's low one and the resting one, blended by
  // how far round the DSi has turned (`rise`, 0 to 1). Level3D reads the resting
  // pose back from the camera's userData, never a mid-rise position.
  const poses = useRef<{ from: { pos: Vector3; target: Vector3 }; to: { pos: Vector3; target: Vector3 } } | null>(null)
  const rise = useRef(still ? 1 : 0)
  const applyCamera = () => {
    const ps = poses.current
    if (!ps) return
    const cam = camera as PerspectiveCamera
    const t = rise.current
    if (t >= 1) {
      cam.position.copy(ps.to.pos)
      aim.current.copy(ps.to.target)
    } else {
      cam.position.lerpVectors(ps.from.pos, ps.to.pos, t)
      aim.current.lerpVectors(ps.from.target, ps.to.target, t)
    }
    cam.lookAt(aim.current)
  }
  useEffect(() => {
    const cam = camera as PerspectiveCamera
    const tanV = Math.tan((cam.fov * Math.PI) / 360)
    const tanH = tanV * aspect
    const p = rig.points
    const n = p.length / 3
    const ys = new Float32Array(n)
    const zs = new Float32Array(n)
    const fit = (elevation: number) => {
      const dir = new Vector3(0, Math.sin(elevation), Math.cos(elevation))
      const up = new Vector3(0, Math.cos(elevation), -Math.sin(elevation))
      // For a point at x across, y up and z toward the camera, the camera at
      // distance d sees it at depth d - z, and it must satisfy |x| <= FILL * tan * depth.
      // The camera looks at the middle of the model's height, so the spare room is even.
      for (let i = 0; i < n; i++) {
        ys[i] = p[i * 3 + 1] * up.y + p[i * 3 + 2] * up.z
        zs[i] = p[i * 3 + 1] * dir.y + p[i * 3 + 2] * dir.z
      }
      // Near parts look bigger, so the middle of the height is nudged until the
      // gaps above and below the model match.
      let mid = 0
      let d = 1
      for (let pass = 0; pass < 4; pass++) {
        d = 1
        for (let i = 0; i < n; i++) d = Math.max(d, zs[i] + Math.abs(p[i * 3]) / (FILL_X * tanH), zs[i] + Math.abs(ys[i] - mid) / (FILL_Y * tanV))
        let top = -Infinity
        let bottom = Infinity
        for (let i = 0; i < n; i++) {
          const v = (ys[i] - mid) / ((d - zs[i]) * tanV)
          top = Math.max(top, v)
          bottom = Math.min(bottom, v)
        }
        mid += ((top + bottom) / 2) * d * tanV
      }
      for (let i = 0; i < n; i++) d = Math.max(d, zs[i] + Math.abs(p[i * 3]) / (FILL_X * tanH), zs[i] + Math.abs(ys[i] - mid) / (FILL_Y * tanV))
      const target = up.clone().multiplyScalar(mid)
      return { pos: dir.multiplyScalar(d).add(target), target }
    }
    const to = fit(CAMERA_ELEVATION)
    poses.current = { from: fit(INTRO_ELEVATION), to }
    camera.userData.rest = { y: to.pos.y, z: to.pos.z }
    // The intro's low pose too, so the level can place things for what the camera really sees at the start.
    camera.userData.intro = { y: poses.current.from.pos.y, z: poses.current.from.pos.z }
    cam.aspect = aspect
    applyCamera()
    cam.updateProjectionMatrix()
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rig, camera, aspect])

  // For the headless checks: where the power button is on screen.
  useEffect(() => {
    labHooks().powerPoint = () => {
      const v = rig.hit.getWorldPosition(new Vector3()).project(camera)
      const r = gl.domElement.getBoundingClientRect()
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }
    }
  }, [rig, camera, gl])

  // For the headless checks: where a model button is on screen (A unless told otherwise).
  useEffect(() => {
    labHooks().hitGaps = () => rig.hitGaps
    // How far each invisible target sits from the button it covers, in the model's units (m).
    labHooks().hitOffsets = () =>
      BUTTONS.map(b => {
        const mesh = scene.getObjectByName(b.mesh) as Object3D
        const at = new Box3().setFromObject(mesh).getCenter(new Vector3())
        const off = (rig.hits.get(b.kind) as Mesh).getWorldPosition(new Vector3()).distanceTo(at)
        return { hit: b.hit, off: off / rig.base.getWorldScale(new Vector3()).x }
      })
    labHooks().buttonPoint = (kind: ButtonSpot = 'a') => {
      // The D-pad's arms are 6 mm out from its centre, along the lower screen's right and up.
      const arm = kind.startsWith('dpad-') ? kind.slice(5) : null
      const p = (rig.hits.get(arm ? 'dpad' : (kind as Kind)) as Mesh).getWorldPosition(new Vector3())
      if (arm) {
        const dir = new Vector3(...(arm === 'left' || arm === 'right' ? rig.bottom.right : rig.bottom.up)).transformDirection(rig.base.matrixWorld)
        p.addScaledVector(dir, (arm === 'right' || arm === 'up' ? 1 : -1) * 0.006 * rig.base.getWorldScale(new Vector3()).x)
      }
      const v = p.project(camera)
      const r = gl.domElement.getBoundingClientRect()
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }
    }
  }, [rig, camera, gl, scene])

  // The intro's end: the phase, the screens and the page's callback, once.
  const reveal = () => {
    if (openedRef.current) return
    openedRef.current = true
    gl.domElement.dataset.phase = 'open'
    setOpened(true)
    onOpened()
  }
  // POWER pressed mid-intro finishes it at once: facing front, lid up, the page told.
  const skipIntro = () => {
    if (openedRef.current) return
    skipped.current = true
    pose.current = { yaw: 0, lid: 1 }
    rise.current = 1
    setOpen(1)
    reveal()
  }
  const skipRef = useRef(skipIntro)
  skipRef.current = skipIntro
  useEffect(() => registerSkip(() => skipRef.current()), [registerSkip])

  // For the headless checks: the opening's pose, without any drag on top.
  useEffect(() => {
    labHooks().introPose = () => ({ yaw: pose.current.yaw, lid: pose.current.lid })
    // The camera's angle above the table (from where it sits against where it looks).
    labHooks().cameraElevation = () => {
      const v = camera.position.clone().sub(aim.current)
      return Math.atan2(v.y, v.z)
    }
  }, [camera])

  useFrame((_, dt) => {
    const el = pivot.current
    if (!el) return
    if (!started.current) {
      started.current = true
      gl.domElement.dataset.phase = still || openedRef.current ? 'open' : 'opening'
      onReady()
    }
    // The console is already on (POWER came before the model was ready to be skipped): no shut, backwards opening behind a lit screen.
    if (lit && !openedRef.current) skipIntro()
    frames.current++
    // The first frames hold the starting pose; time only counts once things are drawing.
    if (frames.current > WARMUP_FRAMES) introTime.current += Math.min(dt, MAX_FRAME_SECONDS)
    const elapsed = skipped.current ? INTRO_SECONDS : freeze !== null ? freeze / 1000 : introTime.current
    const done = still || elapsed >= INTRO_SECONDS
    // Spin round to face the viewer with the lid shut, then lift the lid.
    const turn = still ? 1 : easeInOut(unit((elapsed - HOLD_SECONDS) / TURN_SECONDS))
    const lid = still ? 1 : easeOutCubic(unit((elapsed - LID_START) / LID_SECONDS))
    pose.current = { yaw: (1 - turn) * INTRO_YAW, lid }
    // The camera climbs as the DSi turns round, and rests once the intro is over.
    rise.current = done ? 1 : turn
    applyCamera()
    if (done) reveal()
    setOpen(lid)

    // Drag offsets ease back to rest when the pointer lets go.
    const d = drag.current
    const k = 1 - Math.exp(-dt * (d.active ? 18 : 5))
    d.yaw += ((d.active ? d.x : 0) - d.yaw) * k
    d.pitch += ((d.active ? d.y : 0) - d.pitch) * k
    const nowMoving = !done || d.active || Math.abs(d.yaw) + Math.abs(d.pitch) > 1e-4
    if (nowMoving !== moving) setMoving(nowMoving)
    if (nowMoving) invalidate()
    el.rotation.y = pose.current.yaw + d.yaw
    el.rotation.x = d.pitch
    // Shut, the DSi sits where the camera looks; the opening lowers it into its place.
    const shrink = CLOSED_SCALE + (1 - CLOSED_SCALE) * lid
    el.scale.setScalar(rig.scale * shrink)
    el.position.copy(rig.closedAt).multiplyScalar(shrink).applyEuler(el.rotation).negate().add(aim.current).multiplyScalar(1 - lid)
  })

  // One more frame once these are committed: the resting shadow, or the screens' panels, which place themselves in a frame.
  useEffect(() => invalidate(), [moving, opened, gen])

  // The invisible hit spheres are raycast even through a shut lid or the back, so
  // a button only counts once the intro is over and it is what the ray meets first.
  // POWER works any time after that; the others only while the console is lit.
  const buttonAt = (e: ThreeEvent<PointerEvent | MouseEvent>): Kind | null => {
    if (!openedRef.current) return null
    const first = e.intersections[0]
    const kind = first && KIND_OF_NAME.get(first.object.name)
    if (!kind) return null
    return kind === 'power' || litRef.current ? kind : null
  }
  const hover = (kind: Kind | null) => {
    if (hovering.current === kind) return
    const was = hovering.current && rig.buttonMats.get(hovering.current)
    if (was) {
      was.emissive.set('#000000')
      was.emissiveIntensity = 0
    }
    hovering.current = kind
    const mat = kind && rig.buttonMats.get(kind)
    if (mat) {
      mat.emissive.set('#58c8e9')
      mat.emissiveIntensity = kind === 'dpad' ? 0.6 : 1.2
    }
    gl.domElement.style.cursor = kind ? 'pointer' : ''
    invalidate()
  }
  // The D-pad's four directions: where the tap's ray meets the pad's face plane,
  // seen from the pad's centre along the lower screen's own right and up, whichever
  // is larger. (The ray's hit on the invisible sphere is nearer the camera than the
  // pad's face, so it would read as off-centre toward the viewer.)
  const padDirection = (ray: Ray): 'up' | 'down' | 'left' | 'right' => {
    const f = rig.bottom
    const centreWorld = (rig.hits.get('dpad') as Mesh).getWorldPosition(new Vector3())
    const normal = new Vector3(...f.normal).transformDirection(rig.base.matrixWorld)
    const at = ray.intersectPlane(new Plane().setFromNormalAndCoplanarPoint(normal, centreWorld), new Vector3())
    if (!at) return 'down'
    const d = rig.base.worldToLocal(at).sub(rig.base.worldToLocal(centreWorld.clone()))
    const x = d.dot(new Vector3(...f.right))
    const y = d.dot(new Vector3(...f.up))
    return Math.abs(x) >= Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'up' : 'down'
  }
  // One path for a tap on the model and for the tests: only a lit console after the intro answers.
  const pressButton = (b: Button) => {
    if (!openedRef.current || !litRef.current) return
    onButton(b)
  }
  const pressRef = useRef(pressButton)
  pressRef.current = pressButton
  useEffect(() => {
    labHooks().pressButton = (b: Button) => pressRef.current(b)
  }, [])

  return (
    <>
      {/* Soft shadow where the DSi meets the table. Redrawn while the DSi moves, then once more at rest (a re-render resets its frame count). */}
      <ContactShadows key={gen} position={[0, rig.floor - 0.005, 0]} scale={9} resolution={512} far={1.6} blur={2.6} opacity={0.55} color="#1b2a35" frames={moving ? Infinity : 1} />
      <group ref={pivot} scale={rig.scale}>
      <primitive
        object={scene}
        position={[-rig.center.x, -rig.center.y, -rig.center.z]}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => hover(buttonAt(e))}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => hover(buttonAt(e))}
        onPointerOut={(e: ThreeEvent<PointerEvent>) => KIND_OF_NAME.has(e.object.name) && hover(null)}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          // A drag that happens to end on a button is not a press.
          const kind = buttonAt(e)
          if (!kind || e.delta >= 5) return
          e.stopPropagation()
          if (kind === 'power') onPress()
          else if (kind === 'dpad') pressButton(padDirection(e.ray))
          else pressButton(kind)
        }}
      />
      {/* Only once the lid is up: before that the DOM layer would sit on top of a closed lid. */}
      {opened && <ScreenPanel which="top" frame={rig.top} container={rig.lid} setEl={setTopEl} />}
      {opened && <ScreenPanel which="bottom" frame={rig.bottom} container={rig.base} setEl={setBottomEl} />}
      </group>
    </>
  )
}

interface ScreensProps extends ScreenNodes {
  console: Console
  topEl: HTMLElement | null
  bottomEl: HTMLElement | null
}

/**
 * The shell DsiMenu draws in the lab: each screen goes into its own panel on
 * the 3D model, as its own device. DsiMenu itself, the rail and every app are
 * the home page's, unchanged.
 */
function Screens({ console: c, top, bottom, topEl, bottomEl }: ScreensProps) {
  const phase = useConsoleValue(c, s => s.phase)
  // The screens first appear switched off (the lab opens with the console off): the tube-TV switch-off flash is only for a console that was on.
  const wasOn = useRef(false)
  if (phase !== 'off') wasOn.current = true

  const screen = (content: React.ReactNode, mark: boolean) => (
    <div className="dsi-root" style={{ fontFamily: 'var(--font-rounded)' }}>
      <div className="dsi-device" {...deviceAttrs(phase, !wasOn.current)} style={{ width: '100%' }}>
        <ScreenSurface mark={mark} style={{ width: '100%' }}>
          {content}
        </ScreenSurface>
      </div>
    </div>
  )
  return (
    <>
      {topEl && domPortal(screen(top, true), topEl)}
      {bottomEl && domPortal(screen(bottom, false), bottomEl)}
    </>
  )
}

export interface DsiSceneProps {
  /** The lab's own look: night or day (not the site's theme). */
  night: boolean
  /** Build the look that is not shown too, ready for a switch. */
  prebuild: boolean
  caseKey: CaseKey
  /** The page's console, drawn on the model's screens. */
  console: Console
  /** The 3D POWER button was pressed. */
  onPress: () => void
  /** The lid finished opening. */
  onOpened: () => void
  /** Hands the page a way to finish the opening at once. */
  registerSkip: (skip: () => void) => void
  /** How far the load has got, 0 to 100 (the page keeps the highest). */
  onProgress: (percent: number) => void
  /** The first frame is being drawn. */
  onReady: () => void
}

// The loading screen's count: this code arriving, then the model and its textures, then the shaders; the first frame is 100.
const CODE_PCT = 10
const MODEL_PCT = 60
// How often the resting scene is drawn for its slow drift (clouds, coins, water). The intro and drags get every frame the screen has.
const AMBIENT_FPS = 30
// A lost WebGL context restored within this long (a quick GPU reset) keeps the 3D scene; one gone longer is taken as gone for good.
const CONTEXT_GRACE_MS = 4000
const SHADERS_PCT = 95

export default function DsiScene({ console: c, onPress, onOpened, registerSkip, night, prebuild, caseKey, onProgress, onReady }: DsiSceneProps) {
  // three's loaders (the model, then each texture in it) as items done of items started.
  const { loaded, total } = useProgress()
  useEffect(() => onProgress(CODE_PCT + (total ? (MODEL_PCT - CODE_PCT) * (loaded / total) : 0)), [loaded, total, onProgress])
  // No frame is drawn until the shaders are compiled, so the first one does not stall.
  const [compiled, setCompiled] = useState(false)
  const shaders = useCallback((share: number) => onProgress(MODEL_PCT + (SHADERS_PCT - MODEL_PCT) * share), [onProgress])
  const onCompiled = useCallback(() => {
    onProgress(SHADERS_PCT)
    setCompiled(true)
  }, [onProgress])
  // The level is built before the first frame, and the shaders are compiled once it is in the scene.
  const [levelUp, setLevelUp] = useState(false)
  const levelBuilt = useCallback(() => setLevelUp(true), [])
  useEffect(() => {
    const c = CASES.find(k => k.key === caseKey) ?? CASES[0]
    caseUniforms.uCase.value.set(c.hex)
    caseUniforms.uMark.value.set(c.mark)
    caseUniforms.uUse.value = c.key === 'black' ? 0 : 1
    // For the headless checks: the shell's colour as the material has it now, or 'no-shell' if no shell material has compiled the tint.
    invalidate()
    labHooks().caseColor = () => (!shellCompiled ? 'no-shell' : caseUniforms.uUse.value ? caseUniforms.uCase.value.getHexString() : 'model')
  }, [caseKey])
  const drag = useRef<Drag>({ active: false, id: -1, x: 0, y: 0, yaw: 0, pitch: 0 })
  useEffect(() => {
    // For the headless checks: the drag as the pointer handlers left it.
    labHooks().drag = () => ({ active: drag.current.active, x: drag.current.x, y: drag.current.y })
  }, [])
  const [software, setSoftware] = useState(false)
  // A weak GPU (an older phone at 2x or 3x) that can't keep up: one step down to dpr 1, never back up, so it doesn't flicker.
  const [slow, setSlow] = useState(false)
  const origin = useRef({ x: 0, y: 0 })
  // The scene is only drawn when something asks for it: the drift below, or whatever changes it outside React's props (a ref,
  // a material, a uniform), which calls invalidate(). With less motion nothing drifts.
  const less = useLessMotion()
  useEffect(() => {
    if (less) return
    let last = 0
    let raf = 0
    const tick = (now: number) => {
      // A few ms early still counts, so a 60 Hz screen draws every second frame rather than every third.
      if (now - last >= 1000 / AMBIENT_FPS - 4) {
        last = now
        invalidate()
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [less])
  // Decided at load: with less motion the model starts open and skips the intro. See the lab rules in console.ts.
  const still = useMemo(() => lessMotion(), [])
  // Lab-only debug: ?freeze=<ms> pins the opening animation at that moment.
  const freeze = useMemo(() => {
    const v = new URLSearchParams(window.location.search).get('freeze')
    const ms = Number(v)
    return v === null || !Number.isFinite(ms) ? null : ms
  }, [])
  const lit = useConsoleValue(c, s => s.phase !== 'off')
  const [topEl, setTopEl] = useState<HTMLElement | null>(null)
  const [bottomEl, setBottomEl] = useState<HTMLElement | null>(null)
  // The panels mount in their own React roots, after the frame that would have placed them.
  useEffect(() => invalidate(), [topEl, bottomEl])
  const [gen, setGen] = useState(0)
  // The canvas's context-lost and -restored listeners, dropped with the scene, and the grace timer a lost context starts.
  const restored = useRef<AbortController | null>(null)
  const lostTimer = useRef<ReturnType<typeof setTimeout>>()
  const [lost, setLost] = useState(false)
  useEffect(
    () => () => {
      restored.current?.abort()
      clearTimeout(lostTimer.current)
    },
    [],
  )
  const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v))

  const shell = useCallback((s: ScreenNodes) => <Screens {...s} console={c} topEl={topEl} bottomEl={bottomEl} />, [c, topEl, bottomEl])
  // Thrown in render, not in the timer, so HomeConsole's boundary catches it and puts the 2D console in place.
  if (lost) throw new Error('The WebGL context was lost and not restored')

  return (
    <div
      className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
      onPointerDown={e => {
        // Only a press on the canvas drags the model. A press on a screen is the page's.
        // A second finger mid-drag is not a new drag: the first one keeps it.
        if ((e.target as HTMLElement).tagName !== 'CANVAS' || drag.current.active) return
        ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
        const d = drag.current
        d.active = true
        d.id = e.pointerId
        d.x = 0
        d.y = 0
        invalidate()
        origin.current = { x: e.clientX, y: e.clientY }
      }}
      onPointerMove={e => {
        const d = drag.current
        if (!d.active || e.pointerId !== d.id) return
        // On a tall window the open DSi is fitted to nearly the full width, so
        // any sideways turn would swing a corner off screen; only tilting is left.
        const yawLimit = window.innerWidth < window.innerHeight ? 0 : MAX_YAW
        d.x = clamp((e.clientX - origin.current.x) * 0.006, yawLimit)
        d.y = clamp((e.clientY - origin.current.y) * 0.004, MAX_PITCH)
      }}
      onPointerUp={e => {
        if (e.pointerId === drag.current.id) drag.current.active = false
      }}
      onPointerCancel={e => {
        if (e.pointerId === drag.current.id) drag.current.active = false
      }}
      // However the drag's pointer goes (even with its pointerup lost), its capture ends, so a drag can't stick and lock out new ones.
      onLostPointerCapture={e => {
        if (e.pointerId === drag.current.id) drag.current.active = false
      }}
    >
      <Canvas
        frameloop={compiled ? 'demand' : 'never'}
        // Software GL fills every pixel on the CPU, so there it draws fewer of them (a little softer; about a fifth off each frame headless).
        dpr={software ? 0.75 : slow ? 1 : [1, 2]}
        onCreated={({ gl }) => {
          setSoftware(softwareGL(gl.getContext()))
          // A restored context has lost what was drawn once (the environment map, the resting shadow): draw them again.
          restored.current?.abort()
          restored.current = new AbortController()
          const { signal } = restored.current
          // The grace only counts while the tab is visible: a phone may hold a hidden tab's context until it's shown again.
          let gone = false
          const arm = () => {
            clearTimeout(lostTimer.current)
            if (gone && !document.hidden) lostTimer.current = setTimeout(() => setLost(true), CONTEXT_GRACE_MS)
          }
          gl.domElement.addEventListener(
            'webglcontextlost',
            () => {
              gone = true
              arm()
            },
            { signal },
          )
          gl.domElement.addEventListener(
            'webglcontextrestored',
            () => {
              gone = false
              clearTimeout(lostTimer.current)
              setGen(g => g + 1)
            },
            { signal },
          )
          document.addEventListener('visibilitychange', arm, { signal })
        }}
        camera={{ position: [0, 2.6, 6.2], fov: 30 }}
        gl={{ alpha: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.05, outputColorSpace: SRGBColorSpace }}
      >
        {/* Below AMBIENT_FPS, so the resting pace is not read as a slow GPU. Not with less motion: the gaps between frames would be. */}
        {!software && !slow && !less && <PerformanceMonitor bounds={() => [AMBIENT_FPS - 6, Infinity]} onDecline={() => setSlow(true)} />}
        <Level3D night={night} prebuild={prebuild} onBuilt={levelBuilt} />
        {/* Studio lighting. A low key from the left rakes across the plastic so edges and engraving catch it; the rest of the light is in the environment below, as a few hard-edged softboxes whose reflections run along the edges. Almost no flat fill, so the black stays black and keeps its shape. */}
        <hemisphereLight args={['#eaf4ff', '#8fa7b8', 0.08]} />
        <directionalLight position={[-5, 2.6, 2.2]} intensity={0.9} color="#fff6ea" />
        <directionalLight position={[4, 3, 4]} intensity={0.25} color="#dcecff" />
        <Environment key={gen} resolution={256}>
          {/* a long box overhead and behind: the sheen on the lid and the top faces */}
          <Lightformer form="rect" intensity={11} position={[0, 6, -2.5]} scale={[14, 0.7, 1]} color="#ffffff" />
          {/* tall strips either side: thin highlights down the side edges and the hinge's ends */}
          <Lightformer form="rect" intensity={24} position={[-6, 2, 1]} scale={[0.9, 7, 1]} color="#f2f8ff" />
          <Lightformer form="rect" intensity={20} position={[6, 2, 0]} scale={[0.9, 7, 1]} color="#fff6ea" />
          {/* a thin bar in front and above: the front edges and the rim of the base */}
          <Lightformer form="rect" intensity={2.5} position={[0, 6.5, 4]} scale={[12, 1.6, 1]} color="#ffffff" />
          <Lightformer form="rect" intensity={33} position={[0, 4.6, 5]} scale={[7, 0.12, 1]} color="#ffffff" />
          {/* a low, dim card, so the underside of the edges is not a hole */}
          <Lightformer form="rect" intensity={4} position={[0, 0.4, 6]} scale={[9, 0.35, 1]} color="#ffffff" />
          <Lightformer form="rect" intensity={0.1} position={[0, -2, 4]} scale={[10, 2, 1]} color="#9fb4c4" />
        </Environment>
        <Device
          drag={drag}
          still={still}
          lit={lit}
          freeze={freeze}
          onPress={onPress}
          onButton={c.press}
          onOpened={onOpened}
          registerSkip={registerSkip}
          setTopEl={setTopEl}
          setBottomEl={setBottomEl}
          onReady={onReady}
          gen={gen}
        />
        {/* Last, and once the level is built, so its meshes, sky and fog are already on the scene: the shaders are compiled for them. */}
        {levelUp && <Precompile onProgress={shaders} onDone={onCompiled} />}
      </Canvas>
      {/* The home page's menu, drawn through the shell above. Nothing of its own to show here. */}
      <CreditContext.Provider value={CREDIT}>
        <DsiMenu console={c} shell={shell} />
      </CreditContext.Provider>
    </div>
  )
}
