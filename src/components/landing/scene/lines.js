// Lines with a width in CSS pixels. WebGL's own lines are always one canvas
// pixel wide, which is thin and faint on a high-density screen.
import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Vector2 } from 'three'

/** One set of uniforms for all lines: the drawn area in CSS pixels, its ratio and the width. */
export const lineUniforms = () => ({
  uArea: { value: new Vector2(1, 1) }, uRatio: { value: 1 }, uWidth: { value: 0.8 },
})

/** `positions`: x, y, z for both ends of each line; `levels`: one number per end. */
export function lineGeometry(positions, levels) {
  const ends = new Float32Array(positions)
  const geometry = new InstancedBufferGeometry()
  // x: which end, y: which side
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  const count = ends.length / 6
  const from = new Float32Array(count * 4)
  const to = new Float32Array(count * 4)
  for (let i = 0; i < count; i += 1) {
    for (let k = 0; k < 3; k += 1) {
      from[i * 4 + k] = ends[i * 6 + k]
      to[i * 4 + k] = ends[i * 6 + 3 + k]
    }
    from[i * 4 + 3] = levels ? levels[i * 2] : 1
    to[i * 4 + 3] = levels ? levels[i * 2 + 1] : 1
  }
  geometry.setAttribute('aFrom', new InstancedBufferAttribute(from, 4))
  geometry.setAttribute('aTo', new InstancedBufferAttribute(to, 4))
  geometry.instanceCount = count
  return geometry
}

// placeLine() sets gl_Position and returns the point on the line, its level in w.
export const LINE_VERTEX = /* glsl */ `
  attribute vec4 aFrom; attribute vec4 aTo;
  uniform vec2 uArea; uniform float uRatio; uniform float uWidth;
  varying float vSide;
  vec4 placeLine() {
    mat4 m = projectionMatrix * modelViewMatrix;
    vec4 a = m * vec4(aFrom.xyz, 1.0);
    vec4 b = m * vec4(aTo.xyz, 1.0);
    vec2 along = (b.xy / b.w - a.xy / a.w) * uArea;
    vec2 across = vec2(-along.y, along.x) / max(length(along), 0.0001);
    float halfWidth = 0.5 * uWidth + 0.5 / uRatio; // and half a pixel to fade out
    vSide = position.y * halfWidth;
    gl_Position = mix(a, b, position.x);
    gl_Position.xy += across * vSide * 2.0 / uArea * gl_Position.w;
    if (min(a.w, b.w) < 0.1) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // behind the camera
    return mix(aFrom, aTo, position.x);
  }`

export const LINE_FRAGMENT = /* glsl */ `
  uniform float uRatio; uniform float uWidth;
  varying float vSide;
  float lineCover() { return clamp((0.5 * uWidth - abs(vSide)) * uRatio + 0.5, 0.0, 1.0); }`
