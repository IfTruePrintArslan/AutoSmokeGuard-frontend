import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter } from 'react-router-dom'
import Topbar from '../layout/Topbar'
import uiReducer from '../../features/ui/uiSlice'
import * as api from '../../lib/api'

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return { ...actual, apiGet: vi.fn() }
})

function renderTopbar(path = '/dashboard', analysisState, label) {
  const store = configureStore({
    reducer: analysisState ? { ui: uiReducer, analysis: () => analysisState } : { ui: uiReducer },
  })
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Topbar label={label} />
      </MemoryRouter>
    </Provider>
  )
}

describe('Topbar — breadcrumb title per route', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.apiGet.mockResolvedValue({ results: [] })
  })

  // The breadcrumb's current-page label is the only <b> in the Topbar.
  function breadcrumbText() {
    return document.querySelector('b').textContent
  }

  it.each([
    ['/dashboard', 'Dashboard'],
    ['/upload', 'Upload'],
    ['/analysis', 'Analyses'],
    ['/analysis/abc-123', 'Analysis'],
    ['/reports', 'Reports'],
    ['/history', 'History'],
    ['/settings', 'Settings'],
  ])('shows the right title at %s', (path, title) => {
    renderTopbar(path)
    expect(breadcrumbText()).toBe(title)
  })

  it('reads "Analyses / <filename>" on the detail page once the detail is loaded', () => {
    renderTopbar('/analysis/abc-123', { detail: { byId: { 'abc-123': { media: { filename: 'clip.mp4' } } } } }, 'Analysis')
    expect(breadcrumbText()).toBe('clip.mp4')
    expect(screen.getByRole('link', { name: 'Analyses' })).toHaveAttribute('href', '/analysis')
  })

  it('shows the search placeholder copy that matches what the palette searches (filename only)', () => {
    renderTopbar('/analysis/abc-123')
    expect(screen.getByText('Search analyses by filename…')).toBeInTheDocument()
    expect(screen.queryByText(/Search reports, vehicles/)).not.toBeInTheDocument()
  })

  it('uses the same filename-only placeholder inside the open palette', () => {
    renderTopbar('/analysis/abc-123')
    fireEvent.click(screen.getByRole('button', { name: 'Search analyses by filename…' }))
    expect(screen.getByPlaceholderText('Search analyses by filename…')).toBeInTheDocument()
  })
})

describe('Topbar — command palette focus management (D21)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.apiGet.mockResolvedValue({ results: [] })
  })

  it('has no notification bell (dead control removed, D27)', () => {
    renderTopbar()
    expect(screen.queryByRole('button', { name: /notification/i })).not.toBeInTheDocument()
  })

  it('moves focus into the palette on open, traps Tab, and restores focus to the trigger on close', async () => {
    renderTopbar()

    const openBtn = screen.getByRole('button', { name: 'Search analyses by filename…' })
    openBtn.focus()
    expect(document.activeElement).toBe(openBtn)

    fireEvent.click(openBtn)
    const dialog = await screen.findByRole('dialog', { name: /search analyses/i })
    const searchInput = screen.getByRole('textbox', { name: /search analyses by filename/i })

    // Focus moves to the search input (the palette's first focusable
    // control) on open — not left behind on the trigger under the overlay.
    expect(document.activeElement).toBe(searchInput)

    // Tab containment: with nothing else focusable (no results yet), Tab
    // must not be allowed to escape the dialog to the page behind it.
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(dialog.contains(document.activeElement)).toBe(true)

    // Escape closes it and restores focus to the trigger button.
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: /search analyses/i })).not.toBeInTheDocument()
    expect(document.activeElement).toBe(openBtn)
  })
})

