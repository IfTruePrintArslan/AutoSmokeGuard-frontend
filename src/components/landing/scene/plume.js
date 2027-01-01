// The exhaust plume: soft sprites with a baked density and surface direction,
// so each puff is lit by the beam like a small cloud, plus fine particles that
// take the severity colour when the smoke is marked.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DataTexture, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry, Points, RGBAFormat, ShaderMaterial, Vector3,
} from 'three'
import { EXHAUST, LIGHT } from './truck'
import { ramp } from '../storyMath'

const TILE = 128

function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10) }

// Four tileless puffs in one texture: R density, G/B surface direction.
function puffTexture() {
  const size = TILE * 2
  const lattice = new Float32Array(64 * 64)
  let seed = 1234567
  for (let i = 0; i < lattice.length; i += 1) {
    seed = (seed * 16807) % 2147483647
    lattice[i] = seed / 2147483647
  }
  const noise = (x, y) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const u = fade(x - xi)
    const v = fade(y - yi)
    const at = (a, b) => lattice[(a & 63) + (b & 63) * 64]
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v
  }
  const fbm = (x, y) => {
    let sum = 0
    let amp = 0.5
    for (let o = 0; o < 5; o += 1) {
      sum += amp * noise(x, y)
      x = x * 2.03 + 11.3
      y = y * 2.03 + 5.7
      amp *= 0.5
    }
    return sum
  }
  const height = new Float32Array(size * size)
  for (let t = 0; t < 4; t += 1) {
    const ox = (t % 2) * TILE
    const oy = Math.floor(t / 2) * TILE
    for (let y = 0; y < TILE; y += 1) {
      for (let x = 0; x < TILE; x += 1) {
        const px = (x + 0.5) / TILE * 2 - 1
        const py = (y + 0.5) / TILE * 2 - 1
        const wx = fbm(px * 1.6 + t * 9 + 3, py * 1.6 + 8) - 0.5
        const wy = fbm(px * 1.6 + 20, py * 1.6 + t * 7 + 2) - 0.5
        const r = Math.hypot(px + wx * 0.55, py + wy * 0.55)
        const cloud = fbm(px * 2.6 + wx * 2 + t * 13, py * 2.6 + wy * 2 + 31)
        const edge = Math.max(0, 1 - Math.hypot(px, py))
        let d = Math.max(0, 1 - r * 1.1) * 1.3 + (cloud - 0.52) * 1.5 * Math.min(1, edge * 2.2)
        d = Math.min(1, Math.max(0, d)) * Math.min(1, edge * 3.2)
        height[ox + x + (oy + y) * size] = d * d * (3 - 2 * d)
      }
    }
  }
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = x + y * size
      const at = (a, b) => height[Math.min(size - 1, Math.max(0, a)) + Math.min(size - 1, Math.max(0, b)) * size]
      const dx = (at(x + 2, y) - at(x - 2, y)) * 3.1
      const dy = (at(x, y + 2) - at(x, y - 2)) * 3.1
      const len = Math.hypot(dx, dy, 1)
      data[i * 4] = height[i] * 255
      data[i * 4 + 1] = (-dx / len * 0.5 + 0.5) * 255
      data[i * 4 + 2] = (-dy / len * 0.5 + 0.5) * 255
      data[i * 4 + 3] = 255
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

const PATH = /* glsl */ `
  uniform float uTime; uniform vec3 uFrom;
  vec3 plumeCentre(float life) {
    return uFrom + vec3(-0.05 - 4.9 * pow(life, 0.84), 1.5 * pow(life, 1.15), 0.35 * life);
  }
  float plumeRadius(float life) { return 0.07 + 0.95 * pow(life, 0.72); }
  // Slow rolling turbulence, carried along with the smoke.
  vec3 swirl(vec3 p, float t) {
    vec3 a = vec3(
      sin(p.y * 2.3 + t * 0.9) + cos(p.z * 1.9 - t * 0.7),
      sin(p.z * 2.1 + t * 0.8) + cos(p.x * 1.4 + t * 1.1),
      sin(p.x * 1.7 - t * 0.6) + cos(p.y * 2.2 + t * 0.5));
    vec3 q = p * 2.3 + a * 0.6;
    vec3 b = vec3(sin(q.y + t * 1.3) + cos(q.z), sin(q.z - t) + cos(q.x + t), sin(q.x) + cos(q.y - t * 1.2));
    return a * 0.55 + b * 0.3;
  }`

