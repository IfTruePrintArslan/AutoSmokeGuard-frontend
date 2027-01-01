import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import Models from '../Models'
import TrainingData from '../TrainingData'
import { fieldLayout, fieldRects, inFlight, prefixPolygon } from '../fieldMath'
import { createReveals } from '../reveal'
import { afterTip, arrive, groupProgress, outExpo } from '../storyMath'
import { PICTURES, TOTALS, VIDEOS } from '../trainingNumbers'

const COUNTS = [PICTURES.made, TOTALS.realSmoke, PICTURES.clean]
const climbs = (values) => values.every((v, i) => i === 0 || v >= values[i - 1])
const steps = Array.from({ length: 101 }, (_, i) => i / 100)

describe('reveal maths', () => {
  it('eases out from 0 to exactly 1 without overshooting', () => {
    const values = steps.map((t) => outExpo(t))
    expect([values[0], values[100], outExpo(3), outExpo(-1)]).toEqual([0, 1, 1, 0])
    expect(climbs(values)).toBe(true)
  })

  it('brings text in on the way up the screen and keeps it there', () => {
    const at = (share) => arrive(5000, 5000 - share * 900, 900)
    expect([at(1), at(0.9)]).toEqual([0, 0])
    expect(at(0.7)).toBeGreaterThan(0.5)
    expect([at(0.5), at(0), at(-4)]).toEqual([1, 1, 1])
    expect(arrive(5000, 0, 0)).toBe(1) // no screen: nothing may be hidden
  })

  it('lights a stop only once the tip is there', () => {
    expect([afterTip(99, 100, 200), afterTip(300, 100, 200), afterTip(9000, 100, 200, 0.14)]).toEqual([0, 1, 1])
  })

  it('fills the groups one after the other, and all of them by the end', () => {
    expect(groupProgress(0, COUNTS)).toEqual([0, 0, 0])
    expect(groupProgress(1, COUNTS)).toEqual([1, 1, 1])
    for (const t of steps) {
      const [made, smoke, clean] = groupProgress(t, COUNTS)
      if (smoke > 0) expect(made).toBe(1)
      if (clean > 0) expect(smoke).toBe(1)
    }
  })

  it('never has more squares in place than have set off', () => {
    const settled = steps.map((g) => inFlight(2725, g, 0.3).settled)
    expect([settled[0], settled[100]]).toEqual([0, 2725])
    expect(climbs(settled)).toBe(true)
    steps.forEach((g) => { const f = inFlight(2725, g, 0.3); expect(f.started).toBeGreaterThanOrEqual(f.settled) })
  })

  it.each([350, 1296])('cuts out exactly the squares that are in place at %i px', (width) => {
    const layout = fieldLayout(TOTALS.pictures, width, 243)
    const area = (points) => Math.abs(points.reduce((sum, [x, y], i) => {
      const [u, v] = points[(i + 1) % points.length]
      return sum + x * v - u * y
    }, 0)) / 2
    for (const n of [0, 1, 80, 591, 3316, 19683]) {
      const squares = fieldRects(0, n, layout).reduce((sum, r) => sum + r.width * r.height, 0)
      expect(area(prefixPolygon(n, layout))).toBe(squares)
    }
  })
})

describe('the sections on scroll', () => {
  // Every element of interest sits at a fixed place; each stop is 200 px apart.
  const PLACE = { stop: 3000 }
  let root
  beforeEach(() => {
    window.scrollY = 0
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      const stop = this.closest('[data-stop]')
      const i = stop ? [...document.querySelectorAll('[data-stop]')].indexOf(stop) : -1
      return { top: (i >= 0 ? PLACE.stop + i * 200 : 1000) - window.scrollY, height: 100, width: 0, left: 0 }
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    root = render(<div><TrainingData /><Models /></div>).container
  })
  afterEach(() => { vi.restoreAllMocks() })

  const lit = () => [...root.querySelectorAll('[data-stop]')].map((el) => Number(el.style.getPropertyValue('--lit')))
  const open = () => { const r = createReveals(root); r.measure(0, 800); return r }

  it('hides nothing by itself', () => {
    createReveals(root)
    expect(root.querySelectorAll('[style*="opacity"], [style*="--lit"], [style*="clip-path"]')).toHaveLength(0)
  })

  it('lights the stops in order, and takes them back on the way up', () => {
    const reveals = open()
    reveals.update(0)
    expect(lit().every((v) => v === 0)).toBe(true)
    reveals.update(3000 + 2 * 200 - 800 * 0.72 + 1)
    expect(lit().slice(0, 3).every((v) => v > 0)).toBe(true)
    expect(lit().slice(3).every((v) => v === 0)).toBe(true)
    reveals.update(0)
    expect(lit().every((v) => v === 0)).toBe(true)
  })

  it('is complete after a jump past it', () => {
    const reveals = open()
    reveals.update(0)
    reveals.update(20000)
    expect(lit().every((v) => v === 1)).toBe(true)
    root.querySelectorAll('[data-in], [data-with]').forEach((el) => expect(Number(el.style.opacity)).toBe(1))
    root.querySelectorAll('[data-filled]').forEach((el) => expect(el.style.clipPath).toBe('none'))
  })

  it('leaves no trace when it is switched off', () => {
    const reveals = open()
    reveals.update(0)
    reveals.complete()
    root.querySelectorAll('[data-in], [data-with], [data-stop], [data-filled]').forEach((el) => expect(el.getAttribute('style') || '').toBe(''))
  })

  it('keeps every number in the text from the start', () => {
    open().update(0)
    for (const n of ['591', '2,725', '16,367', '19,683', String(VIDEOS.smoky), '516']) expect(root).toHaveTextContent(n)
  })
})
