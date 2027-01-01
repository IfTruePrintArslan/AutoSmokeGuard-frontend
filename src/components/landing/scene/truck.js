// The procedural pickup. Everything is built from a few side profiles in
// metres: x runs along the vehicle (front is +x), y is up, z is across.
// No model file is downloaded.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry,
  EdgesGeometry, ExtrudeGeometry, Group, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial,
  PlaneGeometry, Points, ShaderMaterial, Shape, TorusGeometry, Vector3,
} from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LINE_FRAGMENT, LINE_VERTEX, lineGeometry } from './lines'
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js'

export const EXHAUST = new Vector3(-2.92, 0.47, 0.64)
export const PLATE = { x: -2.786, y: 0.97, width: 0.62, height: 0.2 }
export const TRUCK_BOUNDS = { min: [-2.86, 0.02, -1.02], max: [2.86, 2.12, 1.02] }
export const SAMPLE_PLATE = 'ASG 271'

const AXLES = [-1.74, 1.72]
const WHEEL_R = 0.5
const HALF = 0.93
const SILL = 0.62
const BELT = 1.43

// Narrows the nose in plan view and leans the cabin glass inwards.
function sculpt(geometry) {
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i)
    const y = p.getY(i)
    let z = p.getZ(i)
    if (x > 1.7) z *= 1 - 0.05 * ((x - 1.7) / 1) ** 2
    if (x < -2.3) z *= 1 - 0.02 * ((-2.3 - x) / 0.45)
    if (y > BELT + 0.03 && x > -0.86 && Math.abs(z) < 0.95) z *= 1 - 0.13 * ((y - BELT - 0.03) / 0.62)
    p.setZ(i, z)
  }
  p.needsUpdate = true
  return geometry
}

const flat = (g) => (g.index ? g.toNonIndexed() : g)

function shapeOf(points) {
  const s = new Shape()
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)))
  s.closePath()
  return s
}

// The wheel arch as it cuts into the sill, from back to front.
function archPoints(cx, r = 0.62, steps = 16) {
  const from = Math.asin((SILL - WHEEL_R) / r)
  const out = []
  for (let i = 0; i <= steps; i += 1) {
    const a = Math.PI - from - (i / steps) * (Math.PI - from * 2)
    out.push([cx + Math.cos(a) * r, WHEEL_R + Math.sin(a) * r])
  }
  return out
}

function tag(geometry, tone, emit = 0) {
  const n = geometry.attributes.position.count
  const data = new Float32Array(n * 2)
  for (let i = 0; i < n; i += 1) {
    data[i * 2] = tone
    data[i * 2 + 1] = emit
  }
  geometry.setAttribute('aTone', new BufferAttribute(data, 2))
  geometry.deleteAttribute('uv')
  return geometry
}

