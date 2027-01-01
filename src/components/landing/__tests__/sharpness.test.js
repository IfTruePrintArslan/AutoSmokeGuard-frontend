import { describe, expect, it } from 'vitest'
import { createQuality, frameRatio, pageRatio } from '../sharpness'

describe('pixel ratio', () => {
  it('draws the picture frame at the full ratio of a 2x screen', () => {
    for (const [width, height] of [[779, 742], [693, 674], [1039, 922]]) expect(frameRatio({ dpr: 2, width, height })).toBe(2)
    expect(frameRatio({ dpr: 1, width: 779, height: 742 })).toBe(1)
  })

  it('keeps the pixel count of very large areas bounded', () => {
    const page = { dpr: 2, width: 2560, height: 1440 }
    expect(pageRatio(page) ** 2 * page.width * page.height).toBeLessThanOrEqual(5.2e6 * 1.16)
    expect(frameRatio({ dpr: 2, width: 2000, height: 1300 })).toBeLessThan(2)
  })

  it('never makes a 2x screen look blurred, and lets a 1x screen go lower', () => {
    const window = { width: 1440, height: 900, quality: 0.66 }
    expect(pageRatio({ ...window, dpr: 2, quality: 1 })).toBe(2)
    expect(pageRatio({ ...window, dpr: 2 })).toBeGreaterThanOrEqual(1.25)
    expect(pageRatio({ ...window, dpr: 2, width: 1920, height: 1080 })).toBe(1.25)
    expect(pageRatio({ ...window, dpr: 1 })).toBeCloseTo(0.66)
  })

  it('leaves phones at the ratio they had', () => {
    expect(pageRatio({ dpr: 3, width: 390, height: 844, small: true })).toBe(1.5)
  })
})

describe('quality', () => {
  // Runs frames of `ms` for `seconds` and lists every quality it passed through.
  const run = (quality, ms, seconds) => {
    const seen = [quality.value]
    for (let t = 0; t < seconds * 1000; t += ms) {
      const next = quality.next(ms)
      if (next !== seen.at(-1)) seen.push(next)
    }
    return seen
  }

  it('goes down while frames are slow and comes back after a calm spell', () => {
    const quality = createQuality()
    expect(run(quality, 40, 5)).toEqual([1, 0.83, 0.66])
    expect(run(quality, 16.7, 3)).toEqual([0.66])
    expect(run(quality, 16.7, 10)).toEqual([0.66, 0.83, 1])
  })

  it('ignores a few slow frames and the pause of a hidden tab', () => {
    const quality = createQuality()
    for (let i = 0; i < 600; i += 1) quality.next(i % 10 ? 16.7 : 40)
    quality.next(60000)
    expect(quality.value).toBe(1)
  })

  it('tries less and less often when the higher level is too much', () => {
    const quality = createQuality()
    run(quality, 40, 5)
    const rises = []
    let t = 0
    let before = quality.value
    while (t < 180000) {
      const ms = before > 0.7 ? 30 : 16.7 // only the lowest level is fast enough
      const next = quality.next(ms)
      t += ms
      if (next > before) rises.push(t)
      before = next
    }
    const gaps = rises.slice(1).map((at, i) => at - rises[i])
    expect(rises.length).toBeLessThanOrEqual(6)
    gaps.slice(1).forEach((gap, i) => expect(gap).toBeGreaterThan(gaps[i]))
  })

  it('can start one level down and climb', () => {
    const quality = createQuality({ careful: true })
    expect(run(quality, 16.7, 6)).toEqual([0.83, 1])
  })
})
