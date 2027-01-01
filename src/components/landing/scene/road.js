// The night around the truck: wet road, lane lines, passing posts, far
// lights and the beam that comes down from the camera above.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, ConeGeometry, Group, Mesh, PlaneGeometry, Points, ShaderMaterial,
} from 'three'

const roadVertex = /* glsl */ `
  varying vec3 vP;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

const roadFragment = /* glsl */ `
  uniform float uTravel; uniform float uLight; uniform vec3 uTint; uniform float uTintOn; uniform vec2 uBeam;
  varying vec3 vP;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float band(float z, float at, float half_) {
    float w = fwidth(z) + 0.001;
    return smoothstep(half_ + w, half_, abs(z - at)) * clamp(half_ * 2.0 / w, 0.0, 1.0);
  }
  void main() {
    vec2 g = vec2(vP.x + uTravel, vP.z);
    float dist = length(vP - cameraPosition);
    float near = smoothstep(26.0, 6.0, dist);
    float wet = noise(g * vec2(0.22, 0.75)) * 0.6 + noise(g * vec2(0.7, 2.1) + 7.0) * 0.4;
    float grain = mix(0.5, noise(g * 34.0) * 0.55 + noise(g * 71.0 + 3.0) * 0.45, near);

    // Light falling on the road: the beam, the headlights, a little tail-light.
    vec2 b = vP.xz - uBeam;
    float pool = exp(-dot(b, b) / 9.0);
    float hx = vP.x - 2.7;
    float head = 0.0;
    for (int s = -1; s <= 1; s += 2) {
      float hz = vP.z - float(s) * (0.68 + max(hx, 0.0) * 0.06);
      float spread = 0.35 + max(hx, 0.0) * 0.24;
      head += exp(-hz * hz / (spread * spread)) * smoothstep(0.1, 2.2, hx) * exp(-hx * 0.17);
    }
    vec2 t = vP.xz - vec2(-3.3, 0.0);
    float tail = exp(-(t.x * t.x) * 1.1 - t.y * t.y * 0.8);

    vec3 base = vec3(0.030, 0.032, 0.036) + 0.018 * grain;
    vec3 col = base * (0.5 + 0.5 * uLight);
    col += vec3(1.0, 0.95, 0.87) * pool * (0.11 + 0.17 * grain + 0.13 * smoothstep(0.5, 0.8, wet)) * uLight;
    col += vec3(1.0, 0.95, 0.86) * head * (0.13 + 0.26 * grain + 0.16 * smoothstep(0.45, 0.8, wet)) * uLight;
    col += vec3(0.30, 0.05, 0.04) * tail * (0.25 + 0.4 * wet) * uLight;
    col += uTint * uTintOn * exp(-pow((vP.x + 4.6) * 0.42, 2.0) - pow((vP.z - 0.7) * 0.8, 2.0)) * 0.05 * (0.4 + wet);

    // Lane markings.
    float dash = smoothstep(0.0, 0.03, fract(g.x / 7.0)) * smoothstep(0.46, 0.43, fract(g.x / 7.0));
    float wear = 0.55 + 0.45 * noise(g * 5.0);
    float paint = band(vP.z, 1.95, 0.065) * dash + band(vP.z, -1.95, 0.065) + band(vP.z, 5.8, 0.065);
    float lit = 0.10 + pool * 0.5 + min(head, 1.0) * 0.55;
    col += vec3(0.95, 0.95, 0.92) * paint * wear * lit * uLight;

    // Under the truck it is dark.
    vec2 q = abs(vP.xz - vec2(-0.05, 0.0)) - vec2(2.45, 0.72);
    float under = smoothstep(0.55, -0.15, max(q.x, q.y));
    col *= 1.0 - 0.88 * under;

    // Wet patches let the reflection through.
    float fres = pow(1.0 - abs(normalize(cameraPosition - vP).y), 2.0);
    float see = (0.42 + 0.53 * smoothstep(0.35, 0.72, wet)) * (0.4 + 0.6 * fres);
    see *= 1.0 - 0.5 * under;
    float fog = smoothstep(8.0, 42.0, dist);
    col = mix(col, vec3(0.039), fog);
    gl_FragColor = vec4(col, 1.0 - see * (1.0 - fog));
  }`

const beamVertex = /* glsl */ `
  varying vec3 vP; varying vec3 vN; varying float vH;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = w.xyz; vH = uv.y;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