function build() {
  const solids = []
  const lines = []
  const add = (geometry, tone, { emit = 0, crease = 0.7, edges = false } = {}) => {
    const g = flat(geometry)
    sculpt(g)
    if (edges) lines.push(new EdgesGeometry(g, 24))
    solids.push(tag(toCreasedNormals(g, crease), tone, emit))
  }
  const extrude = (points, zFrom, zTo, tone, { bevel = 0.035, edges = true, emit = 0 } = {}) => {
    const shape = shapeOf(points)
    const g = new ExtrudeGeometry(shape, {
      depth: zTo - zFrom - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel,
      bevelSegments: 3, curveSegments: 1,
    })
    g.translate(0, 0, zFrom + bevel)
    add(g, tone, { emit })
    if (edges) {
      const sharp = new ExtrudeGeometry(shape, { depth: zTo - zFrom + 0.006, bevelEnabled: false })
      sharp.translate(0, 0, zFrom - 0.003)
      lines.push(new EdgesGeometry(sculpt(flat(sharp)), 26))
    }
  }
  const box = (x, y, z, w, h, d, tone, options) => {
    const g = new BoxGeometry(w, h, d)
    g.translate(x, y, z)
    add(g, tone, options)
  }
  const polyline = (points, z) => {
    for (const side of [-1, 1]) {
      const pts = []
      for (let i = 0; i < points.length - 1; i += 1) {
        pts.push(points[i][0], points[i][1], z * side, points[i + 1][0], points[i + 1][1], z * side)
      }
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3))
      lines.push(sculpt(g))
    }
  }

  // Front half of the body: doors, wings, a tall flat bonnet, an upright nose.
  const front = [
    [-0.72, SILL], ...archPoints(AXLES[1]),
    [2.6, SILL], [2.74, 0.72], [2.76, 1.28], [2.71, 1.39], [2.6, 1.435], [1.9, 1.46], [1.08, 1.475],
    [-0.72, BELT + 0.03],
  ]
  extrude(front, -HALF, HALF, 1)
  // Raised centre of the bonnet.
  extrude([[1.2, 1.44], [2.56, 1.4], [2.52, 1.475], [1.2, 1.515]], -0.5, 0.5, 1, { bevel: 0.03 })

  // The bed stands apart from the cabin: two walls, a floor and the tailgate.
  const side = [
    [-2.74, 0.74], [-2.62, SILL], ...archPoints(AXLES[0]), [-0.84, SILL], [-0.84, BELT], [-2.76, BELT],
  ]
  extrude(side, HALF - 0.12, HALF, 1)
  extrude(side, -HALF, -HALF + 0.12, 1)
  box(-1.8, 0.95, 0, 1.86, 0.06, 1.64, 0.35)
  box(-0.88, 1.17, 0, 0.06, 0.5, 1.64, 0.5)
  extrude([[-2.77, 0.74], [-2.68, 0.74], [-2.68, BELT], [-2.77, BELT]], -0.79, 0.79, 1, { bevel: 0.02 })
  // Pressed panel in the tailgate.
  extrude([[-2.778, 0.82], [-2.7, 0.82], [-2.7, 1.12], [-2.778, 1.12]], -0.6, 0.6, 1, { bevel: 0.01 })
  // Dark core and chassis, so nobody looks through the arches or the gap.
  box(0, 0.78, 0, 5.1, 0.36, 1.02, 0.05)
  box(-0.78, 0.98, 0, 0.16, 0.7, 1.5, 0.04)

  // Cabin: short and upright, with a clear step down to the bed.
  const cab = [
    [-0.7, BELT], [1.08, BELT], [0.62, 1.98], [0.46, 2.055], [0.1, 2.085], [-0.42, 2.08], [-0.6, 2.03],
  ]
  extrude(cab, -0.9, 0.9, 1, { bevel: 0.045, edges: false })

  // Glass: thin dark panels just proud of the cabin.
  const glass = (points, z) => {
    for (const s of [-1, 1]) {
      const g = new ExtrudeGeometry(shapeOf(points), { depth: 0.012, bevelEnabled: false })
      g.translate(0, 0, s > 0 ? z : -z - 0.012)
      add(g, 0.16, { emit: -1 })
    }
    polyline([...points, points[0]], z + 0.016)
  }
  glass([[0.02, 1.51], [0.9, 1.51], [0.52, 1.955], [0.02, 1.985]], 0.903)
  glass([[-0.58, 1.51], [-0.06, 1.51], [-0.06, 1.985], [-0.5, 1.965]], 0.903)
  const slab = (a, b, half, lift) => {
    // A pane spanning the cabin between two profile points.
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    const nx = (-dy / len) * lift
    const ny = (dx / len) * lift
    const g = new BufferGeometry()
    const P = [[a[0] + nx, a[1] + ny, half], [b[0] + nx, b[1] + ny, half], [b[0] + nx, b[1] + ny, -half], [a[0] + nx, a[1] + ny, -half]]
    const pos = []
    for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...P[i])
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(12), 2))
    g.computeVertexNormals()
    add(g, 0.16, { emit: -1 })
    const edge = []
    P.forEach((p, i) => edge.push(...p, ...P[(i + 1) % 4]))
    const e = new BufferGeometry()
    e.setAttribute('position', new BufferAttribute(new Float32Array(edge), 3))
    lines.push(sculpt(e))
  }
  slab([0.665, 1.925], [1.03, 1.49], 0.82, 0.02) // windscreen
  slab([-0.685, 1.53], [-0.625, 1.94], 0.7, 0.02) // rear window

  // Seams and small parts that make it read as a real vehicle.
  polyline([[1.0, 1.42], [1.0, 0.86], [0.94, 0.68], [-0.02, 0.68], [-0.02, 1.43]], HALF + 0.005)
  polyline([[-0.02, 0.68], [-0.62, 0.68], [-0.62, 1.43]], HALF + 0.005)
  polyline([[-0.7, 1.24], [2.66, 1.22]], HALF + 0.005)
  polyline([[-2.72, 1.24], [-0.88, 1.24]], HALF + 0.005)
  for (const s of [-1, 1]) {
    box(0.14, 1.3, s * (HALF + 0.014), 0.2, 0.04, 0.035, 0.7)
    box(-0.5, 1.3, s * (HALF + 0.014), 0.16, 0.04, 0.035, 0.7)
    // Tall door mirrors on an arm.
    extrude([[0.78, 1.5], [0.89, 1.5], [0.86, 1.77], [0.78, 1.77]], s > 0 ? 0.99 : -1.19, s > 0 ? 1.19 : -0.99, 0.5, { bevel: 0.025, edges: false })
    box(0.83, 1.56, s * 0.97, 0.05, 0.035, 0.1, 0.05)
    box(0.02, 0.52, s * 0.93, 1.9, 0.06, 0.17, 0.4, { edges: true }) // side step
    box(-2.755, 1.17, s * 0.855, 0.05, 0.42, 0.11, 0.4, { emit: 2 }) // tail-light
    box(2.74, 1.2, s * 0.735, 0.09, 0.1, 0.3, 0.6, { emit: 3 }) // headlight
    box(2.735, 1.02, s * 0.735, 0.07, 0.2, 0.3, 0.12, { edges: true }) // lamp housing
    for (const ax of AXLES) {
      const flare = new TorusGeometry(0.625, 0.06, 10, 36, Math.PI - 0.38)
      flare.rotateZ(0.19)
      flare.translate(ax, WHEEL_R, s * (HALF + 0.005))
      add(flare, 0.22, { crease: 1.2 })
    }
    // Load rail along the top of the bed.
    box(-1.79, 1.535, s * 0.87, 1.66, 0.04, 0.045, 0.85)
    for (const x of [-2.56, -1.8, -1.02]) box(x, 1.475, s * 0.87, 0.06, 0.11, 0.045, 0.5)
  }
  box(-2.82, 0.64, 0, 0.18, 0.17, 1.8, 0.75, { edges: true }) // rear bumper
  // Front bumper: one solid piece with a dark intake and a skid plate.
  extrude([[2.64, 0.6], [2.82, 0.64], [2.86, 0.74], [2.85, 0.86], [2.66, 0.9]], -0.94, 0.94, 0.8, { bevel: 0.03, edges: false })
  box(2.853, 0.75, 0, 0.03, 0.09, 0.9, 0.04)
  extrude([[2.5, 0.47], [2.7, 0.47], [2.8, 0.62], [2.6, 0.62]], -0.6, 0.6, 0.45, { bevel: 0.015, edges: false })
  box(2.755, 1.12, 0, 0.05, 0.4, 1.12, 0.05, { edges: true }) // grille
  for (const y of [0.99, 1.12, 1.25]) box(2.785, y, 0, 0.025, 0.035, 1.08, 0.8)
  box(2.79, 1.12, 0, 0.03, 0.12, 0.26, 0.95) // plain badge plate
  box(-2.782, 1.3, 0, 0.025, 0.05, 0.3, 0.15, { edges: true }) // tailgate handle
  const roll = (x1, y1, x2, y2, z1, z2, r) => {
    const a = new Vector3(x1, y1, z1)
    const b = new Vector3(x2, y2, z2)
    const g = new CylinderGeometry(r, r, a.distanceTo(b), 20)
    const m = new Matrix4().lookAt(a, b, new Vector3(0, 1, 0.01))
    g.rotateX(Math.PI / 2)
    g.applyMatrix4(m)
    g.translate((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2)
    add(g, 0.7, { crease: 1.2 })
  }
  // Exhaust pipe.
  roll(-2.1, EXHAUST.y, EXHAUST.x, EXHAUST.y, EXHAUST.z, EXHAUST.z, 0.055)

  return { solid: mergeGeometries(solids), line: mergeGeometries(lines.map(onlyPosition)) }
}

