// Whole-app wiring for /history: the real app store (every slice), the auth
// bootstrap main.jsx runs, ProtectedRoute, AppLayout (whose Sidebar fires its
// own /api/history sync request), the lazy route and StrictMode. The
// page-level tests in HistoryPage.test.jsx mount the page alone with only the
// history reducer, so they cannot see the page and the rest of the app
// starving each other of the History page's own request.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { StrictMode, useEffect } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter, useLocation } from 'react-router-dom'

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }))

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return { ...actual, apiGet }
})

const USER = { user_id: 'u1', email: 'u1@test.local', full_name: 'Test User', role: 'user' }
const TOTAL = 32 // 4 pages of 10

function row(page) {
  return {
    analysis_id: `a-p${page}`,
    media: { media_id: `m-p${page}`, filename: `clip-page-${page}.mp4`, media_type: 'video', url: '/media/x.mp4' },
    status: 'done',
    progress: 100,
    created_at: '2026-11-27T10:00:00Z',
    total_vehicles: 3,
    total_smoke: 1,
    avg_confidence: 0.9,
    overall_severity: 'high',
    severity_counts: { low: 0, moderate: 0, high: 1 },
    preview_url: null,
    report: null,
  }
}

// The History page's own requests (the Sidebar's sync always asks for 50).
const pageRequests = () =>
  apiGet.mock.calls.map(([p]) => p).filter((p) => p.startsWith('/api/history') && !p.includes('page_size=50'))

// The app's current ?query, as the router sees it.
const current = { search: '' }
// ApiError from the same (freshly re-imported) api module the app uses, so the
// slice's `instanceof ApiError` holds after vi.resetModules().
let ApiError
function LocationProbe() {
  const { search } = useLocation()
  useEffect(() => {
    current.search = search
  }, [search])
  return null
}

async function renderAppAt(url) {
  // Like a fresh page load: the auth slice reads storage at import time.
  vi.resetModules()
  localStorage.setItem('asg_auth', JSON.stringify({ access: 'a', refresh: 'r', user: USER }))
  ;({ ApiError } = await import('../../lib/api'))
  const { default: store } = await import('../../app/store')
  const { bootstrap } = await import('../../features/auth/authSlice')
  const { default: App } = await import('../../App')
  store.dispatch(bootstrap())
  render(
    <StrictMode>
      <Provider store={store}>
        <MemoryRouter initialEntries={[url]}>
          <App />
          <LocationProbe />
        </MemoryRouter>
      </Provider>
    </StrictMode>
  )
  return store
}

describe('History page inside the full app', () => {
  beforeEach(() => {
    apiGet.mockReset()
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-300)
    apiGet.mockImplementation(async (path) => {
      if (path === '/api/me') return USER
      const q = new URLSearchParams(path.split('?')[1] || '')
      const size = Number(q.get('page_size') || 10)
      const page = Number(q.get('page') || 1)
      const pages = Math.ceil(TOTAL / size)
      if (page > pages) throw new ApiError({ status: 404, code: 'not_found', detail: 'Invalid page.' })
      return { count: TOTAL, page, pages, page_size: size, results: [row(page)] }
    })
    return () => vi.restoreAllMocks()
  })

  it('/history fetches page 1 and renders its rows', async () => {
    await renderAppAt('/history')
    expect(await screen.findByText('clip-page-1.mp4', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(pageRequests()).toEqual(['/api/history?page=1&page_size=10&ordering=-created_at'])
  })

  it('/history?page=2 fetches page 2 and keeps it in the URL', async () => {
    await renderAppAt('/history?page=2')
    expect(await screen.findByText('clip-page-2.mp4', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(pageRequests()).toEqual(['/api/history?page=2&page_size=10&ordering=-created_at'])
    expect(current.search).toBe('?page=2')
  })

  it('/history?date_from=… sends the date with tz_offset and renders rows', async () => {
    await renderAppAt('/history?date_from=2026-11-27')
    expect(await screen.findByText('clip-page-1.mp4', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(pageRequests()).toEqual([
      '/api/history?page=1&page_size=10&date_from=2026-11-27&ordering=-created_at&tz_offset=300',
    ])
    expect(current.search).toBe('?date_from=2026-11-27')
  })

  it('/history?page=500 clamps to the last page once and renders it', async () => {
    const store = await renderAppAt('/history?page=500&page_size=10')
    expect(await screen.findByText('clip-page-4.mp4', {}, { timeout: 3000 })).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 100))
    expect(pageRequests()).toEqual([
      '/api/history?page=500&page_size=10&ordering=-created_at',
      '/api/history?page=1&page_size=10&ordering=-created_at',
      '/api/history?page=4&page_size=10&ordering=-created_at',
    ])
    expect(store.getState().history.page).toBe(4)
    await waitFor(() => expect(current.search).toBe('?page=4'))
  })
})
