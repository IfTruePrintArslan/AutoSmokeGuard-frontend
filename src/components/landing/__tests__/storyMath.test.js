import { describe, expect, it } from 'vitest'
import { copyOpacity, isMeasured, ramp, severityAt, severityColorAt, storyPosition } from '../storyMath'
import { poseAt } from '../scene/camera'
import { closedPath, createOutline, topAt } from '../scene/outline'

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

  const flat = STEPS.map(() => ({ top: 0, height: 0 }))
  it.each([
    ['no sections', [], V],
    ['sections without a size', flat, V],
    ['sections without a position', STEPS.map((s) => ({ ...s, top: 0 })), V],
    ['a window without a height', STEPS, 0],
    ['values that are not numbers', STEPS.map((s) => ({ ...s, top: NaN })), V],
  ])('stays at the hero with %s', (_, steps, viewport) => {
    expect(isMeasured(steps, viewport)).toBe(false)
    for (const scroll of [0, 500, 9000]) expect(storyPosition(steps, scroll, viewport)).toBe(0.5)
  })

  it('shows the hero in full at the top, whatever was measured', () => {
    for (const steps of [STEPS, flat, STEPS.map((s) => ({ ...s, top: s.top - 4000 }))]) {
      for (const scroll of [0, -80, NaN]) expect(copyOpacity(0, storyPosition(steps, scroll, V))).toBe(1)
    }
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

  it('shows the colour of the severity it names', () => {
    const c = {}
    severityColorAt(3.1, c)
    expect(c.y).toBeCloseTo(0.87)
    severityColorAt(3.25, c)
    expect(c.z).toBeCloseTo(0.141)
    severityColorAt(3.4, c)
    expect(c.y).toBeCloseTo(0.443)
  })
})

describe('the smoke outline', () => {
  const circles = Array.from({ length: 40 }, (_, i) => ({ x: 100 + i * 10, y: 300 - i * 2, r: 15 + i * 1.5, a: 1 - i / 60 }))

  it('follows the smoke and stays closed', () => {
    const points = createOutline().trace(circles, 1)
    for (const [x, y] of points) {
      expect(x).toBeGreaterThan(80)
      expect(x).toBeLessThan(570)
      expect(y).toBeGreaterThan(130)
      expect(y).toBeLessThan(330)
    }
    expect(closedPath(points)).toMatch(/^M[\d. -]+Q.*Z$/)
  })

  it('finds its upper edge, also for a tag beside it', () => {
    const square = [[10, 10], [110, 10], [110, 90], [10, 90]]
    expect(topAt(square, 50)).toEqual([50, 10])
    expect(topAt(square, -40)).toEqual([22, 10])
  })

  it('moves calmly and gives nothing for no smoke', () => {
    const outline = createOutline()
    const before = outline.trace(circles, 1).map((p) => [...p])
    const after = outline.trace(circles.map((c) => ({ ...c, r: c.r * 1.4 })), 0.04)
    const moved = after.map((p, i) => Math.hypot(p[0] - before[i][0], p[1] - before[i][1]))
    expect(Math.max(...moved)).toBeLessThan(30)
    expect(outline.trace([], 1)).toBeNull()
  })
})
