import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter } from 'react-router-dom'
import ReportsPage from '../ReportsPage'
import uiReducer from '../../features/ui/uiSlice'
import * as api from '../../lib/api'

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiDownload: vi.fn(),
  }
})

function renderReportsPage() {
  const store = configureStore({ reducer: { ui: uiReducer } })
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/reports']}>
        <ReportsPage />
      </MemoryRouter>
    </Provider>
  )
}

// G16 — GET /api/reports rows now carry a slim nested `analysis` (filename,
// severity, vehicle/smoke totals) instead of the bare ReportObj the page
// used to render '—' placeholders for.
const reportRow = {
  report_id: 'r1',
  analysis_id: 'a1',
  generated_at: '2026-01-01T00:05:00Z',
  page_count: 4,
  file_size_bytes: 284113,
  download_url: '/api/download-report/r1',
  analysis: {
    analysis_id: 'a1',
    overall_severity: 'moderate',
    total_vehicles: 7,
    total_smoke: 3,
    media: { media_id: 'm1', filename: 'smoking-truck.mp4', media_type: 'video' },
  },
}

describe('ReportsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders the source filename and overall severity from the nested analysis', async () => {
    api.apiGet.mockResolvedValueOnce({
      count: 1, page: 1, pages: 1, page_size: 10, results: [reportRow],
    })

    renderReportsPage()

    expect(await screen.findByText('smoking-truck.mp4')).toBeInTheDocument()
    // "moderate" maps to the "Moderate" label via SeverityBadge/sevLabel.
    expect(screen.getByText('Moderate')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /view analysis/i })).toHaveAttribute('href', '/analysis/a1')
  })

  it('wraps the table in a focusable, labelled scroll region (B-L7-4)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [reportRow] })
    renderReportsPage()
    await screen.findByText('smoking-truck.mp4')
    const region = screen.getByRole('region', { name: /reports table/i })
    expect(region).toHaveAttribute('tabindex', '0')
    expect(region).toContainElement(screen.getByRole('table'))
  })

  it('gives the action column a screen-reader-only header (no empty th)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [reportRow] })
    renderReportsPage()
    await screen.findByText('smoking-truck.mp4')
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument()
    screen.getAllByRole('columnheader').forEach((th) => expect(th.textContent.trim()).not.toBe(''))
  })

  it('shows the SeverityBadge "Unknown" fallback when overall_severity is null', async () => {
    const noSeverityRow = {
      ...reportRow,
      report_id: 'r2',
      analysis: { ...reportRow.analysis, overall_severity: null },
    }
    api.apiGet.mockResolvedValueOnce({
      count: 1, page: 1, pages: 1, page_size: 10, results: [noSeverityRow],
    })

    renderReportsPage()

    expect(await screen.findByText('smoking-truck.mp4')).toBeInTheDocument()
    expect(screen.getByText('Unknown')).toBeInTheDocument()
  })

  it('does not throw when a report has no nested analysis (deleted/orphaned report)', async () => {
    const orphanedRow = { ...reportRow, report_id: 'r3', analysis_id: null, analysis: null }
    api.apiGet.mockResolvedValueOnce({
      count: 1, page: 1, pages: 1, page_size: 10, results: [orphanedRow],
    })

    renderReportsPage()

    expect(await screen.findByText('#r3')).toBeInTheDocument()
    expect(screen.getByText('Unknown')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /view analysis/i })).not.toBeInTheDocument()
  })

  it('shows the empty state when count is 0', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 0, page: 1, pages: 1, page_size: 10, results: [] })

    renderReportsPage()

    expect(await screen.findByText(/no reports yet/i)).toBeInTheDocument()
  })

  it('leads each row with the source filename and keeps the short id secondary (UX-34)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [reportRow] })
    renderReportsPage()
    const name = await screen.findByText('smoking-truck.mp4')
    const cell = name.closest('td')
    expect(cell).toHaveTextContent('#r1')
    expect(screen.queryByRole('columnheader', { name: 'Source' })).not.toBeInTheDocument()
  })

  it('empty state says reports are created automatically (UX-34)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 0, page: 1, pages: 1, page_size: 10, results: [] })
    renderReportsPage()
    expect(await screen.findByText(/created automatically when an analysis finishes/i)).toBeInTheDocument()
    expect(screen.queryByText(/generate a pdf/i)).not.toBeInTheDocument()
  })

  it('uses the custom rows-per-page select, not a native one (UX-33)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [reportRow] })
    renderReportsPage()
    await screen.findByText('smoking-truck.mp4')
    expect(document.querySelector('select')).toBeNull()
    expect(screen.getByRole('combobox', { name: /rows per page/i })).toHaveTextContent('10')
  })

  it('keeps the Actions column pinned inside the scroll region (UX-31)', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [reportRow] })
    renderReportsPage()
    await screen.findByText('smoking-truck.mp4')
    expect(screen.getByRole('region', { name: /reports table/i }).className).toMatch(/th:last-child\]:sticky/)
  })

  describe('below sm (stacked cards)', () => {
    afterEach(() => { delete window.matchMedia })

    it('renders cards with Download and View analysis buttons and no table', async () => {
      window.matchMedia = vi.fn().mockImplementation((q) => ({
        matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {},
      }))
      api.apiGet.mockResolvedValueOnce({ count: 1, page: 1, pages: 1, page_size: 10, results: [reportRow] })
      renderReportsPage()
      expect(await screen.findByRole('link', { name: 'smoking-truck.mp4' })).toHaveAttribute('href', '/analysis/a1')
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(screen.getByText('#r1')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'View analysis' })).toBeInTheDocument()
    })
  })
})
