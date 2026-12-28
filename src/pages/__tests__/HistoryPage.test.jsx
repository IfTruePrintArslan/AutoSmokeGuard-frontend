import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter, useLocation } from 'react-router-dom'
import HistoryPage from '../HistoryPage'
import { shouldShowOwner, ownerDisplayName } from '../../lib/plates'
import authReducer from '../../features/auth/authSlice'
import historyReducer, { setPage, setFilter } from '../../features/history/historySlice'
import * as api from '../../lib/api'

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiDelete: vi.fn(),
    apiDownload: vi.fn(),
  }
})

function renderHistoryPage(initialEntry = '/history', preloadedState) {
  const store = configureStore({ reducer: { history: historyReducer }, preloadedState })
  const utils = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <HistoryPage />
      </MemoryRouter>
    </Provider>
  )
  return { store, ...utils }
}


function mockNarrow() {
  window.matchMedia = vi.fn().mockImplementation((q) => ({
    matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {},
  }))
}

const paginatedRow = {
  analysis_id: 'a1',
  media: { media_id: 'm1', filename: 'clip.mp4', media_type: 'video', url: '/media/x.mp4' },
  status: 'done',
  progress: 100,
  created_at: '2026-01-01T00:00:00Z',
  start_time: '2026-01-01T00:00:00Z',
  end_time: '2026-01-01T00:05:00Z',
  duration_seconds: 8.4,
  total_vehicles: 3,
  total_smoke: 1,
  avg_confidence: 0.9,
  overall_severity: 'high',
  severity_counts: { low: 0, moderate: 0, high: 1 },
  preview_url: null,
  report: null,
}