describe('Topbar — command palette search results (B-L4-5, B-L4-8)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function deferred() {
    let resolve
    let reject
    const promise = new Promise((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  // Flush resolved promise continuations inside act so React state updates land.
  async function settle() {
    await act(async () => {})
  }

  function openPalette() {
    fireEvent.click(screen.getByRole('button', { name: 'Search analyses by filename…' }))
    return screen.getByRole('textbox', { name: /search analyses by filename/i })
  }

  function typeQuery(input, value) {
    fireEvent.change(input, { target: { value } })
    act(() => {
      vi.advanceTimersByTime(250)
    })
  }

  const truckRow = { analysis_id: 'a-2', media: { filename: 'truck-night.mp4' }, status: 'completed', overall_severity: null }
  const streetRow = { analysis_id: 'a-1', media: { filename: 'street-tr.jpg' }, status: 'completed', overall_severity: null }

  it('ignores a late response for an earlier query and shows only the latest query results', async () => {
    const slowTr = deferred()
    const fastTruck = deferred()
    api.apiGet.mockImplementation((path) =>
      path.includes('search=tr&') ? slowTr.promise : fastTruck.promise
    )
    renderTopbar()
    const input = openPalette()

    typeQuery(input, 'tr')
    expect(api.apiGet).toHaveBeenCalledTimes(1)
    const firstOptions = api.apiGet.mock.calls[0][1]

    typeQuery(input, 'truck-night')
    expect(api.apiGet).toHaveBeenCalledTimes(2)
    // The superseded request is aborted so it cannot resolve into state.
    expect(firstOptions.signal.aborted).toBe(true)

    await act(async () => {
      fastTruck.resolve({ results: [truckRow] })
    })
    await settle()
    expect(screen.getByText('truck-night.mp4')).toBeInTheDocument()

    // The slow "tr" response arrives last and must be ignored.
    await act(async () => {
      slowTr.resolve({ results: [streetRow] })
    })
    await settle()
    expect(screen.getByText('truck-night.mp4')).toBeInTheDocument()
    expect(screen.queryByText('street-tr.jpg')).not.toBeInTheDocument()
  })

  it('does not show the previous query results while the new query is loading', async () => {
    const second = deferred()
    api.apiGet
      .mockResolvedValueOnce({ results: [streetRow] })
      .mockImplementationOnce(() => second.promise)
    renderTopbar()
    const input = openPalette()

    typeQuery(input, 'tr')
    await settle()
    expect(screen.getByText('street-tr.jpg')).toBeInTheDocument()

    typeQuery(input, 'truck')
    // Old results are cleared and a loading state is shown until the new response.
    expect(screen.queryByText('street-tr.jpg')).not.toBeInTheDocument()
    expect(screen.getByText(/Searching/)).toBeInTheDocument()

    await act(async () => {
      second.resolve({ results: [truckRow] })
    })
    await settle()
    expect(screen.getByText('truck-night.mp4')).toBeInTheDocument()
  })

  it('shows a distinct error line, not "No matches", when the search request fails', async () => {
    api.apiGet.mockRejectedValue(new api.ApiError({ status: 500, detail: 'Server error.' }))
    renderTopbar()
    const input = openPalette()

    typeQuery(input, 'truck')
    await settle()

    expect(screen.getByText('Search failed. Try again.')).toBeInTheDocument()
    expect(screen.queryByText(/No matches/)).not.toBeInTheDocument()
  })

  it('clears the list when the input is emptied and does not bring old rows back on retype', async () => {
    api.apiGet.mockResolvedValue({ results: [truckRow] })
    renderTopbar()
    const input = openPalette()

    typeQuery(input, 'truck')
    await settle()
    expect(screen.getByText('truck-night.mp4')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: '' } })
    expect(screen.queryByText('truck-night.mp4')).not.toBeInTheDocument()
    expect(screen.getByText('Start typing to search analyses by filename.')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 't' } })
    expect(screen.queryByText('truck-night.mp4')).not.toBeInTheDocument()
    expect(screen.queryByText(/No matches/)).not.toBeInTheDocument()
    expect(screen.getByText(/Searching/)).toBeInTheDocument()
  })
})

