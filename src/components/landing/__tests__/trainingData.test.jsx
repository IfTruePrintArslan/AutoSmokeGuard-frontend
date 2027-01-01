import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter } from 'react-router-dom'
import LandingPage from '../../../pages/LandingPage'
import authReducer from '../../../features/auth/authSlice'
import { fieldLayout, fieldRects } from '../fieldMath'
import { journeyLook } from '../storyMath'
import { count, PICTURES, TEST_CLIPS, TOTALS, VIDEOS } from '../trainingNumbers'

describe('training numbers', () => {
  it('add up to the totals in the source', () => {
    expect(TOTALS).toMatchObject({ pictures: 19683, real: 19092, realSmoke: 2725, smoky: 3316, videos: 823, testClips: 407 })
    expect(PICTURES.made + TOTALS.realSmoke + PICTURES.clean).toBe(TOTALS.pictures)
    expect(VIDEOS.smoky + VIDEOS.clean).toBe(TOTALS.videos)
    expect(TEST_CLIPS.smoky + TEST_CLIPS.clean).toBe(TOTALS.testClips)
  })

  it('give percentages that match the counts', () => {
    expect([TOTALS.realShare, TOTALS.madeShare]).toEqual([97, 3])
    expect([TOTALS.smokyRealShare, TOTALS.smokyMadeShare]).toEqual([82, 18])
    expect(TOTALS.realShare).toBe(Math.round((TOTALS.real / TOTALS.pictures) * 100))
  })
})

describe('field of squares', () => {
  it.each([320, 350, 599, 600, 921, 1215, 1296, 1728])('draws exactly one square per picture at %i px', (width) => {
    const layout = fieldLayout(TOTALS.pictures, width, 243)
    const groups = [PICTURES.made, TOTALS.realSmoke, PICTURES.clean]
    let from = 0
    for (const size of groups) {
      const rects = fieldRects(from, from + size, layout)
      const squares = rects.reduce((sum, r) => sum + (r.width * r.height) / layout.cell ** 2, 0)
      expect(squares).toBe(size)
      rects.forEach((r) => {
        expect(r.x + r.width).toBeLessThanOrEqual(layout.width)
        expect(r.y + r.height).toBeLessThanOrEqual(layout.height)
      })
      from += size
    }
    expect(layout.width).toBeLessThanOrEqual(width)
  })
})

describe('the making of a picture in 3D', () => {
  it('shows the photo, the smoke alone, both, and then the label', () => {
    expect(journeyLook(0.3)).toMatchObject({ photo: 1, smoke: 0, studio: 0, label: 0 })
    expect(journeyLook(1.4)).toMatchObject({ photo: 0, smoke: 1, studio: 1, label: 0, flow: 1 })
    expect(journeyLook(2.4)).toMatchObject({ photo: 1, smoke: 1, studio: 0, lit: 1, label: 0, flow: 0 })
    expect(journeyLook(3.4)).toMatchObject({ photo: 1, smoke: 1, studio: 0, label: 1, flow: 0 })
  })
})

describe('training data on the landing page', () => {
  const SCREEN = 768
  const TITLES = ['Start with a real photo.', 'Make the smoke.', 'Put them together.', 'Mark the smoke, exactly.']
  let queue
  let now
  const runFrames = (n) => {
    for (let i = 0; i < n; i += 1) {
      const due = queue
      queue = new Map()
      now += 16
      due.forEach((callback) => callback(now))
    }
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    queue = new Map()
    now = 1000
    let id = 0
    window.scrollY = 0
    window.innerHeight = SCREEN
    vi.stubGlobal('requestAnimationFrame', (callback) => { id += 1; queue.set(id, callback); return id })
    vi.stubGlobal('cancelAnimationFrame', (handle) => queue.delete(handle))
    // Every step is two screens tall; the journey starts at twenty screens.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      const part = [...document.querySelectorAll('[data-journey-step]')].indexOf(this)
      if (part >= 0) return { top: (20 + part * 2) * SCREEN - window.scrollY, left: 0, width: 0, height: 2 * SCREEN }
      const i = [...document.querySelectorAll('[data-step]')].indexOf(this)
      const top = (i === 6 ? 40 : i * 2) * SCREEN
      return i < 0 ? { top: 0, left: 0, width: 0, height: 0 } : { top: top - window.scrollY, left: 0, width: 0, height: 2 * SCREEN }
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    window.scrollY = 0
  })

  const open = (reduced = false) => {
    vi.stubGlobal('matchMedia', (query) => ({ matches: reduced && query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }))
    const store = configureStore({ reducer: { auth: authReducer } })
    return render(<Provider store={store}><MemoryRouter><LandingPage /></MemoryRouter></Provider>)
  }
  const copies = () => [...document.querySelectorAll('[data-journey-step] [data-copy]')]
  const shown = () => copies().filter((el) => el.style.visibility !== 'hidden').map((el) => el.querySelector('h3').textContent)
  const stage = () => document.querySelector('[data-stage]')

  it('comes after the results and before the accuracy, and the menu links to it', () => {
    open()
    const ids = [...document.querySelectorAll('main > section[id]')].map((el) => el.id)
    expect(ids.slice(-4)).toEqual(['result', 'data', 'models', 'accuracy'])
    const link = within(screen.getByRole('navigation')).getByRole('link', { name: 'Training data' })
    expect(document.querySelector(link.getAttribute('href'))).toBe(document.getElementById('data'))
  })

  it('says the numbers in words as well as in the pictures', () => {
    open()
    const pictures = screen.getByRole('img', { name: /one per training picture/ })
    for (const n of [TOTALS.pictures, PICTURES.made, TOTALS.realSmoke, PICTURES.clean]) {
      expect(pictures.getAttribute('aria-label')).toContain(count(n))
    }
    expect(screen.getByRole('img', { name: /one per training video/ })).toBeInTheDocument()
    expect(document.getElementById('data')).toHaveTextContent('never on a video')
  })

  it('shows one step at a time, in both directions, inside the frame', () => {
    open()
    ;[0, 1, 2, 3, 2, 1, 0].forEach((i) => {
      window.scrollY = (20 + i * 2 + 0.5) * SCREEN
      runFrames(3)
      expect(shown()).toEqual([TITLES[i]])
      expect(stage().dataset.frame).toBe('true')
    })
    window.scrollY = 30 * SCREEN
    runFrames(3)
    expect(stage().dataset.frame).toBe('false')
    expect(stage().style.transform).toBe('')
  })

  it('shows every step when the 3D scene is not available', async () => {
    open()
    window.scrollY = 22.5 * SCREEN
    runFrames(3)
    await vi.advanceTimersByTimeAsync(100)
    expect(stage().dataset.stage).toBe('static')
    runFrames(3)
    expect(shown()).toEqual(TITLES)
    expect(stage().dataset.frame).toBe('false')
  })

  it('shows every step with reduced motion', () => {
    open(true)
    window.scrollY = 22.5 * SCREEN
    window.dispatchEvent(new Event('scroll'))
    runFrames(3)
    expect(shown()).toEqual(TITLES)
    copies().forEach((el) => expect(el).toBeVisible())
  })
})