function onlyPosition(geometry) {
  const g = flat(geometry)
  Object.keys(g.attributes).forEach((name) => name !== 'position' && g.deleteAttribute(name))
  return g
}

function buildWheel() {
  const parts = []
  const part = (g, tone, crease = 0.7) => parts.push(tag(toCreasedNormals(flat(g), crease), tone))
  const tyre = new TorusGeometry(0.37, 0.13, 16, 64)
  tyre.scale(1, 1, 1.15)
  part(tyre, 0.2, 1.2)
  const wall = new CylinderGeometry(0.36, 0.36, 0.2, 40)
  wall.rotateX(Math.PI / 2)
  part(wall, 0.06)
  for (const z of [-0.14, 0.14]) {
    part(new TorusGeometry(0.405, 0.008, 6, 56).translate(0, 0, z), 0.42) // line in the sidewall
    part(new TorusGeometry(0.285, 0.022, 8, 48).translate(0, 0, z * 0.95), 1) // rim
  }
  for (let i = 0; i < 6; i += 1) {
    const spoke = new BoxGeometry(0.25, 0.075, 0.25)
    spoke.translate(0.15, 0, 0)
    spoke.rotateZ((i / 6) * Math.PI * 2)
    part(spoke, 0.8)
  }
  const hub = new CylinderGeometry(0.075, 0.075, 0.28, 20)
  hub.rotateX(Math.PI / 2)
  part(hub, 1)
  return mergeGeometries(parts)
}