const beamFragment = /* glsl */ `
  uniform float uLight; uniform float uTime;
  varying vec3 vP; varying vec3 vN; varying float vH;
  void main() {
    vec3 v = normalize(cameraPosition - vP);
    float edge = pow(abs(dot(normalize(vN), v)), 2.6);
    float fall = smoothstep(0.0, 0.28, vH) * (0.25 + 0.75 * vH * vH);
    float drift = 0.82 + 0.18 * sin(vP.y * 1.7 + vP.x * 1.3 + uTime * 0.35) * sin(vP.z * 2.1 - uTime * 0.22);
    gl_FragColor = vec4(vec3(1.0, 0.96, 0.89) * edge * fall * drift * 0.2 * uLight, 1.0);
  }`

const dotVertex = /* glsl */ `
  attribute vec3 aInfo; // size, brightness, wrap span
  uniform float uTravel; uniform float uScale; uniform float uLight;
  varying float vA;
  void main() {
    vec3 p = position;
    float span = aInfo.z;
    p.x = mod(p.x - uTravel * (span < 90.0 ? 1.0 : 0.16) + span * 0.5, span) - span * 0.5;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    float d = -mv.z;
    vA = aInfo.y * uLight * smoothstep(span * 0.5, span * 0.36, abs(p.x)) * smoothstep(0.6, 2.5, d);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uScale * aInfo.x / d, 1.0, 46.0);
  }`

const dotFragment = /* glsl */ `
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(vec3(1.0, 0.96, 0.9) * vA * smoothstep(1.0, 0.55, d), 1.0);
  }`

export function createRoad({ small, beam: spot }) {
  const group = new Group()
  const uniforms = {
    uTravel: { value: 0 }, uLight: { value: 0 }, uTime: { value: 0 }, uScale: { value: 800 },
    uBeam: spot, uTint: { value: null }, uTintOn: { value: 0 },
  }
  const road = new Mesh(
    new PlaneGeometry(120, 90),
    new ShaderMaterial({ vertexShader: roadVertex, fragmentShader: roadFragment, uniforms, transparent: true, depthWrite: false }),
  )
  road.rotation.x = -Math.PI / 2
  road.renderOrder = -1
  group.add(road)

  const cone = new ConeGeometry(2.9, 11, 64, 1, true)
  const beam = new Mesh(
    cone,
    new ShaderMaterial({
      vertexShader: beamVertex, fragmentShader: beamFragment, uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2,
    }),
  )
  beam.position.y = 5.5
  beam.renderOrder = 4
  group.add(beam)

  const pos = []
  const info = []
  const dot = (x, y, z, size, level, span) => {
    pos.push(x, y, z)
    info.push(size, level, span)
  }
  // Reflector posts on both sides of the road.
  for (let i = 0; i < 9; i += 1) {
    for (const z of [-5.2, 8.6]) {
      dot(i * 8 + (z > 0 ? 4 : 0), 0.78, z, 0.085, 0.75, 72)
      for (let k = 0; k < 7; k += 1) dot(i * 8 + (z > 0 ? 4 : 0), 0.08 + k * 0.09, z, 0.028, 0.13, 72)
    }
  }
  // Far lights, out of focus.
  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const far = small ? 60 : 130
  for (let i = 0; i < far; i += 1) {
    const a = rnd()
    const sideZ = rnd() < 0.5 ? -1 : 1
    dot((rnd() - 0.5) * 120, 0.4 + rnd() ** 3 * 6, sideZ * (24 + rnd() * 26), 0.1 + a * a * 0.5, 0.05 + 0.17 * rnd() * (1.2 - a), 120)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('aInfo', new BufferAttribute(new Float32Array(info), 3))
  const dots = new Points(g, new ShaderMaterial({
    vertexShader: dotVertex, fragmentShader: dotFragment, uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
  }))
  dots.frustumCulled = false
  group.add(dots)
  return { group, uniforms, beam }
}