describe('HistoryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders rows from a mocked paginated response', async () => {
    api.apiGet.mockResolvedValueOnce({
      count: 1,
      page: 1,
      pages: 1,
      page_size: 10,
      results: [paginatedRow],
    })

    renderHistoryPage()

    expect(await screen.findByText('clip.mp4')).toBeInTheDocument()
    expect(screen.getByText('High')).toBeInTheDocument()
  })

  it('labels the count column "Vehicle detections" (not "Vehicles") and explains it via a tooltip', async () => {
    api.apiGet.mockResolvedValueOnce({
      count: 1,
      page: 1,
      pages: 1,
      page_size: 10,
      results: [paginatedRow],
    })

    renderHistoryPage()

    expect(await screen.findByText('Vehicle detections')).toBeInTheDocument()
    expect(screen.queryByText('Vehicles', { selector: 'th' })).not.toBeInTheDocument()

    const tooltipTrigger = screen.getByRole('button', { name: /what does "vehicle detections" mean/i })
    expect(tooltipTrigger).toHaveAttribute('aria-describedby')
    const tooltipId = tooltipTrigger.getAttribute('aria-describedby')
    expect(document.getElementById(tooltipId)).toHaveTextContent(/detections across sampled frames, not unique vehicles/i)
  })

  it('wraps the table in a focusable, labelled scroll region (B-L7-4)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [paginatedRow] })
    renderHistoryPage()
    await screen.findByText('clip.mp4')
    const region = screen.getByRole('region', { name: /analysis history table/i })
    expect(region).toHaveAttribute('tabindex', '0')
    expect(region).toContainElement(screen.getByRole('table'))
  })

  it('gives the action column a screen-reader-only header (no empty th)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [paginatedRow] })
    renderHistoryPage()
    await screen.findByRole('table')
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument()
    screen.getAllByRole('columnheader').forEach((th) => expect(th.textContent.trim()).not.toBe(''))
  })

  it('refetches the page once when a thumbnail fails, picking up a freshly signed URL', async () => {
    // Thumbnail URLs are signed and expire (backend common/media_signing.py);
    // a table left open past `exp` holds <img>s the server answers with 403.
    const STALE = '/media/analyses/a1/preview.jpg?exp=100&sig=old'
    const FRESH = '/media/analyses/a1/preview.jpg?exp=200&sig=new'
    const page = (preview_url) => ({
      count: 1, page: 1, pages: 1, page_size: 10, results: [{ ...paginatedRow, preview_url }],
    })
    api.apiGet.mockResolvedValueOnce(page(STALE)).mockResolvedValue(page(FRESH))

    const { container } = renderHistoryPage()
    await screen.findByText('clip.mp4')
    const thumb = () => container.querySelector('img.thumb')
    // The signed query string must reach the <img> untouched.
    expect(thumb().getAttribute('src')).toMatch(/\?exp=100&sig=old$/)
    await act(async () => {})
    const before = api.apiGet.mock.calls.length

    fireEvent.error(thumb())
    await waitFor(() => expect(thumb().getAttribute('src')).toMatch(/sig=new$/))
    expect(api.apiGet.mock.calls.length).toBe(before + 1)

    // The fresh URL gets one try of its own, then the page stops asking.
    fireEvent.error(thumb())
    await waitFor(() => expect(api.apiGet.mock.calls.length).toBe(before + 2))
    fireEvent.error(thumb())
    await act(async () => {})
    expect(api.apiGet.mock.calls.length).toBe(before + 2)
  })

  it('shows the empty state when count is 0', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 0, page: 1, pages: 1, page_size: 10, results: [] })

    renderHistoryPage()

    expect(await screen.findByText(/no analyses yet/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /upload media/i })).toBeInTheDocument()
  })

  it('hydrates filters, page, and page size from the URL on mount (D30)', async () => {
    // The only pre-existing filter test mounted at plain `/history` — the
    // URL-hydration effect (`didHydrateRef`) never actually ran under that,
    // so a regression there would not have been caught. Hydrating three
    // separate pieces of state (filters, page, pageSize) can trigger more
    // than one fetch as each lands, so every call gets a resolved value.
    api.apiGet.mockResolvedValue({ count: 0, page: 2, pages: 3, page_size: 5, results: [] })

    renderHistoryPage('/history?search=traffic&severity=high&page=2&page_size=5')

    await waitFor(() => expect(api.apiGet).toHaveBeenCalled())
    const [calledPath] = api.apiGet.mock.calls[api.apiGet.mock.calls.length - 1]
    expect(calledPath).toContain('search=traffic')
    expect(calledPath).toContain('severity=high')
    expect(calledPath).toContain('page=2')
    expect(calledPath).toContain('page_size=5')

    // The search box must reflect the hydrated value too — proof this came
    // from the URL, not just the (empty) default filter state.
    expect(screen.getByLabelText('Search')).toHaveValue('traffic')
  })

  it('sends tz_offset with date filters but never writes it to the page URL', async () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-300)
    api.apiGet.mockResolvedValue({ count: 0, page: 1, pages: 1, page_size: 10, results: [] })
    let search = ''
    function Probe() {
      search = useLocation().search
      return null
    }
    const store = configureStore({ reducer: { history: historyReducer } })
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/history?date_from=2026-03-01']}>
          <HistoryPage />
          <Probe />
        </MemoryRouter>
      </Provider>
    )
    await waitFor(() => expect(api.apiGet).toHaveBeenCalled())
    const [calledPath] = api.apiGet.mock.calls[api.apiGet.mock.calls.length - 1]
    expect(calledPath).toContain('date_from=2026-03-01')
    expect(calledPath).toContain('tz_offset=300')
    expect(search).toContain('date_from=2026-03-01')
    expect(search).not.toContain('tz_offset')
    vi.restoreAllMocks()
  })

  it('refetches when a filter (debounced search) changes', async () => {
    api.apiGet.mockResolvedValue({ count: 1, page: 1, pages: 1, page_size: 10, results: [paginatedRow] })
    const user = userEvent.setup()

    renderHistoryPage()

    await waitFor(() => expect(api.apiGet).toHaveBeenCalledTimes(1))

    await user.type(screen.getByLabelText('Search'), 'traffic')

    await waitFor(() => expect(api.apiGet).toHaveBeenCalledTimes(2), { timeout: 2000 })
    expect(api.apiGet.mock.calls[1][0]).toContain('search=traffic')
  })

  it('clamps to the last known-good page when the current page goes out of range (D13)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 2, page_size: 10, results: [paginatedRow] })

    const { store } = renderHistoryPage()
    await screen.findByText('clip.mp4')

    // The only row on page 2 was just deleted elsewhere — the server now
    // 404s that page (DRF's `NotFound` for an out-of-range page).
    api.apiGet.mockRejectedValueOnce(
      new api.ApiError({ status: 404, code: 'not_found', detail: 'Invalid page.' })
    )
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [paginatedRow] })

    store.dispatch(setPage(2))

    // Clamped back to the last known-good page automatically...
    await waitFor(() => expect(store.getState().history.page).toBe(1))
    // ...the row set recovers...
    expect(await screen.findByText('clip.mp4')).toBeInTheDocument()
    // ...and the red ErrorState never flashes for what is a clamp, not a
    // real failure.
    expect(screen.queryByText(/failed to load history/i)).not.toBeInTheDocument()
  })

  it('keeps the page number when the URL has both page and page_size (B-L4-1)', async () => {
    api.apiGet.mockResolvedValue({ count: 40, page: 2, pages: 4, page_size: 10, results: [paginatedRow] })

    const { store } = renderHistoryPage('/history?page=2&page_size=10')

    await screen.findByText('clip.mp4')
    expect(store.getState().history.page).toBe(2)
    // One request, already hydrated — never one made with default state.
    expect(api.apiGet).toHaveBeenCalledTimes(1)
    expect(api.apiGet.mock.calls[0][0]).toContain('page=2')
  })

  it('shows the API validation message and hides stale rows on a 400 (B-L4-3)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [paginatedRow] })
    const { store } = renderHistoryPage()
    await screen.findByText('clip.mp4')

    api.apiGet.mockRejectedValueOnce(
      new api.ApiError({
        status: 400,
        detail: 'Validation failed.',
        errors: { severity: ['Select a valid choice. foo is not one of the available choices.'] },
      })
    )
    store.dispatch(setFilter({ key: 'severity', value: 'foo' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Validation failed.')
    expect(alert).toHaveTextContent(/Severity: Select a valid choice/)
    expect(screen.queryByText('clip.mp4')).not.toBeInTheDocument()
  })

  it('shows a retryable error and hides stale rows on a 500 (B-L4-3)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [paginatedRow] })
    const { store } = renderHistoryPage()
    await screen.findByText('clip.mp4')

    api.apiGet.mockRejectedValueOnce(new api.ApiError({ status: 500, detail: 'Server exploded.' }))
    store.dispatch(setFilter({ key: 'severity', value: 'high' }))

    expect(await screen.findByText('Server exploded.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
    expect(screen.queryByText('clip.mp4')).not.toBeInTheDocument()
  })

  it('shows a validation message and sends no request when From is after To (B-L4-10)', async () => {
    api.apiGet.mockResolvedValue({ count: 0, page: 1, pages: 1, page_size: 10, results: [] })
    renderHistoryPage('/history?date_from=2026-05-02&date_to=2026-05-01')

    expect(await screen.findByRole('alert')).toHaveTextContent(/"From" date must be on or before/i)
    expect(api.apiGet).not.toHaveBeenCalled()
  })

  it('shows status and dashes for unfinished runs, "None" for clean done runs (B-L4-9, B-L4-11)', async () => {
    api.apiGet.mockResolvedValueOnce({
      count: 3, page: 1, pages: 1, page_size: 10,
      results: [
        { ...paginatedRow, analysis_id: 'f1', status: 'failed', total_vehicles: 0, total_smoke: 0, avg_confidence: 0, overall_severity: null, media: { ...paginatedRow.media, filename: 'bad.mp4' } },
        { ...paginatedRow, analysis_id: 'r1', status: 'running', overall_severity: null, media: { ...paginatedRow.media, filename: 'live.mp4' } },
        { ...paginatedRow, analysis_id: 'c1', status: 'done', total_smoke: 0, overall_severity: 'none', media: { ...paginatedRow.media, filename: 'clean.mp4' } },
      ],
    })
    renderHistoryPage()
    await screen.findByText('bad.mp4')

    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument()
    expect(screen.getByText('Failed')).toBeInTheDocument()
    expect(screen.getByText('Running')).toBeInTheDocument()
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(screen.getByText('None')).toBeInTheDocument()
    const failedRow = screen.getByText('bad.mp4').closest('tr')
    expect(failedRow).not.toHaveTextContent('0.00')
    expect(failedRow).not.toHaveTextContent('Unknown')
  })

  it('cancelled rows show the Cancelled pill and dashes, and the filter offers Cancelled', async () => {
    api.apiGet.mockResolvedValue({
      count: 1, page: 1, pages: 1, page_size: 10,
      results: [
        { ...paginatedRow, analysis_id: 'x1', status: 'cancelled', total_vehicles: 0, total_smoke: 0, avg_confidence: 0, overall_severity: null, media: { ...paginatedRow.media, filename: 'stopped.mp4' } },
      ],
    })
    renderHistoryPage('/history?status=cancelled')
    await screen.findByText('stopped.mp4')

    expect(api.apiGet.mock.calls[0][0]).toContain('status=cancelled')
    expect(screen.getByRole('combobox', { name: /filter by status/i })).toHaveTextContent('Cancelled')
    const row = screen.getByText('stopped.mp4').closest('tr')
    expect(row).toHaveTextContent('Cancelled')
    expect(row).not.toHaveTextContent('0.00')
    expect(row).not.toHaveTextContent('Unknown')
    expect(row).not.toHaveTextContent('None')
  })

  it('sends severity=none from the URL and offers a None option', async () => {
    api.apiGet.mockResolvedValue({ count: 0, page: 1, pages: 1, page_size: 10, results: [] })
    renderHistoryPage('/history?severity=none')

    await waitFor(() => expect(api.apiGet).toHaveBeenCalled())
    expect(api.apiGet.mock.calls[0][0]).toContain('severity=none')
    expect(screen.getByRole('combobox', { name: /filter by severity/i })).toHaveTextContent('None')
  })

  it.each([
    ['vehicle', 'Vehicle (type unknown)'],
    ['unidentified', 'Vehicle not identified'],
  ])('sends vehicle_type=%s from the URL and offers a "%s" option', async (value, label) => {
    api.apiGet.mockResolvedValue({ count: 0, page: 1, pages: 1, page_size: 10, results: [] })
    renderHistoryPage(`/history?vehicle_type=${value}`)

    await waitFor(() => expect(api.apiGet).toHaveBeenCalled())
    expect(api.apiGet.mock.calls[0][0]).toContain(`vehicle_type=${value}`)
    expect(screen.getByRole('combobox', { name: /filter by vehicle type/i })).toHaveTextContent(label)
  })

  it('deep link to an out-of-range page clamps to the last page with no request storm (B-RB-1)', async () => {
    api.apiGet.mockImplementation(async (path) => {
      const q = new URLSearchParams(path.split('?')[1])
      const pg = Number(q.get('page') || 1)
      if (pg > 4) throw new api.ApiError({ status: 404, code: 'not_found', detail: 'Invalid page.' })
      return { count: 32, page: pg, pages: 4, page_size: 10, results: [paginatedRow] }
    })
    const { store } = renderHistoryPage('/history?page=40&page_size=10')

    await screen.findByText('clip.mp4')
    await new Promise((r) => setTimeout(r, 100))
    expect(store.getState().history.page).toBe(4)
    expect(api.apiGet).toHaveBeenCalledTimes(3)
  })

  it('opens the analysis when the row is clicked, but not when an inner button is (UX-33)', async () => {
    api.apiGet.mockResolvedValue({
      count: 1, page: 1, pages: 1, page_size: 10,
      results: [{ ...paginatedRow, report: { report_id: 'r1' } }],
    })
    function Where() { return <div data-testid="where">{useLocation().pathname}</div> }
    const store = configureStore({ reducer: { history: historyReducer } })
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/history']}>
          <HistoryPage />
          <Where />
        </MemoryRouter>
      </Provider>
    )
    const cell = (await screen.findByText('Done')).closest('td')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'PDF' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/history')
    await user.click(cell)
    expect(screen.getByTestId('where')).toHaveTextContent('/analysis/a1')
  })

  it('has a real link in the Source cell for keyboard users (UX-33)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [paginatedRow] })
    renderHistoryPage()
    expect(await screen.findByRole('link', { name: 'clip.mp4' })).toHaveAttribute('href', '/analysis/a1')
  })

  it('empty history with no filters shows one empty state and no filter bar (UX-33)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 0, page: 1, pages: 1, page_size: 10, results: [] })
    renderHistoryPage()
    expect(await screen.findByText('No analyses yet')).toBeInTheDocument()
    expect(screen.queryByLabelText('Search')).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('empty results with filters keep the bar and offer one Clear filters (UX-33)', async () => {
    api.apiGet.mockResolvedValue({ count: 0, page: 1, pages: 1, page_size: 10, results: [] })
    renderHistoryPage('/history?severity=high')
    expect(await screen.findByText('No analyses match these filters')).toBeInTheDocument()
    expect(screen.getByLabelText('Search')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Clear filters' })).toHaveLength(1)
  })

  it('lays the filter bar out on a grid and darkens the date pickers (UX-32)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [paginatedRow] })
    renderHistoryPage()
    await screen.findByText('clip.mp4')
    const bar = screen.getByLabelText('Search').closest('.card')
    expect(bar.className).toMatch(/grid-cols-2/)
    expect(screen.getByLabelText('From').className).toMatch(/color-scheme:dark/)
  })

  it('keeps dates on one line and the Actions column pinned (UX-31)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [paginatedRow] })
    renderHistoryPage()
    await screen.findByText('clip.mp4')
    const dateCell = screen.getByText(/Jan 1, 2026|1 Jan 2026|01\/01\/2026/).closest('td')
    expect(dateCell.className).toMatch(/whitespace-nowrap/)
    expect(screen.getByRole('region', { name: /analysis history table/i }).className).toMatch(/td:last-child\]:sticky/)
  })

  describe('below sm (stacked cards)', () => {
    afterEach(() => { delete window.matchMedia })

    it('refetches once when a card thumbnail fails (signed link expired)', async () => {
      mockNarrow()
      const page = (u) => ({ count: 1, page: 1, pages: 1, page_size: 10, results: [{ ...paginatedRow, preview_url: u }] })
      api.apiGet.mockResolvedValueOnce(page('/media/p.jpg?exp=1&sig=old')).mockResolvedValue(page('/media/p.jpg?exp=2&sig=new'))
      const { container } = renderHistoryPage()
      await screen.findByText('clip.mp4')
      await act(async () => {})
      const before = api.apiGet.mock.calls.length
      fireEvent.error(container.querySelector('img.thumb'))
      await waitFor(() => expect(container.querySelector('img.thumb').getAttribute('src')).toMatch(/sig=new$/))
      expect(api.apiGet.mock.calls.length).toBe(before + 1)
    })

    it('renders cards with actions and no table, and the card opens the analysis', async () => {
      mockNarrow()
      api.apiGet.mockResolvedValue({
        count: 1, page: 1, pages: 1, page_size: 10,
        results: [{ ...paginatedRow, report: { report_id: 'r1' } }],
      })
      function Where() { return <div data-testid="where">{useLocation().pathname}</div> }
      const store = configureStore({ reducer: { history: historyReducer } })
      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={['/history']}>
            <HistoryPage />
            <Where />
          </MemoryRouter>
        </Provider>
      )
      const link = await screen.findByRole('link', { name: 'clip.mp4' })
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(screen.getByText('Done')).toBeInTheDocument()
      expect(screen.getByText('High')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: 'PDF' }))
      expect(screen.getByTestId('where')).toHaveTextContent('/history')
      await user.click(link.closest('li'))
      expect(screen.getByTestId('where')).toHaveTextContent('/analysis/a1')
    })
  })
})

