import { describe, it, expect } from 'vitest'
import { summarizeDetectionSeries, sparseWindow, niceAxis, MIN_TREND_DAYS } from '../dashboardTrend'

function day(label, detections, high = 0) {
  return { date: label, label, detections, high }
}

describe('summarizeDetectionSeries', () => {
  it('flags a brand-new account whose entire history landed on a single day as sparse', () => {
    // A zero-filled 30-day window with real activity on only the last day —
    // exactly the "flat line + one hairline spike" shape from the defect.
    const series = [
      ...Array.from({ length: 29 }, (_, i) => day(`day-${i}`, 0)),
      day('today', 6, 2),
    ]

    const summary = summarizeDetectionSeries(series)

    expect(summary.isEmpty).toBe(false)
    expect(summary.isSparse).toBe(true)
    expect(summary.activeDays).toHaveLength(1)
    expect(summary.totalDetections).toBe(6)
  })

  it('is not sparse once at least MIN_TREND_DAYS days have real activity', () => {
    const series = Array.from({ length: MIN_TREND_DAYS }, (_, i) => day(`day-${i}`, i + 1))

    const summary = summarizeDetectionSeries(series)

    expect(summary.isEmpty).toBe(false)
    expect(summary.isSparse).toBe(false)
  })

  it('treats an all-zero (or empty) series as empty, not sparse', () => {
    const allZero = Array.from({ length: 14 }, (_, i) => day(`day-${i}`, 0))
    expect(summarizeDetectionSeries(allZero)).toMatchObject({ isEmpty: true, isSparse: false, activeDays: [] })
    expect(summarizeDetectionSeries([])).toMatchObject({ isEmpty: true, isSparse: false })
    expect(summarizeDetectionSeries(undefined)).toMatchObject({ isEmpty: true, isSparse: false })
  })

  it('is stable regardless of how many total days are in the window, only how many have activity', () => {
    // 2 active days out of a 3-day window is exactly as sparse as 2 active
    // days out of a 90-day window.
    const shortWindow = summarizeDetectionSeries([day('a', 1), day('b', 2), day('c', 0)])
    const longWindow = summarizeDetectionSeries([
      day('a', 1),
      day('b', 2),
      ...Array.from({ length: 88 }, (_, i) => day(`pad-${i}`, 0)),
    ])
    expect(shortWindow.isSparse).toBe(true)
    expect(longWindow.isSparse).toBe(true)
  })
})

describe('sparseWindow', () => {
  const mk = (n, idx) => Array.from({ length: n }, (_, i) => day(`d${i}`, i === idx ? 5 : 0))

  it('narrows a zero-filled 30-day series to a window around the active day', () => {
    const w = sparseWindow(mk(30, 29))
    expect(w.length).toBeLessThanOrEqual(7)
    expect(w.some((d) => d.detections > 0)).toBe(true)
    expect(w[w.length - 1].label).toBe('d29')
  })

  it('centres the window when the active day is mid-series', () => {
    expect(sparseWindow(mk(30, 15)).map((d) => d.label)).toEqual(['d12', 'd13', 'd14', 'd15', 'd16', 'd17', 'd18'])
  })

  it('returns a one-point series unchanged', () => {
    expect(sparseWindow(mk(1, 0))).toHaveLength(1)
  })

  it('tolerates non-arrays', () => {
    expect(sparseWindow('x')).toEqual([])
  })
})

describe('niceAxis', () => {
  it('rounds a raw max up to round ticks', () => {
    expect(niceAxis(163013)).toMatchObject({ ticks: [0, 50000, 100000, 150000, 200000], max: 200000 })
  })
  it('handles small and empty series', () => {
    expect(niceAxis(0)).toMatchObject({ ticks: [0, 1], max: 1 })
    expect(niceAxis(7).max).toBeGreaterThanOrEqual(7)
    expect(niceAxis(100).ticks).toEqual([0, 50, 100])
  })
})
