import { describe, expect, it } from 'vitest'
import { copyOpacity, hull, ramp, severityAt, storyPosition } from '../storyMath'
import { poseAt } from '../scene/camera'

const V = 1000
// hero (one screen), two pinned steps, a long stretch of page, the close
const STEPS = [
  { top: 0, height: 1000 },
  { top: 1000, height: 2000 },
  { top: 3000, height: 2000 },
  { top: 9000, height: 1100 },
]

describe('storyPosition', () => {
  it('starts at the hero and holds a step while it is pinned', () => {
    expect(storyPosition(STEPS, 0, V)).toBe(0.5)
    expect(storyPosition(STEPS, 1000, V)).toBe(1)
    expect(storyPosition(STEPS, 1500, V)).toBe(1.25)
    expect(storyPosition(STEPS, 2000, V)).toBe(1.5)
  })

  it('never jumps and never runs backwards while scrolling down', () => {
    let previous = storyPosition(STEPS, 0, V)
    for (let y = 5; y <= 9100; y += 5) {
      const q = storyPosition(STEPS, y, V)
      expect(q).toBeGreaterThanOrEqual(previous)
      expect(q - previous).toBeLessThan(0.03)
      previous = q
    }
    expect(previous).toBe(3.5)
  })

  it('copes with a page that has not been laid out', () => {
    expect(storyPosition([], 0, V)).toBe(0.5)
    expect(Number.isFinite(storyPosition([{ top: 0, height: 0 }, { top: 0, height: 0 }], 0, 0))).toBe(true)
  })
})

describe('copyOpacity', () => {
  it('never shows two steps at once', () => {
    for (let q = 0.5; q <= 6.5; q += 0.01) {
      const visible = [0, 1, 2, 3, 4, 5, 6].filter((i) => copyOpacity(i, q) > 0.01)
      expect(visible.length).toBeLessThanOrEqual(1)
    }
  })

  it('shows every step in full while it is pinned', () => {
    for (let i = 0; i < 7; i += 1) expect(copyOpacity(i, i + 0.25)).toBe(1)
  })
})

describe('the camera path', () => {
  it.each([[true, 1.6], [false, 0.46]])('is continuous (wide: %s)', (wide, aspect) => {
    let previous = poseAt(0.5, { wide, aspect })
    for (let q = 0.505; q <= 6.5; q += 0.005) {
      const pose = poseAt(q, { wide, aspect })
      expect(Math.abs(pose.az - previous.az)).toBeLessThan(0.03)
      expect(Math.abs(pose.dist - previous.dist)).toBeLessThan(0.35)
      expect(Math.abs(pose.shiftX - previous.shiftX)).toBeLessThan(0.01)
      previous = pose
    }
  })
})

describe('helpers', () => {
  it('ramps between 0 and 1', () => {
    expect([ramp(0, 1, 2), ramp(1.5, 1, 2), ramp(3, 1, 2)]).toEqual([0, 0.5, 1])
  })

  it('steps severity up through the three levels', () => {
    expect([severityAt(2), severityAt(3.25), severityAt(3.45)]).toEqual(['low', 'moderate', 'high'])
  })

  it('wraps points in their hull', () => {
    expect(hull([[0, 0], [2, 0], [2, 2], [0, 2], [1, 1]])).toHaveLength(4)
  })
})