describe('Topbar — accessible names and landmarks (B-L7-11 / B-L7-13)', () => {
  beforeEach(() => {
    api.apiGet.mockResolvedValue({ results: [] })
  })

  it('gives the icon-only New analysis button an accessible name', () => {
    renderTopbar()
    expect(screen.getByRole('button', { name: 'New analysis' })).toBeInTheDocument()
  })

  it("search button's accessible name contains its visible label (WCAG 2.5.3)", () => {
    renderTopbar()
    // No aria-label override: the visible text is the accessible name.
    const btn = screen.getByRole('button', { name: 'Search analyses by filename…' })
    expect(btn).not.toHaveAttribute('aria-label')
  })

  it('renders the page label as plain text (the page owns the single h1) inside a banner landmark', () => {
    renderTopbar('/history')
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.getByRole('banner')).toHaveTextContent('History')
  })
})

describe('Topbar - shortcut hint, palette rows, focus return (UX-11, UX-12)', () => {
  const realPlatform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
  function setPlatform(v) {
    Object.defineProperty(window.navigator, 'platform', { value: v, configurable: true })
  }
  afterEach(() => {
    if (realPlatform) Object.defineProperty(window.navigator, 'platform', realPlatform)
    else delete window.navigator.platform
  })
  beforeEach(() => {
    vi.clearAllMocks()
    api.apiGet.mockResolvedValue({ results: [] })
  })

  it('shows Ctrl K off Mac', () => {
    setPlatform('Win32')
    renderTopbar()
    expect(document.querySelector('kbd').textContent).toBe('Ctrl K')
  })

  it('shows the Command key on Mac', () => {
    setPlatform('MacIntel')
    renderTopbar()
    expect(document.querySelector('kbd').textContent).toBe('\u2318K')
  })

  it('gives the mobile icon buttons a 44px hit area and the New analysis button a title', () => {
    renderTopbar()
    expect(screen.getByRole('button', { name: 'Open navigation menu' }).className).toMatch(/\bw-11\b/)
    expect(screen.getByRole('button', { name: 'Search' }).className).toMatch(/\bh-11\b/)
    const nu = screen.getByRole('button', { name: 'New analysis' })
    expect(nu).toHaveAttribute('title', 'New analysis')
  })

  it('tells repeated filenames apart with date, short id and status, and shows a real thumbnail when there is a URL', async () => {
    const base = { media: { filename: 'clip.mp4' }, status: 'done', overall_severity: 'low' }
    api.apiGet.mockResolvedValue({
      results: [
        { ...base, analysis_id: 'aaaaaaaa-1111', created_at: '2026-11-27T10:05:00Z', preview_url: '/media/p1.jpg' },
        { ...base, analysis_id: 'bbbbbbbb-2222', created_at: '2026-11-26T08:30:00Z', preview_url: null },
      ],
    })
    renderTopbar()
    fireEvent.click(screen.getByRole('button', { name: 'Search analyses by filename\u2026' }))
    fireEvent.change(screen.getByPlaceholderText('Search analyses by filename\u2026'), { target: { value: 'clip' } })
    const rows = await screen.findAllByText('clip.mp4', {}, { timeout: 2000 })
    expect(rows).toHaveLength(2)
    expect(screen.getByText(/aaaaaaaa/)).toBeInTheDocument()
    expect(screen.getByText(/bbbbbbbb/)).toBeInTheDocument()
    const imgs = document.querySelectorAll('[role="dialog"] img')
    expect(imgs).toHaveLength(1)
    expect(imgs[0].getAttribute('src')).toContain('/media/p1.jpg')
  })

  it('returns focus to the Search trigger after Escape, even when opened with the keyboard shortcut', async () => {
    renderTopbar()
    expect(document.activeElement).toBe(document.body)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
    const input = await screen.findByPlaceholderText('Search analyses by filename\u2026')
    await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
    expect(document.activeElement).toBe(input)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Search analyses by filename\u2026' }))
  })
})
