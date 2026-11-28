import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter } from 'react-router-dom'
import Sidebar from '../layout/Sidebar'
import authReducer from '../../features/auth/authSlice'
import uiReducer from '../../features/ui/uiSlice'
import analysisReducer from '../../features/analysis/analysisSlice'

// Minimal `window.matchMedia` mock so `useMediaQuery` can read/report a
// given viewport-width bucket without a real browser layout engine. Only
// the `(max-width: 768px)` query used by Sidebar needs to resolve here.
function mockMatchMedia(matchesFor) {
  const listeners = new Set()
  window.matchMedia = (query) => ({
    query,
    matches: matchesFor(query),
    media: query,
    addEventListener: (_, cb) => listeners.add(cb),
    removeEventListener: (_, cb) => listeners.delete(cb),
    addListener: (cb) => listeners.add(cb),
    removeListener: (cb) => listeners.delete(cb),
  })
}

function renderSidebar({ mobileNavOpen = false, sidebarCollapsed = false } = {}) {
  const store = configureStore({
    reducer: { auth: authReducer, ui: uiReducer, analysis: analysisReducer },
    preloadedState: {
      ui: { mobileNavOpen, sidebarCollapsed, toasts: [] },
    },
  })
  const utils = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <Sidebar />
      </MemoryRouter>
    </Provider>
  )
  return { ...utils, store }
}

describe('Sidebar — footer promo', () => {
  afterEach(() => {
    delete window.matchMedia
  })

  it('does not render the fake "Model v2.4 available" promo card', () => {
    mockMatchMedia(() => false)
    const { container } = renderSidebar()

    expect(container.textContent).not.toMatch(/Model v2\.4 available/)
    expect(container.textContent).not.toMatch(/Improved smoke segmentation/)
  })
})

describe('Sidebar — off-canvas drawer tab order (D26)', () => {
  afterEach(() => {
    delete window.matchMedia
  })

  it('makes the closed drawer inert and aria-hidden on a narrow (drawer-mode) viewport', () => {
    mockMatchMedia(() => true) // simulate <769px
    const { container } = renderSidebar({ mobileNavOpen: false })

    const aside = container.querySelector('aside')
    expect(aside).toHaveAttribute('aria-hidden', 'true')
    // jsdom doesn't reflect the `inert` IDL property, but it does reflect
    // the content attribute React renders it as — assert on that directly.
    expect(aside.hasAttribute('inert')).toBe(true)

    // Its links must not be reachable via Tab while hidden off-screen.
    const signOut = aside.querySelector('button[aria-label="Sign out"]')
    expect(signOut).not.toBeNull()
    expect(signOut.closest('[inert]')).not.toBeNull()
  })

  it('is interactive (not inert) once the drawer is opened, still on a narrow viewport', () => {
    mockMatchMedia(() => true) // simulate <769px
    const { container } = renderSidebar({ mobileNavOpen: true })

    const aside = container.querySelector('aside')
    expect(aside.hasAttribute('inert')).toBe(false)
    expect(aside).not.toHaveAttribute('aria-hidden', 'true')
  })

  it('never inerts the always-visible desktop rail, even though mobileNavOpen defaults to false', () => {
    mockMatchMedia(() => false) // simulate >=769px desktop
    const { container } = renderSidebar({ mobileNavOpen: false })

    const aside = container.querySelector('aside')
    expect(aside.hasAttribute('inert')).toBe(false)
    expect(aside).not.toHaveAttribute('aria-hidden', 'true')
  })
})

