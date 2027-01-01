// Pure helpers for the scroll story (no DOM, no three).

export const clamp01 = (v) => Math.min(1, Math.max(0, v))

/** Smoothstep from 0 at `a` to 1 at `b`. */
export function ramp(v, a, b) {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

const LOW = [0.29, 0.87, 0.5]
const MODERATE = [0.984, 0.749, 0.141]
const HIGH = [0.973, 0.443, 0.443]

/** Writes the severity colour at story position `q` into a Vector3-like target. */
export function severityColorAt(q, out) {
  const a = ramp(q, 3.1, 3.2)
  const b = ramp(q, 3.3, 3.4)
  const mix = (i) => (LOW[i] * (1 - a) + MODERATE[i] * a) * (1 - b) + HIGH[i] * b
  out.x = mix(0)
  out.y = mix(1)
  out.z = mix(2)
  return out
}

export function severityAt(q) {
  if (q < 3.15) return 'low'
  return q < 3.35 ? 'moderate' : 'high'
}

/**
 * Story position for a scroll offset. `steps` are the sections in order with
 * their document top and height. While section i is pinned the position runs
 * from i to i + 0.5; on the way to the next one it runs on to i + 1.
 */
export function storyPosition(steps, scroll, viewport) {
  if (!steps.length) return 0.5
  let i = 0
  while (i < steps.length - 1 && scroll >= steps[i + 1].top) i += 1
  const { top, height } = steps[i]
  const pin = Math.max(0, height - viewport)
  const into = scroll - top
  if (into <= pin) return i + (pin > 0 ? 0.5 * clamp01(into / pin) : 0.5)
  if (i === steps.length - 1) return i + 0.5
  const gap = steps[i + 1].top - (top + pin)
  return i + 0.5 + 0.5 * clamp01((into - pin) / gap)
}

/** Opacity of step i's text: it leaves before the next one arrives. */
export function copyOpacity(i, q) {
  if (q < i) return ramp(q, i - 0.24, i - 0.02)
  return 1 - ramp(q, i + 0.5, i + 0.72)
}

/** Convex hull of points, counter-clockwise. */
export function hull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (pts.length < 3) return pts
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list) => {
    const out = []
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(pts), ...half(pts.reverse())]
}
