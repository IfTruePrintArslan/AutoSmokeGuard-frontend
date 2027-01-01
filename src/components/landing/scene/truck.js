// The procedural pickup. Everything is built from a few side profiles in
// metres: x runs along the vehicle (front is +x), y is up, z is across.
// No model file is downloaded.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry,
  EdgesGeometry, ExtrudeGeometry, Group, LinearFilter, LineSegments, Matrix4, Mesh, MeshBasicMaterial,
  PlaneGeometry, Points, ShaderMaterial, Shape, TorusGeometry, Vector3,
} from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js'

export const EXHAUST = new Vector3(-2.9, 0.37, 0.62)
export const PLATE = { x: -2.765, y: 0.8, width: 0.62, height: 0.2 }
export const TRUCK_BOUNDS = { min: [-2.82, 0.02, -1.0], max: [2.72, 1.86, 1.0] }
export const SAMPLE_PLATE = 'ASG 271'

const AXLES = [-1.5, 1.62]
const WHEEL_R = 0.4
const HALF = 0.92

// Narrows the nose in plan view and leans the cabin glass inwards.
function sculpt(geometry) {
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i)
    const y = p.getY(i)
    let z = p.getZ(i)
    if (x > 1.7) z *= 1 - 0.13 * ((x - 1.7) / 1) ** 2
    if (x < -2.3) z *= 1 - 0.04 * ((-2.3 - x) / 0.45)
    if (y > 1.16) z *= 1 - 0.2 * ((y - 1.16) / 0.66)
    p.setZ(i, z)
  }
  p.needsUpdate = true
  return geometry
}

function shapeOf(points) {
  const s = new Shape()
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)))
  s.closePath()
  return s
}