describe('Sidebar — drawer modal behaviour (B-L7-1)', () => {
  afterEach(() => {
    delete window.matchMedia
    document.body.style.overflow = ''
  })

  it('locks body scroll while the drawer is open and releases on close', () => {
    mockMatchMedia(() => true)
    const { store } = renderSidebar({ mobileNavOpen: true })
    expect(document.body.style.overflow).toBe('hidden')
    act(() => {
      store.dispatch({ type: 'ui/closeMobileNav' })
    })
    expect(document.body.style.overflow).toBe('')
  })

  it('does not lock body scroll on the desktop rail', () => {
    mockMatchMedia(() => false)
    renderSidebar({ mobileNavOpen: true })
    expect(document.body.style.overflow).toBe('')
  })

  it('moves focus into the drawer when it opens', () => {
    mockMatchMedia(() => true)
    const { container } = renderSidebar({ mobileNavOpen: true })
    expect(container.querySelector('aside').contains(document.activeElement)).toBe(true)
  })

  it('closes on Escape', () => {
    mockMatchMedia(() => true)
    const { store } = renderSidebar({ mobileNavOpen: true })
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(store.getState().ui.mobileNavOpen).toBe(false)
  })
})

describe('Sidebar — closes when crossing to desktop (B-L7-6)', () => {
  afterEach(() => {
    delete window.matchMedia
  })

  it('resets mobileNavOpen when the viewport is >=769px', () => {
    mockMatchMedia(() => false)
    const { store } = renderSidebar({ mobileNavOpen: true })
    expect(store.getState().ui.mobileNavOpen).toBe(false)
  })
})

describe('Sidebar — collapse persistence (B-L7-7)', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    delete window.matchMedia
    localStorage.clear()
  })

  it('writes the collapsed state to localStorage when toggled', () => {
    mockMatchMedia(() => false)
    renderSidebar()
    act(() => {
      screen.getByRole('button', { name: 'Collapse sidebar' }).click()
    })
    expect(localStorage.getItem('asg.sidebarCollapsed')).toBe('1')
  })

  it('uiSlice initial state reads the persisted value', async () => {
    localStorage.setItem('asg.sidebarCollapsed', '1')
    const { loadCollapsed } = await import('../../features/ui/uiSlice')
    expect(loadCollapsed()).toBe(true)
    localStorage.removeItem('asg.sidebarCollapsed')
    expect(loadCollapsed()).toBe(false)
  })
})

describe('Sidebar — nav landmarks are labelled (B-L7-13)', () => {
  afterEach(() => {
    delete window.matchMedia
  })

  it('gives each <nav> a distinct accessible name', () => {
    mockMatchMedia(() => false)
    const { container } = renderSidebar()
    const navs = [...container.querySelectorAll('nav')]
    const names = navs.map((n) => n.getAttribute('aria-label'))
    expect(names.every(Boolean)).toBe(true)
    expect(new Set(names).size).toBe(navs.length)
  })
})

describe('Sidebar - collapsed rail and touch targets (UX-11, UX-14)', () => {
  afterEach(() => {
    delete window.matchMedia
  })

  it('keeps the brand mark visible in the collapsed desktop rail', () => {
    mockMatchMedia(() => false)
    const { container } = renderSidebar({ sidebarCollapsed: true })
    const mark = container.querySelector('[data-testid="brand-mark"]')
    expect(mark).not.toBeNull()
    expect(mark.className).not.toMatch(/min-\[769px\]:hidden/)
  })

  it('gives Sign out a 44px hit area on mobile', () => {
    mockMatchMedia(() => true)
    const { container } = renderSidebar({ mobileNavOpen: true })
    const btn = container.querySelector('button[aria-label="Sign out"]')
    expect(btn.className).toMatch(/\bw-11\b/)
    expect(btn.className).toMatch(/\bh-11\b/)
  })

  it('only renders hover tooltips for nav links while the rail is collapsed', () => {
    mockMatchMedia(() => false)
    const { container, unmount } = renderSidebar({ sidebarCollapsed: false })
    const link = container.querySelector('a[href="/dashboard"]')
    expect(link.querySelector('[role="tooltip"]').className).toMatch(/hidden/)
    unmount()
    const r2 = renderSidebar({ sidebarCollapsed: true })
    const link2 = r2.container.querySelector('a[href="/dashboard"]')
    expect(link2.querySelector('[role="tooltip"]').className).toMatch(/min-\[769px\]:block/)
  })
})
