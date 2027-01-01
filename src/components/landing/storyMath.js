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

// Computer-made smoke, here and as --made in landing.css.
export const MADE = [0.541, 0.722, 1]

/** Writes the severity colour at story position `q` into a Vector3-like target. */
export function severityColorAt(q, out) {
  const a = ramp(q, 3.13, 3.17)
  const b = ramp(q, 3.33, 3.37)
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
 * False until the page has a real layout: a hidden window, a page that is not
 * laid out yet or a browser without layout reports zeros.
 */
export function isMeasured(steps, viewport) {
  return steps.length > 0 && Number.isFinite(viewport) && viewport > 0 && steps.every(({ top, height }, i) => (
    Number.isFinite(top) && Number.isFinite(height) && height > 0 && (i === 0 || top > steps[i - 1].top)
  ))
}

/**
 * Story position for a scroll offset. `steps` are the sections in order with
 * their document top and height. While section i is pinned the position runs
 * from i to i + 0.5; on the way to the next one it runs on to i + 1.
 * The top of the page is always the hero, and so is a page without a layout.
 */
export function storyPosition(steps, scroll, viewport) {
  if (!(scroll > 0) || !isMeasured(steps, viewport)) return 0.5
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

/**
 * What the 3D scene shows while a synthetic picture is made. `j` is a story
 * position over the four steps: photo, smoke on its own, both together, label.
 */
export function journeyLook(j) {
  return {
    photo: Math.max(1 - ramp(j, 0.5, 0.76), ramp(j, 1.66, 2)),
    studio: ramp(j, 0.62, 0.9) * (1 - ramp(j, 1.56, 1.84)),
    smoke: ramp(j, 0.66, 0.72),
    // How far along its path the smoke has got. It stays short enough to fit
    // the picture with its whole outline.
    grown: 0.74 * clamp01((j - 0.68) / 0.62),
    lit: ramp(j, 1.7, 2.05),
    label: ramp(j, 2.72, 3.04),
    // Time runs while the smoke is simulated and stands still in the photo.
    flow: ramp(j, 0.5, 0.66) * (1 - ramp(j, 1.6, 2)),
  }
}

/** Opacity of step i's text: it leaves before the next one arrives. */
export function copyOpacity(i, q) {
  if (q < i) return ramp(q, i - 0.24, i - 0.02)
  return 1 - ramp(q, i + 0.5, i + 0.64)
}

/** Exponential ease-out that really ends at 1. */
export const outExpo = (t, k = 6) => (1 - 2 ** (-k * clamp01(t))) / (1 - 2 ** -k)

/**
 * How far something has come in, 0 to 1: it starts when `y` (its place on the
 * page) is `from` of a screen below the top, and is done at `to`. Anything
 * above that is done too, so a jump down the page never leaves a gap.
 */
export function arrive(y, scroll, viewport, from = 0.9, to = 0.52) {
  const t = (from * viewport - (y - scroll)) / ((from - to) * viewport)
  return Number.isFinite(t) ? outExpo(t, 5) : 1
}

/**
 * Splits 0 to 1 over the groups of a field, one after the other, and returns
 * how far each one is. Larger groups take longer, but far from in proportion:
 * the small one is the point of the picture.
 */
export function groupProgress(t, counts, gap = 0.04) {
  const weights = counts.map((n) => n ** 0.35)
  const room = 1 - gap * (counts.length - 1)
  const sum = weights.reduce((a, b) => a + b, 0)
  let start = 0
  return weights.map((w) => {
    const length = (w / sum) * room
    const g = t >= 1 ? 1 : clamp01((t - start) / length)
    start += length + gap
    return g
  })
}

/** Like `arrive` for the rows on a line: 0 until the tip is there, 1 `reach` further on. */
export const afterTip = (tip, y, reach, delay = 0) => outExpo((tip - y) / reach - delay, 5)