function archPoints(cx, r, steps = 14) {
  const out = []
  for (let i = 0; i <= steps; i += 1) {
    const a = Math.PI - (i / steps) * Math.PI
    out.push([cx + Math.cos(a) * r, 0.44 + Math.sin(a) * r * 0.98])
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
    const g = geometry.index ? geometry.toNonIndexed() : geometry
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
      lines.push(new EdgesGeometry(sculpt(sharp.toNonIndexed()), 26))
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

  // Front half of the body: doors, wings, bonnet, nose.
  const front = [
    [-1.04, 0.44], ...archPoints(AXLES[1], 0.49),
    [2.5, 0.44], [2.66, 0.52], [2.7, 0.74], [2.66, 0.95], [2.52, 1.035], [2.2, 1.09], [1.6, 1.14], [1.08, 1.17],
    [-1.04, 1.18],
  ]
  extrude(front, -HALF, HALF, 1)

  // Bed: two side walls with their own arches, a floor and the tailgate.
  const side = [
    [-2.72, 0.56], [-2.6, 0.5], [-2.0, 0.44], ...archPoints(AXLES[0], 0.49), [-1.055, 0.44], [-1.055, 1.2], [-2.74, 1.2],
  ]
  extrude(side, HALF - 0.13, HALF, 1)
  extrude(side, -HALF, -HALF + 0.13, 1)
  box(-1.9, 0.74, 0, 1.68, 0.06, 1.62, 0.35)
  box(-1.1, 0.95, 0, 0.06, 0.48, 1.62, 0.5)
  extrude([[-2.75, 0.56], [-2.66, 0.56], [-2.66, 1.2], [-2.75, 1.2]], -0.79, 0.79, 1, { bevel: 0.02 })
  // Dark core, so nobody looks through the wheel arches.
  box(0, 0.62, 0, 4.9, 0.42, 1.06, 0.05)

  // Cabin.
  const cab = [
    [-1.0, 1.16], [1.1, 1.16], [0.36, 1.77], [0.18, 1.815], [-0.2, 1.835], [-0.62, 1.825], [-0.8, 1.78],
  ]
  extrude(cab, -0.89, 0.89, 1, { bevel: 0.045, edges: false })

  // Glass: thin dark panels just proud of the cabin.
  const glass = (points, z) => {
    for (const s of [-1, 1]) {
      const g = new ExtrudeGeometry(shapeOf(points), { depth: 0.012, bevelEnabled: false })
      g.translate(0, 0, s > 0 ? z : -z - 0.012)
      add(g, 0.16, { emit: -1 })
    }
    polyline([...points, points[0]], z + 0.016)
  }
  glass([[-0.08, 1.22], [0.9, 1.22], [0.3, 1.71], [-0.08, 1.745]], 0.893)
  glass([[-0.86, 1.22], [-0.17, 1.22], [-0.17, 1.745], [-0.7, 1.735]], 0.893)
  const slab = (a, b, half, lift) => {
    // A pane spanning the cabin between two profile points.
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    const nx = (-dy / len) * lift
    const ny = (dx / len) * lift
    const g = new BufferGeometry()
    const P = [[a[0] + nx, a[1] + ny, half], [b[0] + nx, b[1] + ny, half], [b[0] + nx, b[1] + ny, -half], [a[0] + nx, a[1] + ny, -half]]
    const idx = [0, 1, 2, 0, 2, 3]
    const pos = []
    idx.forEach((i) => pos.push(...P[i]))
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
  slab([0.44, 1.705], [1.02, 1.225], 0.8, -0.016) // windscreen
  slab([-0.965, 1.24], [-0.825, 1.7], 0.74, -0.016) // rear window

  // Seams and small parts that make it read as a real vehicle.
  polyline([[0.98, 1.14], [0.98, 0.6], [0.92, 0.48], [-0.12, 0.48], [-0.12, 1.16]], HALF + 0.005)
  polyline([[-0.12, 0.48], [-0.72, 0.48], [-0.98, 0.78], [-0.98, 1.16]], HALF + 0.005)
  polyline([[-2.68, 1.0], [2.5, 0.96]], HALF + 0.005)
  for (const s of [-1, 1]) {
    box(0.1, 1.05, s * (HALF + 0.012), 0.2, 0.035, 0.03, 0.7)
    box(-0.76, 1.05, s * (HALF + 0.012), 0.2, 0.035, 0.03, 0.7)
    box(0.93, 1.27, s * 1.04, 0.1, 0.17, 0.2, 0.9, { edges: true })
    box(0.1, 0.4, s * 0.93, 1.75, 0.05, 0.16, 0.45, { edges: true }) // side step
    box(-2.74, 1.0, s * 0.845, 0.05, 0.32, 0.13, 0.4, { emit: 2, edges: true }) // tail-light
    box(2.6, 0.9, s * 0.72, 0.13, 0.13, 0.34, 0.6, { emit: 3, edges: true }) // headlight
    for (const ax of AXLES) {
      const flare = new TorusGeometry(0.5, 0.045, 8, 28, Math.PI)
      flare.scale(1, 0.98, 1)
      flare.translate(ax, 0.44, s * (HALF - 0.01))
      add(flare, 0.3)
    }
  }
  box(-2.8, 0.53, 0, 0.16, 0.16, 1.78, 0.75, { edges: true }) // rear bumper
  box(2.68, 0.53, 0, 0.16, 0.2, 1.78, 0.45, { edges: true }) // front bumper
  box(2.69, 0.83, 0, 0.05, 0.2, 1.0, 0.12, { edges: true }) // grille
  box(2.715, 0.83, 0, 0.03, 0.025, 0.98, 0.9)
  box(-2.765, 1.09, 0, 0.03, 0.05, 0.3, 0.3, { edges: true }) // tailgate handle
  const roll = (x1, y1, x2, y2, z1, z2, r) => {
    const a = new Vector3(x1, y1, z1)
    const b = new Vector3(x2, y2, z2)
    const g = new CylinderGeometry(r, r, a.distanceTo(b), 10)
    const m = new Matrix4().lookAt(a, b, new Vector3(0, 1, 0.01))
    g.rotateX(Math.PI / 2)
    g.applyMatrix4(m)
    g.translate((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2)
    add(g, 0.7, { crease: 1.2 })
  }
  // Roll bar behind the cabin, and the exhaust pipe.
  roll(-1.22, 1.2, -1.22, 1.66, 0.8, 0.66, 0.032)
  roll(-1.22, 1.2, -1.22, 1.66, -0.8, -0.66, 0.032)
  roll(-1.22, 1.66, -1.22, 1.66, -0.68, 0.68, 0.032)
  roll(-1.22, 1.64, -1.85, 1.22, 0.67, 0.84, 0.028)
  roll(-1.22, 1.64, -1.85, 1.22, -0.67, -0.84, 0.028)
  roll(-2.1, 0.37, EXHAUST.x, EXHAUST.y, EXHAUST.z, EXHAUST.z, 0.055)

  return { solid: mergeGeometries(solids), line: mergeGeometries(lines.map(onlyPosition)) }
}

function onlyPosition(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  Object.keys(g.attributes).forEach((name) => name !== 'position' && g.deleteAttribute(name))
  return g
}

function buildWheel() {
  const parts = []
  const part = (g, tone, crease = 0.7) => parts.push(tag(toCreasedNormals(g.index ? g.toNonIndexed() : g, crease), tone))
  const tyre = new TorusGeometry(WHEEL_R - 0.1, 0.1, 12, 40)
  tyre.scale(1, 1, 1.35)
  part(tyre, 0.14)
  const wall = new CylinderGeometry(WHEEL_R - 0.11, WHEEL_R - 0.11, 0.2, 32)
  wall.rotateX(Math.PI / 2)
  part(wall, 0.08)
  const rim = new TorusGeometry(0.255, 0.018, 8, 36)
  for (const z of [-0.115, 0.115]) part(rim.clone().translate(0, 0, z), 1)
  for (let i = 0; i < 6; i += 1) {
    const spoke = new BoxGeometry(0.235, 0.05, 0.235)
    spoke.translate(0.13, 0, 0)
    spoke.rotateZ((i / 6) * Math.PI * 2)
    part(spoke, 0.85)
  }
  const hub = new CylinderGeometry(0.055, 0.055, 0.26, 16)
  hub.rotateX(Math.PI / 2)
  part(hub, 1)
  return mergeGeometries(parts)
}

const LIGHT = /* glsl */ `
  // The beam comes down on the tail of the truck from above.
  float beamAt(vec3 p) {
    vec2 d = p.xz - vec2(-2.7 + p.y * 0.05, 0.25);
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
  float lamps(vec3 r) {
    // Street lamps sliding over the paint as the truck drives under them.
    float s = r.x / max(r.y, 0.15) * 0.5 + uTravel * 0.11;
    float d = abs(fract(s) - 0.5);
    return smoothstep(0.17, 0.0, d) * smoothstep(0.12, 0.7, r.y) * smoothstep(1.1, 0.2, abs(r.z));
  }
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vP);
    if (dot(n, v) < 0.0) n = -n;
    vec3 p = vec3(vP.x, abs(vP.y), vP.z);
    float mir = mix(1.0, -1.0, uMirror);
    vec3 up = vec3(n.x, n.y * mir, n.z);
    vec3 r = reflect(-v, n); r.y *= mir;
    float glass = step(vTone.y, -0.5);
    float tone = vTone.x;
    float beam = beamAt(p);
    vec3 toBeam = normalize(vec3(-2.4, 7.0, 0.3) - p);
    float key = max(dot(up, toBeam), 0.0) * beam;
    float spec = pow(max(dot(r, toBeam), 0.0), 26.0) * beam;
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    float sky = 0.5 + 0.5 * up.y;
    vec3 cool = vec3(0.60, 0.66, 0.74);
    vec3 warm = vec3(1.0, 0.95, 0.87);
    vec3 col = cool * tone * (0.045 + 0.085 * sky);
    col += cool * tone * 0.16 * max(dot(up, normalize(vec3(0.5, 0.35, 0.8))), 0.0);
    col += cool * tone * 0.16 * max(dot(up, normalize(vec3(-0.3, 0.4, -0.9))), 0.0);
    col += warm * tone * key * 0.62;
    col += warm * spec * (0.25 + 0.6 * tone);
    col += cool * fres * (0.34 * tone + 0.06 + 0.25 * glass) * (0.35 + 0.65 * sky);
    col += vec3(0.95, 0.96, 1.0) * lamps(r) * (0.2 * tone + 0.16 * glass) * (0.3 + 0.7 * fres + 0.2);
    // Contact darkness low on the body.
    col *= mix(0.35, 1.0, smoothstep(0.12, 0.8, p.y));
    if (vTone.y > 2.5) col = mix(col, vec3(1.0, 0.97, 0.9), 0.92);
    else if (vTone.y > 1.5) col = mix(col, vec3(0.62, 0.13, 0.11), 0.85);
    col *= uLight;
    float a = 1.0;
    if (uMirror > 0.5) { col *= 0.8; a = smoothstep(1.7, 0.0, p.y); }
    gl_FragColor = vec4(mix(vec3(0.039), col + 0.008, a), 1.0);
  }`

const lineVertex = /* glsl */ `
  varying vec3 vP; varying float vD;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = w.xyz;
    vec4 mv = viewMatrix * w;
    vD = -mv.z;
    gl_Position = projectionMatrix * mv;
    gl_Position.z -= 0.0006 * gl_Position.w;
  }`

const lineFragment = /* glsl */ `
  uniform float uLight; uniform float uScanX; uniform float uScanOn;
  varying vec3 vP; varying float vD;
  ${LIGHT}
  void main() {
    float lit = 0.10 + 0.34 * beamAt(vP);
    float sweep = exp(-pow((vP.x - uScanX) * 1.5, 2.0)) * uScanOn;
    gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), (lit + sweep * 0.75) * uLight);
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
    vA = facing * uLight * (0.12 * beamAt(w.xyz) + uScanOn * (sweep * 0.95 + trail * 0.28)) * (0.45 + 0.55 * aRand);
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
    vA = smoothstep(-0.25, 0.7, dot(v, uFace));
    mv.xy += position.xy * uSize;
    mv.z += 0.12;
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

export function createTruck({ pointCount }) {
  const group = new Group()
  const mirror = new Group()
  const shared = {
    uLight: { value: 0 }, uTravel: { value: 0 },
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
    vertexShader: lineVertex, fragmentShader: lineFragment, uniforms: shared, transparent: true, depthWrite: false,
  })
  const pointMaterial = new ShaderMaterial({
    vertexShader: pointVertex, fragmentShader: pointFragment, uniforms: shared, transparent: true, depthWrite: false, blending: AdditiveBlending,
  })

  const wheels = []
  const addWheels = (parent, material) => {
    for (const x of AXLES) {
      for (const z of [-0.79, 0.79]) {
        const m = new Mesh(wheel, material)
        m.position.set(x, WHEEL_R, z)
        wheels.push(m)
        parent.add(m)
      }
    }
  }
  const body = new Mesh(solid, bodyMaterial)
  group.add(body, new LineSegments(line, lineMaterial))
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
  canvas.width = 512
  canvas.height = 166
  drawPlate(canvas)
  const plateTexture = new CanvasTexture(canvas)
  plateTexture.anisotropy = 4
  plateTexture.minFilter = LinearFilter
  plateTexture.generateMipmaps = false
  const plateMaterial = new MeshBasicMaterial({ map: plateTexture, color: 0x000000 })
  const plateGeometry = new PlaneGeometry(PLATE.width, PLATE.height)
  const plate = new Mesh(plateGeometry, plateMaterial)
  plate.rotation.y = -Math.PI / 2
  plate.position.set(PLATE.x - 0.006, PLATE.y, 0)
  group.add(plate)
  document.fonts?.load?.('750 100px "Plus Jakarta Sans"').then(() => {
    drawPlate(canvas)
    plateTexture.needsUpdate = true
  }).catch(() => {})

  // Lamp glows.
  const glowGeometry = new PlaneGeometry(1, 1)
  const glow = (at, face, size, color) => {
    const material = new ShaderMaterial({
      vertexShader: glowVertex, fragmentShader: glowFragment, transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: {
        uLight: shared.uLight, uAt: { value: new Vector3(...at) }, uFace: { value: new Vector3(...face) },
        uSize: { value: size }, uColor: { value: new Vector3(...color) },
      },
    })
    const m = new Mesh(glowGeometry, material)
    m.frustumCulled = false
    m.renderOrder = 6
    group.add(m)
  }
  for (const s of [-1, 1]) {
    glow([2.72, 0.9, s * 0.68], [1, 0, s * 0.15], 1.9, [1.0, 0.94, 0.84])
    glow([-2.8, 1.0, s * 0.82], [-1, 0, s * 0.1], 0.85, [0.6, 0.12, 0.09])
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