const puffVertex = /* glsl */ `
  attribute vec4 aSeed; attribute vec4 aShape;
  uniform float uRate; uniform float uDensity; uniform float uGrown;
  varying vec2 vUv; varying vec2 vTile; varying vec3 vP; varying float vA; varying vec2 vRot; varying float vLife; varying vec3 vC;
  ${PATH}
  void main() {
    float life = fract(aSeed.x + uTime * uRate);
    float r = plumeRadius(life);
    vec3 c = plumeCentre(life);
    float ang = aSeed.y * 6.2832;
    float rad = sqrt(aSeed.z) * 0.62;
    c += vec3((aSeed.w - 0.5) * 0.9, cos(ang) * rad, sin(ang) * rad) * r;
    c += swirl(c * 0.85 + vec3(uTime * 0.55, 0.0, aSeed.w * 1.5), uTime) * 0.24 * r;
    float size = r * mix(0.7, 1.45, aShape.x) * 1.1;
    c.y = max(c.y, size * 0.22);
    float spin = aShape.y * 6.2832 + (aShape.z - 0.5) * (uTime * 0.5 + life * 2.0);
    vRot = vec2(cos(spin), sin(spin));
    vec2 corner = position.xy * size;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vC = c;
    vP = c + (right * corner.x + up * corner.y) * 2.0;
    vUv = uv;
    vTile = vec2(step(0.5, fract(aShape.w * 2.0)), step(0.5, aShape.w)) * 0.5;
    vec4 mv = viewMatrix * vec4(vP, 1.0);
    vLife = life;
    vA = smoothstep(0.0, 0.05, life) * pow(1.0 - life, 1.5) * mix(1.0, 0.95, life) * uDensity;
    vA = min(vA, 0.96);
    vA *= 1.0 - smoothstep(uGrown - 0.16, uGrown, life);
    vA *= smoothstep(0.7, 2.4, -(viewMatrix * vec4(c, 1.0)).z);
    gl_Position = projectionMatrix * mv;
  }`

const puffFragment = /* glsl */ `
  uniform sampler2D uMap; uniform vec3 uTint; uniform float uMark; uniform float uLight; uniform float uDark; uniform float uRaw;
  varying vec2 vUv; varying vec2 vTile; varying vec3 vP; varying float vA; varying vec2 vRot; varying float vLife; varying vec3 vC;
  ${LIGHT}
  void main() {
    vec2 k = vUv - 0.5;
    if (dot(k, k) > 0.25) discard;
    vec2 q = vec2(vRot.x * k.x - vRot.y * k.y, vRot.y * k.x + vRot.x * k.y) + 0.5;
    vec4 t = texture2D(uMap, q * 0.5 + vTile);
    vec2 nq = t.gb * 2.0 - 1.0;
    vec2 n = vec2(vRot.x * nq.x + vRot.y * nq.y, -vRot.y * nq.x + vRot.x * nq.y);
    float beam = beamAt(vP);
    float top = clamp(0.5 + 0.75 * n.y + 0.55 * k.y, 0.0, 1.0);
    float back = clamp(0.5 + 0.7 * n.x, 0.0, 1.0);
    vec3 shade = mix(vec3(0.035, 0.038, 0.045), vec3(0.27, 0.28, 0.30), top * top);
    vec3 col = shade + vec3(1.0, 0.95, 0.87) * beam * (0.02 + 0.85 * top * top);
    col += vec3(0.5, 0.56, 0.64) * 0.09 * back;
    col *= mix(1.0, 0.72, uDark);
    col = mix(col, vec3(0.13, 0.14, 0.16) + 0.2 * top, uRaw); // not lit by the scene yet
    float lum = dot(col, vec3(0.33));
    col = mix(col, uTint * (0.05 + lum * 1.3), uMark * 0.6);
    float a = t.r * vA;
    a *= smoothstep(-0.02, 0.42, vP.y);
    float inTruck = smoothstep(-3.15, -2.78, vP.x) * smoothstep(1.6, 1.3, vP.y);
    a *= 1.0 - inTruck;
    a *= uLight;
    gl_FragColor = vec4(col * a, a);
  }`