describe('HistoryPage plates and owner', () => {
  beforeEach(() => vi.clearAllMocks())

  const authState = (full_name = 'Sam Officer') => ({
    user: { user_id: 1, email: 's@x.com', full_name, role: 'user' }, access: 'a', refresh: 'r',
    status: 'idle', error: null, fieldErrors: {}, bootstrapped: true,
  })
  const renderWithAuth = (full_name) => {
    const store = configureStore({
      reducer: { history: historyReducer, auth: authReducer },
      preloadedState: { auth: authState(full_name) },
    })
    return render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/history']}><HistoryPage /></MemoryRouter>
      </Provider>
    )
  }
  const rows = (owner) => ({
    count: 1, page: 1, pages: 1, page_size: 10,
    results: [{
      ...paginatedRow, owner,
      plates: [
        { display: 'LEA-1234', status: 'read', source: 'auto' },
        { display: 'XYZ-77', status: 'uncertain', source: 'auto' },
        { display: 'ABC-1', status: 'read', source: 'officer' },
      ],
    }],
  })

  it('shows each plate with a distinct status chip', async () => {
    api.apiGet.mockResolvedValueOnce(rows('Sam Officer'))
    renderWithAuth('Sam Officer')
    expect(await screen.findByText('LEA-1234')).toBeInTheDocument()
    expect(screen.getByText('XYZ-77')).toBeInTheDocument()
    expect(screen.getByText('Read')).toBeInTheDocument()
    expect(screen.getByText('Check')).toBeInTheDocument()
    expect(screen.getByText('Corrected')).toBeInTheDocument()
  })

  it('hides the Owner column when every row belongs to the current user', async () => {
    api.apiGet.mockResolvedValueOnce(rows('Sam Officer'))
    renderWithAuth('Sam Officer')
    await screen.findByText('LEA-1234')
    expect(screen.queryByRole('columnheader', { name: 'Owner' })).not.toBeInTheDocument()
  })

  it('shows the Owner column when a row has a different owner', async () => {
    api.apiGet.mockResolvedValueOnce(rows('Other Person'))
    renderWithAuth('Sam Officer')
    expect(await screen.findByRole('columnheader', { name: 'Owner' })).toBeInTheDocument()
    expect(screen.getByText('Other Person')).toBeInTheDocument()
  })

  it('a deep link keeps its page after the debounce (plate and search)', async () => {
    api.apiGet.mockResolvedValue({ count: 30, page: 2, pages: 3, page_size: 10, results: [paginatedRow] })
    const store = configureStore({ reducer: { history: historyReducer, auth: authReducer }, preloadedState: { auth: authState() } })
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/history?plate=lea&search=clip&page=2']}><HistoryPage /></MemoryRouter>
      </Provider>
    )
    await screen.findByText('clip.mp4')
    await new Promise((r) => setTimeout(r, 450))
    expect(store.getState().history.page).toBe(2)
    expect(store.getState().history.filters.plate).toBe('lea')
    expect(screen.getByLabelText('Plate')).toHaveValue('lea')
  })

  it('Clear filters empties the Plate input', async () => {
    api.apiGet.mockResolvedValue(rows('Sam Officer'))
    renderWithAuth('Sam Officer')
    await screen.findByText('LEA-1234')
    const plateBox = screen.getByLabelText('Plate')
    await userEvent.type(plateBox, 'lea')
    await userEvent.click(await screen.findByRole('button', { name: 'Clear filters' }))
    expect(plateBox).toHaveValue('')
  })

  it('searching by plate sends the plate param', async () => {
    api.apiGet.mockResolvedValue(rows('Sam Officer'))
    renderWithAuth('Sam Officer')
    await screen.findByText('LEA-1234')
    await userEvent.type(screen.getByLabelText('Plate'), 'lea')
    await waitFor(() => {
      const paths = api.apiGet.mock.calls.map((c) => c[0])
      expect(paths.some((p) => p.includes('plate=lea'))).toBe(true)
    })
  })
})

describe('owner comparison', () => {
  it('uses full name, falling back to email when the name is blank', () => {
    expect(ownerDisplayName({ full_name: 'Sam Officer', email: 's@x.com' })).toBe('Sam Officer')
    expect(ownerDisplayName({ full_name: '  ', email: 's@x.com' })).toBe('s@x.com')
    expect(ownerDisplayName(null)).toBe('')
  })
  it('hides Owner for my own rows, including a user with a blank full name', () => {
    expect(shouldShowOwner([{ owner: 's@x.com' }], { full_name: '', email: 's@x.com' })).toBe(false)
    expect(shouldShowOwner([{ owner: 'Sam Officer' }], { full_name: 'Sam Officer', email: 's@x.com' })).toBe(false)
  })
  it('shows Owner when another user owns a row', () => {
    expect(shouldShowOwner([{ owner: 's@x.com' }, { owner: 'Alex Admin' }], { full_name: '', email: 's@x.com' })).toBe(true)
    expect(shouldShowOwner([{ owner: '' }], { full_name: 'A', email: 'a@x.com' })).toBe(false)
  })
})
