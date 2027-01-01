// Owns the renderer and the 3D objects. It has no loop of its own: the page's
// single animation loop calls `render` with the story position.
import { Color, LinearSRGBColorSpace, PerspectiveCamera, Scene, Vector2, Vector3, WebGLRenderer } from 'three'
import { createTruck, PLATE, TRUCK_BOUNDS } from './truck'
import { createRoad } from './road'
import { createPlume } from './plume'
import { createOutline } from './outline'
import { createStudio } from './studio'
import { poseAt } from './camera'
import { journeyLook, MADE, severityColorAt, ramp } from '../storyMath'

const FOV = 32
const SPEED = 7.5
const MAX_PIXELS = 3.5e6
const PHOTO_TRAVEL = 24 // where on the road the still photo is taken

export async function createScene(host, { onLost }) {
  const small = window.innerWidth < 900
  const canvas = document.createElement('canvas')
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' })
  renderer.outputColorSpace = LinearSRGBColorSpace // the shaders write display colours directly
  renderer.setClearColor(new Color().setRGB(0.0392, 0.0392, 0.0392), 1)
  const scene = new Scene()
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 140)

  const beam = { value: new Vector2(-2.9, 0.4) } // one uniform, shared by every shader
  const truck = createTruck({ pointCount: small ? 9000 : 22000, beam })
  const road = createRoad({ small, beam })
  const plume = createPlume(small ? { puffs: 170, motes: 500, beam } : { puffs: 320, motes: 1100, beam })
  truck.mirror.traverse((o) => { o.renderOrder = -2 })
  const studio = createStudio(new Vector3(...MADE))
  scene.add(truck.mirror, road.group, truck.group, plume.group, studio.lines)
  road.uniforms.uTint.value = plume.uniforms.uTint.value

  let width = 1
  let height = 1
  let quality = 1
  let disposed = false

  const resize = () => {
    width = Math.max(1, host.clientWidth)
    height = Math.max(1, host.clientHeight)
    // Large windows get a slightly lower ratio, so the pixel count stays bounded.
    const cap = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(MAX_PIXELS / (width * height)))
    const ratio = Math.max(0.6, cap * quality)
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    const scale = (height * ratio) / (2 * Math.tan((FOV * Math.PI) / 360))
    truck.shared.uScale.value = scale
    road.uniforms.uScale.value = scale
    plume.uniforms.uScale.value = scale
  }

  const handleLost = (event) => {
    event.preventDefault()
    if (!disposed) onLost()
  }
  canvas.addEventListener('webglcontextlost', handleLost)

  const pose = {}
  const v = new Vector3()
  const corners = []
  for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) {
    const pick = (i, axis) => TRUCK_BOUNDS[i ? 'max' : 'min'][axis]
    corners.push(new Vector3(pick(x, 0), pick(y, 1), pick(z, 2)))
  }
  const project = (x, y, z) => {
    v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
    const depth = -v.z
    v.applyMatrix4(camera.projectionMatrix)
    return { x: (v.x * 0.5 + 0.5) * width, y: (0.5 - v.y * 0.5) * height, depth }
  }

  const marks = { box: null, outline: null, plate: null }
  const outline = createOutline()
  let traced = 0
  const measureMarks = (time, needOutline, ease = 1 - Math.exp(-Math.min(0.05, Math.abs(time - traced)) * 2.2), reach = 1) => {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity
    for (const c of corners) {
      const p = project(c.x, c.y, c.z)
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y)
    }
    marks.box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
    if (needOutline) {
      const focal = height / (2 * Math.tan((FOV * Math.PI) / 360))
      const density = plume.uniforms.uDensity.value
      const spread = focal * reach * (0.96 + 0.2 * density) // thick smoke is visible further out
      const circles = plume.readPuffs().map((c) => {
        const p = project(c.x, c.y, c.z)
        return { x: p.x, y: p.y, r: (c.r * spread) / Math.max(p.depth, 0.5), a: p.depth > 0.5 ? c.a : 0 }
      })
      marks.outline = outline.trace(circles, ease, 0.3 / reach ** 4 / (0.75 + 0.75 * density))
      traced = time
    } else {
      marks.outline = null
      outline.reset()
    }
    const half = PLATE.width / 2
    const ps = [[-half, -1], [half, -1], [half, 1], [-half, 1]].map(([z, s]) => project(PLATE.x, PLATE.y + (s * PLATE.height) / 2, z))
    const xs = ps.map((p) => p.x)
    const ys = ps.map((p) => p.y)
    marks.plate = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
    return marks
  }

  const tint = plume.uniforms.uTint.value

  const setPhoto = (photo) => {
    studio.lines.visible = studio.uniforms.uOn.value > 0.002
    for (const o of [truck.group, truck.mirror, road.group]) o.visible = photo > 0.004
  }

  // The same scene as one still photo, in the steps that show how a synthetic
  // picture is made. The pose and the light belong to the photo, so there is no
  // sway and nothing follows the pointer.
  const renderMaking = ({ j, time, light }) => {
    const look = journeyLook(j)
    poseAt(j, { wide: true, aspect: width / height, making: true }, pose)
    const c = Math.cos(pose.el)
    camera.position.set(pose.x + pose.dist * Math.sin(pose.az) * c, pose.y + pose.dist * Math.sin(pose.el), pose.z + pose.dist * Math.cos(pose.az) * c)
    camera.lookAt(pose.x, pose.y, pose.z)
    camera.setViewOffset(width, height, -pose.shiftX * width, pose.shiftY * height, width, height)
    camera.updateMatrixWorld()

    const photo = light * look.photo
    truck.update(PHOTO_TRAVEL, photo)
    truck.shared.uScanOn.value = 0
    beam.value.set(-3, 0.4)
    road.beam.position.x = beam.value.x
    road.beam.position.z = beam.value.y
    road.uniforms.uTravel.value = PHOTO_TRAVEL
    road.uniforms.uTime.value = 0
    road.uniforms.uLight.value = photo
    road.uniforms.uTintOn.value = 0
    studio.uniforms.uOn.value = light * look.studio
    setPhoto(photo)

    tint.set(...MADE)
    const u = plume.uniforms
    u.uTime.value = time
    u.uLight.value = light * look.smoke
    u.uMark.value = look.label * 0.35
    u.uDark.value = 0
    u.uRaw.value = 1 - look.lit
    u.uGrown.value = look.grown
    u.uDensity.value = 0.85
    renderer.render(scene, camera)
    return measureMarks(time, look.label > 0, 1, 1.4)
  }

  // q: story position; view: camera position on the same scale (it stays put
  // for reduced motion); time in seconds; light 0..1; pointer {x, y}
  const render = ({ q, view, time, light, pointer }) => {
    studio.uniforms.uOn.value = 0
    setPhoto(1)
    plume.uniforms.uRaw.value = 0
    plume.uniforms.uGrown.value = 2
    const wide = width >= 900
    poseAt(view, { wide, aspect: width / height }, pose)
    const sway = Math.sin(time * 0.31) * 0.012
    const az = pose.az + pointer.x * 0.06 + sway
    const el = Math.max(0.035, pose.el - pointer.y * 0.03 + Math.sin(time * 0.23) * 0.004)
    const c = Math.cos(el)
    camera.position.set(pose.x + pose.dist * Math.sin(az) * c, pose.y + pose.dist * Math.sin(el), pose.z + pose.dist * Math.cos(az) * c)
    camera.lookAt(pose.x, pose.y, pose.z)
    camera.setViewOffset(width, height, -pose.shiftX * width, pose.shiftY * height, width, height)
    camera.updateMatrixWorld()

    const travel = time * SPEED
    truck.update(travel, light)
    // The scan runs nose to tail while the camera swings round.
    truck.shared.uScanOn.value = ramp(q, 0.72, 0.9) * (1 - 0.75 * ramp(q, 1.45, 1.9)) * (1 - ramp(q, 3.6, 3.9))
    truck.shared.uScanX.value = 3.6 - 8.4 * ramp(q, 0.78, 1.42)

    // The beam moves to whatever the story is about: tail, whole truck, smoke.
    const onTruck = ramp(q, 0.55, 1.05) * (1 - ramp(q, 1.5, 2))
    beam.value.set(-2.9 + 3.7 * onTruck - 0.5 * ramp(q, 1.6, 2.1) * (1 - ramp(q, 3.6, 4)), 0.4 + 0.3 * onTruck)
    road.beam.position.x = beam.value.x
    road.beam.position.z = beam.value.y

    road.uniforms.uTravel.value = travel
    road.uniforms.uTime.value = time
    road.uniforms.uLight.value = light

    const marked = ramp(q, 1.9, 2.3) * (1 - ramp(q, 3.62, 3.92))
    severityColorAt(q, tint)
    road.uniforms.uTintOn.value = marked
    const u = plume.uniforms
    u.uTime.value = time
    u.uLight.value = light
    u.uMark.value = marked
    u.uDark.value = ramp(q, 3.15, 3.45) * (1 - ramp(q, 3.7, 4))
    // Haze at low, a clear plume at moderate, a thick cloud at high.
    u.uDensity.value = 0.72 - 0.56 * ramp(q, 1.5, 1.95) + 0.36 * ramp(q, 3.08, 3.2) + 1.25 * ramp(q, 3.28, 3.44)
      - 1.3 * ramp(q, 3.6, 3.95) + 0.25 * ramp(q, 4.55, 5)

    renderer.render(scene, camera)
    return measureMarks(time, q > 1.8 && q < 3.85)
  }

  resize()
  poseAt(0.5, { wide: width >= 900, aspect: width / height }, pose)
  let broken = false
  renderer.debug.onShaderError = () => { broken = true }
  await renderer.compileAsync(scene, camera)
  renderer.render(scene, camera)
  if (broken) {
    renderer.dispose()
    throw new Error('The 3D scene could not be drawn')
  }
  host.appendChild(canvas)

  return {
    render,
    renderMaking,
    resize,
    setQuality(next) {
      quality = next
      resize()
    },
    dispose() {
      disposed = true
      canvas.removeEventListener('webglcontextlost', handleLost)
      scene.traverse((o) => {
        o.geometry?.dispose()
        const list = Array.isArray(o.material) ? o.material : [o.material]
        list.forEach((m) => {
          if (!m) return
          m.map?.dispose()
          m.dispose()
        })
      })
      plume.dispose()
      renderer.dispose()
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