const moteVertex = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uRate; uniform float uScale; uniform float uMark; uniform float uDensity; uniform float uLight; uniform float uRaw; uniform float uGrown;
  varying float vA; varying float vBeam;
  ${PATH}
  ${LIGHT}
  void main() {
    float life = fract(aSeed.x + uTime * uRate * 1.15);
    float r = plumeRadius(life);
    vec3 c = plumeCentre(life);
    float ang = aSeed.y * 6.2832;
    float rad = sqrt(aSeed.z);
    c += vec3((aSeed.w - 0.5) * 0.8, cos(ang) * rad, sin(ang) * rad) * r;
    c += swirl(c * 0.9 + vec3(uTime * 0.55, 0.0, 0.0), uTime) * 0.2 * r;
    vec4 mv = viewMatrix * vec4(c, 1.0);
    vBeam = beamAt(c);
    vA = smoothstep(0.0, 0.05, life) * pow(1.0 - life, 0.9) * (0.03 + 0.09 * vBeam + 0.36 * uMark + 0.5 * uRaw) * uLight * min(uDensity + 0.2, 1.0);
    vA *= smoothstep(0.02, 0.2, c.y) * smoothstep(0.7, 2.0, -mv.z);
    vA *= 1.0 - smoothstep(uGrown - 0.16, uGrown, life);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uScale * (0.012 + 0.014 * aSeed.w) / -mv.z, 1.0, 4.5);
  }`

const moteFragment = /* glsl */ `
  uniform vec3 uTint; uniform float uMark; uniform float uRaw;
  varying float vA; varying float vBeam;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    vec3 col = mix(vec3(1.0, 0.96, 0.9), uTint, max(uMark, uRaw));
    gl_FragColor = vec4(col * vA * smoothstep(0.5, 0.15, d), 1.0);
  }`

export function createPlume({ puffs, motes, beam }) {
  const group = new Group()
  const map = puffTexture()
  const uniforms = {
    uTime: { value: 0 }, uRate: { value: 0.115 }, uDensity: { value: 0.7 }, uMark: { value: 0 }, uDark: { value: 0 }, uRaw: { value: 0 }, uGrown: { value: 2 },
    uTint: { value: new Vector3(1, 1, 1) }, uLight: { value: 0 }, uMap: { value: map }, uBeam: beam, uFrom: { value: EXHAUST }, uScale: { value: 800 },
  }
  const quad = new PlaneGeometry(1, 1)
  const geometry = new InstancedBufferGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.attributes.position)
  geometry.setAttribute('uv', quad.attributes.uv)
  const seeds = new Float32Array(puffs * 4)
  const shapes = new Float32Array(puffs * 4)
  for (let i = 0; i < puffs; i += 1) {
    // Evenly spaced ages, in shuffled draw order, so the flow never pulses.
    seeds[i * 4] = ((i * 0.61803398875) % 1)
    for (let k = 1; k < 4; k += 1) seeds[i * 4 + k] = Math.random()
    for (let k = 0; k < 4; k += 1) shapes[i * 4 + k] = Math.random()
  }
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4))
  geometry.setAttribute('aShape', new InstancedBufferAttribute(shapes, 4))
  geometry.instanceCount = puffs
  const smoke = new Mesh(geometry, new ShaderMaterial({
    vertexShader: puffVertex, fragmentShader: puffFragment, uniforms, transparent: true, depthWrite: false, premultipliedAlpha: true,
  }))
  smoke.frustumCulled = false
  smoke.renderOrder = 3
  group.add(smoke)

  const moteSeeds = new Float32Array(motes * 4)
  for (let i = 0; i < moteSeeds.length; i += 1) moteSeeds[i] = Math.random()
  const moteGeometry = new BufferGeometry()
  moteGeometry.setAttribute('position', new BufferAttribute(new Float32Array(motes * 3), 3))
  moteGeometry.setAttribute('aSeed', new BufferAttribute(moteSeeds, 4))
  const dust = new Points(moteGeometry, new ShaderMaterial({
    vertexShader: moteVertex, fragmentShader: moteFragment, uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
  }))
  dust.frustumCulled = false
  dust.renderOrder = 5
  group.add(dust)

  // Where the puffs are right now: the same formula as the vertex shader, for
  // every second puff. The outline on screen is traced from these.
  const list = []
  for (let i = 0; i < puffs; i += 2) list.push({ x: 0, y: 0, z: 0, r: 0, a: 0 })
  const readPuffs = () => {
    const t = uniforms.uTime.value
    list.forEach((out, k) => {
      const i = k * 8
      const life = (seeds[i] + t * uniforms.uRate.value) % 1
      const r = 0.07 + 0.95 * life ** 0.72
      const ang = seeds[i + 1] * 6.2832
      const rad = Math.sqrt(seeds[i + 2]) * 0.62
      let x = EXHAUST.x - 0.05 - 4.9 * life ** 0.84 + (seeds[i + 3] - 0.5) * 0.9 * r
      let y = EXHAUST.y + 1.5 * life ** 1.15 + Math.cos(ang) * rad * r
      let z = EXHAUST.z + 0.35 * life + Math.sin(ang) * rad * r
      const px = x * 0.85 + t * 0.55
      const py = y * 0.85
      const pz = z * 0.85 + seeds[i + 3] * 1.5
      // The slow half of the turbulence; the fine half does not move an outline.
      x += (Math.sin(py * 2.3 + t * 0.9) + Math.cos(pz * 1.9 - t * 0.7)) * 0.132 * r
      y += (Math.sin(pz * 2.1 + t * 0.8) + Math.cos(px * 1.4 + t * 1.1)) * 0.132 * r
      z += (Math.sin(px * 1.7 - t * 0.6) + Math.cos(py * 2.2 + t * 0.5)) * 0.132 * r
      out.r = r * (0.7 + 0.75 * shapes[i]) * 0.44
      out.x = x
      out.y = Math.max(y, out.r * 0.4)
      out.z = z
      const grown = uniforms.uGrown.value
      out.a = Math.min(1, life / 0.05) * (1 - life) ** 1.5 * (1 - ramp(life, grown - 0.16, grown))
    })
    return list
  }
  return { group, uniforms, readPuffs, dispose: () => map.dispose() }
}