const LIGHT = /* glsl */ `
  // The beam comes down from above and follows the story: uBeam is the spot
  // on the road it points at.
  uniform vec2 uBeam;
  float beamAt(vec3 p) {
    vec2 d = p.xz - uBeam;
    float r = mix(3.1, 0.5, clamp(p.y / 7.0, 0.0, 1.0));
    return exp(-dot(d, d) / (r * r));
  }`

const solidVertex = /* glsl */ `
  attribute vec2 aTone;
  varying vec3 vN; varying vec3 vP; varying vec2 vTone;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vTone = aTone;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

const solidFragment = /* glsl */ `
  uniform float uLight; uniform float uTravel; uniform float uMirror;
  varying vec3 vN; varying vec3 vP; varying vec2 vTone;
  ${LIGHT}
  // What the paint sees: a glow on the horizon, one long strip of light at
  // shoulder height and street lamps that slide past overhead.
  vec3 around(vec3 r) {
    float lampAt = abs(fract(r.x / max(r.y, 0.12) * 0.22 + uTravel * 0.045) - 0.5);
    float lamp = smoothstep(0.2, 0.0, lampAt) * smoothstep(0.25, 0.75, r.y);
    float strip = exp(-pow((r.y - 0.34) * 11.0, 2.0)) * (0.55 + 0.45 * sin(r.x * 2.4 + 1.0));
    float horizon = exp(-abs(r.y) * 9.0);
    return vec3(0.80, 0.88, 1.0) * (0.035 + horizon * 0.16 + strip * 0.62)
      + vec3(1.0, 0.95, 0.87) * lamp * 0.9;
  }
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vP);
    if (dot(n, v) < 0.0) n = -n;
    vec3 p = vec3(vP.x, abs(vP.y), vP.z);
    float mir = mix(1.0, -1.0, uMirror);
    vec3 up = vec3(n.x, n.y * mir, n.z);
    // Panels are flat in the mesh; bending the normal gives them the gentle
    // crown of pressed metal, so light runs across them.
    float panel = step(0.55, vTone.x) + step(vTone.y, -0.5);
    vec3 m = abs(up);
    up.y += panel * step(0.7, m.z) * (p.y > 1.45 ? (p.y - 1.1) * 0.35 : (p.y - 1.04) * 0.85);
    up.x += panel * step(0.7, m.z) * p.x * 0.05;
    up.z += panel * step(0.7, m.y) * p.z * 0.42;
    up.z += panel * step(0.7, m.x) * p.z * 0.34;
    up.y += panel * step(0.7, m.x) * (p.y - 1.08) * 0.7;
    up = normalize(up);
    vec3 view = vec3(v.x, v.y * mir, v.z);
    vec3 r = reflect(-view, up);
    float glass = step(vTone.y, -0.5);
    float tone = vTone.x;
    float beam = beamAt(p);
    vec3 toBeam = normalize(vec3(uBeam.x + clamp(-uBeam.x - 1.5, -1.0, 1.0) * -0.6, 6.5, uBeam.y * 2.0) - p);
    float key = max(dot(up, toBeam), 0.0) * beam;
    float spec = pow(max(dot(r, toBeam), 0.0), 40.0) * beam;
    float fres = pow(1.0 - clamp(dot(up, view), 0.0, 1.0), 4.0);
    vec3 cool = vec3(0.62, 0.69, 0.78);
    vec3 warm = vec3(1.0, 0.95, 0.87);
    vec3 col = cool * tone * (0.028 + 0.05 * (0.5 + 0.5 * up.y));
    col += cool * tone * 0.07 * max(dot(up, normalize(vec3(0.6, 0.3, 0.75))), 0.0);
    col += cool * tone * 0.10 * max(dot(up, normalize(vec3(-0.9, 0.25, -0.1))), 0.0);
    col += warm * tone * (1.0 - glass) * key * 0.5;
    col += warm * spec * (0.7 * tone + 0.05) * (1.0 - 0.8 * glass);
    float shine = mix(0.05 + 0.34 * tone, 0.15, glass);
    col += around(r) * (shine + (1.0 - shine) * fres * (0.25 + 0.6 * max(tone, glass)));
    // Contact darkness low on the body.
    col *= mix(0.45, 1.0, smoothstep(0.1, 0.72, p.y));
    if (vTone.y > 2.5) col = mix(col, vec3(1.0, 0.97, 0.9), 0.92);
    else if (vTone.y > 1.5) col = vec3(0.34, 0.045, 0.035) * (0.55 + 0.75 * exp(-pow((p.y - 1.17) * 6.0, 2.0))) + around(r) * 0.12;
    col *= uLight;
    float a = 1.0;
    if (uMirror > 0.5) { col *= 1.5; a = smoothstep(2.3, 0.1, p.y); }
    gl_FragColor = vec4(mix(vec3(0.039), col + 0.008, a), 1.0);
  }`

const lineVertex = /* glsl */ `
  varying vec3 vP;
  ${LINE_VERTEX}
  void main() {
    vP = (modelMatrix * vec4(placeLine().xyz, 1.0)).xyz;
    gl_Position.z -= 0.0006 * gl_Position.w;
  }`

const lineFragment = /* glsl */ `
  uniform float uLight; uniform float uScanX; uniform float uScanOn;
  varying vec3 vP;
  ${LIGHT}
  ${LINE_FRAGMENT}
  void main() {
    float lit = 0.05 + 0.22 * beamAt(vP);
    float sweep = exp(-pow((vP.x - uScanX) * 1.5, 2.0)) * uScanOn;
    gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), (lit + sweep * 0.75) * uLight * lineCover());
  }`

const pointVertex = /* glsl */ `
  attribute float aRand;
  uniform float uScale; uniform float uScanX; uniform float uScanOn; uniform float uLight;
  varying float vA;
  ${LIGHT}
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vec4 mv = viewMatrix * w;
    vec3 n = normalize(mat3(modelMatrix) * normal);
    float facing = smoothstep(-0.05, 0.3, dot(n, normalize(cameraPosition - w.xyz)));
    float sweep = exp(-pow((w.x - uScanX) * 1.1, 2.0));
    float trail = smoothstep(uScanX - 0.1, uScanX + 3.2, w.x) * smoothstep(-4.5, -3.0, uScanX);
    vA = facing * uLight * (0.02 * beamAt(w.xyz) + uScanOn * (sweep * 0.95 + trail * 0.28)) * (0.45 + 0.55 * aRand);
    gl_Position = projectionMatrix * mv;
    gl_Position.z -= 0.0008 * gl_Position.w;
    gl_PointSize = clamp(uScale * (0.010 + 0.008 * aRand) / -mv.z, 1.0, 5.0);
  }`

const pointFragment = /* glsl */ `
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(vec3(0.93, 0.96, 1.0), vA * smoothstep(0.5, 0.25, d));
  }`

const glowVertex = /* glsl */ `
  uniform vec3 uAt; uniform float uSize; uniform vec3 uFace;
  varying vec2 vUv; varying float vA;
  void main() {
    vUv = uv;
    vec4 mv = viewMatrix * vec4(uAt, 1.0);
    vec3 v = normalize(cameraPosition - uAt);
    vA = smoothstep(0.04, 0.75, dot(v, uFace));
    mv.xy += position.xy * uSize;
    gl_Position = projectionMatrix * mv;
  }`

const glowFragment = /* glsl */ `
  uniform vec3 uColor; uniform float uLight; varying vec2 vUv; varying float vA;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float g = exp(-d * d * 7.0) * 0.55 + exp(-d * d * 60.0) * 0.6;
    gl_FragColor = vec4(uColor * g * vA * uLight * smoothstep(1.0, 0.7, d), 1.0);
  }`

function drawPlate(canvas) {
  const c = canvas.getContext('2d')
  if (!c) return
  const { width: w, height: h } = canvas
  c.fillStyle = '#e9e8e3'
  c.fillRect(0, 0, w, h)
  c.strokeStyle = '#17181a'
  c.lineWidth = h * 0.035
  c.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14)
  c.fillStyle = '#17181a'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = `750 ${h * 0.66}px "Plus Jakarta Sans", Arial, sans-serif`
  c.fillText(SAMPLE_PLATE, w / 2, h * 0.53)
}

export function createTruck({ pointCount, beam, lines, onChange }) {
  const group = new Group()
  const mirror = new Group()
  const shared = {
    uLight: { value: 0 }, uTravel: { value: 0 }, uBeam: beam,
    uScanX: { value: 5 }, uScanOn: { value: 0 }, uScale: { value: 800 },
  }
  const { solid, line } = build()
  const wheel = buildWheel()

  const paint = (mirrored) => new ShaderMaterial({
    vertexShader: solidVertex,
    fragmentShader: solidFragment,
    side: 2,
    uniforms: { ...shared, uMirror: { value: mirrored ? 1 : 0 } },
  })
  const bodyMaterial = paint(false)
  const mirrorMaterial = paint(true)
  const lineMaterial = new ShaderMaterial({
    vertexShader: lineVertex, fragmentShader: lineFragment, uniforms: { ...shared, ...lines }, transparent: true, depthWrite: false, side: 2,
  })
  const pointMaterial = new ShaderMaterial({
    vertexShader: pointVertex, fragmentShader: pointFragment, uniforms: shared, transparent: true, depthWrite: false, blending: AdditiveBlending,
  })

  const wheels = []
  const addWheels = (parent, material) => {
    for (const x of AXLES) {
      for (const z of [-0.84, 0.84]) {
        const m = new Mesh(wheel, material)
        m.position.set(x, WHEEL_R, z)
        wheels.push(m)
        parent.add(m)
      }
    }
  }
  const body = new Mesh(solid, bodyMaterial)
  const edges = new Mesh(lineGeometry(line.attributes.position.array), lineMaterial)
  edges.frustumCulled = false
  group.add(body, edges)
  addWheels(group, bodyMaterial)
  mirror.add(new Mesh(solid, mirrorMaterial))
  addWheels(mirror, mirrorMaterial)
  mirror.scale.y = -1

  // Surface points: what the scan lights up when the vehicle is found.
  const sampler = new MeshSurfaceSampler(body).build()
  const pos = new Float32Array(pointCount * 3)
  const nor = new Float32Array(pointCount * 3)
  const rand = new Float32Array(pointCount)
  const p = new Vector3()
  const n = new Vector3()
  for (let i = 0; i < pointCount; i += 1) {
    sampler.sample(p, n)
    p.toArray(pos, i * 3)
    n.toArray(nor, i * 3)
    rand[i] = Math.random()
  }
  const pointGeometry = new BufferGeometry()
  pointGeometry.setAttribute('position', new BufferAttribute(pos, 3))
  pointGeometry.setAttribute('normal', new BufferAttribute(nor, 3))
  pointGeometry.setAttribute('aRand', new BufferAttribute(rand, 1))
  group.add(new Points(pointGeometry, pointMaterial))

  // Number plate.
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 332
  drawPlate(canvas)
  const plateTexture = new CanvasTexture(canvas)
  plateTexture.anisotropy = 8 // it is mostly seen from the side
  plateTexture.minFilter = LinearMipmapLinearFilter
  const plateMaterial = new MeshBasicMaterial({ map: plateTexture, color: 0x000000 })
  const plateGeometry = new PlaneGeometry(PLATE.width, PLATE.height)
  const plate = new Mesh(plateGeometry, plateMaterial)
  plate.rotation.y = -Math.PI / 2
  plate.position.set(PLATE.x - 0.006, PLATE.y, 0)
  group.add(plate)
  document.fonts?.load?.('750 100px "Plus Jakarta Sans"').then(() => {
    drawPlate(canvas)
    plateTexture.needsUpdate = true
    onChange()
  }).catch(() => {})

  // Lamp glows.
  const glowGeometry = new PlaneGeometry(1, 1)
  const glow = (at, face, size, color) => {
    const material = new ShaderMaterial({
      vertexShader: glowVertex, fragmentShader: glowFragment, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      uniforms: {
        uLight: shared.uLight, uAt: { value: new Vector3(...at) }, uFace: { value: new Vector3(...face) },
        uSize: { value: size }, uColor: { value: new Vector3(...color) },
      },
    })
    const m = new Mesh(glowGeometry, material)
    m.frustumCulled = false
    m.renderOrder = 2 // over the body, behind the smoke
    group.add(m)
  }
  for (const s of [-1, 1]) {
    glow([2.8, 1.2, s * 0.735], [1, 0, s * 0.15], 1.9, [1.0, 0.94, 0.84])
    glow([-2.79, 1.17, s * 0.845], [-1, 0, s * 0.1], 0.8, [0.42, 0.07, 0.05])
  }

  return {
    group,
    mirror,
    shared,
    update(travel, light) {
      shared.uTravel.value = travel
      shared.uLight.value = light
      const level = 0.82 * light
      plateMaterial.color.setRGB(level, level, level)
      for (const w of wheels) w.rotation.z = -travel / WHEEL_R
    },
  }
}

export { LIGHT }
