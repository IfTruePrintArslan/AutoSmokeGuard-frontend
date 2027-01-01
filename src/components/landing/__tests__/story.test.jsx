import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter } from 'react-router-dom'
import LandingPage from '../../../pages/LandingPage'
import authReducer from '../../../features/auth/authSlice'

// Frames only run when a test asks for them, so nothing here depends on timing.
let queue
let now
function runFrames(count) {
  for (let i = 0; i < count; i += 1) {
    const due = queue
    queue = new Map()
    now += 16
    due.forEach((callback) => callback(now))
  }
}

const SCREEN = 768
let layout // null: no layout at all, as in jsdom or a hidden window

beforeEach(() => {
  queue = new Map()
  now = 1000
  let id = 0
  layout = null
  window.scrollY = 0
  vi.stubGlobal('requestAnimationFrame', (callback) => { id += 1; queue.set(id, callback); return id })
  vi.stubGlobal('cancelAnimationFrame', (handle) => queue.delete(handle))
  vi.stubGlobal('matchMedia', (query) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }))
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
    const i = [...document.querySelectorAll('[data-step]')].indexOf(this)
    const top = layout && i >= 0 ? i * 2 * SCREEN - window.scrollY : 0
    return { top, left: 0, width: 0, height: layout && i >= 0 ? (i ? 2 : 1) * SCREEN : 0 }
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.scrollY = 0
})

function open() {
  const store = configureStore({ reducer: { auth: authReducer } })
  return render(<Provider store={store}><MemoryRouter><LandingPage /></MemoryRouter></Provider>)
}

const hero = () => screen.getByRole('heading', { level: 1, hidden: true }).closest('[data-copy]')
function expectHero() {
  expect(hero()).toBeVisible()
  expect(hero().style.opacity || '1').toMatch(/^1(\.0+)?$/)
  // By role: a link inside hidden text would not be found.
  const names = screen.getAllByRole('link').filter((a) => hero().contains(a)).map((a) => a.textContent)
  expect(names).toEqual(['Log in', 'Create account'])
}

function scrollTo(y) {
  window.scrollY = y
  runFrames(3)
}

describe('landing page text without a usable layout', () => {
  it('keeps the hero, its links and every step visible', () => {
    open()
    for (let i = 0; i < 5; i += 1) {
      runFrames(1)
      expectHero()
    }
    document.querySelectorAll('[data-copy]').forEach((el) => expect(el).toBeVisible())
  })

  it('hides nothing at a restored scroll position either', () => {
    window.scrollY = 5000
    open()
    runFrames(3)
    expectHero()
  })

  it('shows everything again when the layout goes away', () => {
    layout = true
    open()
    scrollTo(2.5 * SCREEN)
    expect(hero()).not.toBeVisible()
    layout = null
    window.dispatchEvent(new Event('resize'))
    runFrames(2)
    expectHero()
  })

  it('picks the layout up as soon as the window is shown', () => {
    open()
    runFrames(2)
    layout = true
    document.dispatchEvent(new Event('visibilitychange'))
    scrollTo(2.5 * SCREEN)
    expect(hero()).not.toBeVisible()
  })
})

describe('landing page text with a layout', () => {
  it('shows the hero at the top, one step at a time below, and the hero again on return', () => {
    layout = true
    open()
    runFrames(3)
    expectHero()
    scrollTo(2.5 * SCREEN)
    const visible = [...document.querySelectorAll('[data-step] [data-copy]')].filter((el) => el.style.visibility !== 'hidden')
    expect(visible).toHaveLength(1)
    expect(visible[0]).toHaveTextContent('First, find the vehicle.')
    scrollTo(0)
    expectHero()
  })
})
