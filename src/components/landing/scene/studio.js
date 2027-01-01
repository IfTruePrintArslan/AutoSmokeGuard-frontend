// The empty 3D workspace the smoke is made in: a floor grid and the box the
// simulation runs in. Only shown while the smoke is on its own.
import { AdditiveBlending, BufferAttribute, BufferGeometry, LineSegments, ShaderMaterial } from 'three'

const BOX = { min: [-7.9, 0, -1.4], max: [-2.5, 3.1, 2.1] }

const vertex = /* glsl */ `
  attribute float aLevel;
  varying float vA;
  void main() {
    float away = length(position.xz - vec2(-5.2, 0.35));
    vA = aLevel > 0.5 ? aLevel : aLevel * smoothstep(9.0, 2.0, away);
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }`

const fragment = /* glsl */ `
  uniform float uOn; uniform vec3 uColor;
  varying float vA;
  void main() {
    vec3 col = mix(vec3(0.8, 0.84, 0.9), uColor, step(0.5, vA));
    gl_FragColor = vec4(col * vA * uOn, 1.0);
  }`

export function createStudio(color) {
  const pos = []
  const level = []
  const line = (a, b, strength, parts = 1) => {
    for (let i = 0; i < parts; i += 1) {
      for (const t of [i / parts, (i + 1) / parts]) {
        pos.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
        level.push(strength)
      }
    }
  }
  for (let x = -15; x <= 4; x += 1) line([x, 0, -9], [x, 0, 10], 0.3, 19)
  for (let z = -9; z <= 10; z += 1) line([-15, 0, z], [4, 0, z], 0.3, 19)
  const { min, max } = BOX
  for (const [axis, b, c] of [[0, 1, 2], [1, 0, 2], [2, 0, 1]]) {
    for (const s of [min, max]) {
      for (const t of [min, max]) {
        const from = []
        from[axis] = min[axis]
        from[b] = s[b]
        from[c] = t[c]
        const to = [...from]
        to[axis] = max[axis]
        line(from, to, 0.72)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  geometry.setAttribute('aLevel', new BufferAttribute(new Float32Array(level), 1))
  const uniforms = { uOn: { value: 0 }, uColor: { value: color } }
  const lines = new LineSegments(geometry, new ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
  }))
  lines.frustumCulled = false
  lines.renderOrder = 1
  return { lines, uniforms }
}
