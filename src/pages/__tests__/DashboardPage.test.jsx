import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter } from 'react-router-dom'
import DashboardPage from '../DashboardPage'
import authReducer from '../../features/auth/authSlice'
import dashboardReducer from '../../features/dashboard/dashboardSlice'
import uploadReducer from '../../features/upload/uploadSlice'
import DetectionsTooltip from '../../components/DetectionsTooltip'
import * as api from '../../lib/api'

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return {
    ...actual,
    apiGet: vi.fn(),
  }
})

function baseStats(overrides = {}) {
  return {
    totals: {
      analyses: 12, high_severity: 2, reports: 8, avg_confidence: 0.87,
      analyses_delta_pct: 5, high_delta_pct: -1, reports_delta_pct: 3, confidence_delta_pct: 0.5,
    },
    sparklines: { analyses: [1, 2, 3], high: [0, 1, 0], reports: [1, 1, 2], confidence: [0.8, 0.85, 0.9] },
    detections_over_time: [],
    severity_distribution: [
      { key: 'low', label: 'Low', value: 5, pct: 42, color: '#4ade80' },
      { key: 'moderate', label: 'Moderate', value: 4, pct: 33, color: '#fbbf24' },
      { key: 'high', label: 'High', value: 3, pct: 25, color: '#f87171' },
    ],
    recent_analyses: [
      {
        analysis_id: 'a1',
        media: { media_id: 'm1', filename: 'clip.mp4', media_type: 'video', url: '/x' },
        status: 'done', progress: 100, total_vehicles: 4, avg_confidence: 0.9, overall_severity: 'high',
      },
    ],
    processing_queue: [],
    ...overrides,
  }
}

function day(dateSuffix, detections, high = 0) {
  return { date: `2026-02-${dateSuffix}`, label: `Feb ${dateSuffix}`, detections, high }
}

function renderDashboard() {
  const store = configureStore({
    reducer: { auth: authReducer, dashboard: dashboardReducer, upload: uploadReducer },
  })
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <DashboardPage />
      </MemoryRouter>
    </Provider>
  )
}

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows the preview image of each recent analysis', async () => {
    const stats = baseStats()
    stats.recent_analyses[0].preview_url = '/media/analyses/a1/preview.jpg?exp=1&sig=x'
    api.apiGet.mockResolvedValue(stats)

    const { container } = renderDashboard()

    await screen.findByText('clip.mp4')
    expect(container.querySelector('img.thumb')).toHaveAttribute(
      'src', expect.stringContaining('/media/analyses/a1/preview.jpg')
    )
  })

  it('describes the stats as analyses over the last 30 days, not cameras', async () => {
    api.apiGet.mockResolvedValue(baseStats())

    const { container } = renderDashboard()

    await screen.findByText('Total analyses')
    expect(container.textContent).toMatch(/detected in your analyses over the last 30 days/)
    expect(container.textContent).not.toMatch(/across your cameras/)
  })

  it('shows a time-of-day greeting in the page heading', async () => {
    api.apiGet.mockResolvedValue(baseStats())

    renderDashboard()

    const heading = await screen.findByRole('heading', { level: 1 })
    expect(heading.textContent).toMatch(/^Good (morning|afternoon|evening)/)
    expect(heading.textContent).not.toMatch(/Good afternoon, there/)
  })

  it('uses h2 for card titles (no skipped heading level) and labels the action column', async () => {
    api.apiGet.mockResolvedValue(baseStats())
    renderDashboard()
    expect(await screen.findByRole('heading', { level: 2, name: 'Recent analyses' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: /detections over time/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Processing queue' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument()
  })

  it('labels the recent-analyses count "Vehicle detections" with an explanatory tooltip', async () => {
    api.apiGet.mockResolvedValue(baseStats({
      detections_over_time: Array.from({ length: 5 }, (_, i) => day(String(10 + i).padStart(2, '0'), i + 1)),
    }))

    renderDashboard()

    expect(await screen.findByText('Vehicle detections')).toBeInTheDocument()
    expect(screen.queryByText('Vehicles', { selector: 'th' })).not.toBeInTheDocument()

    const tooltipTrigger = screen.getByRole('button', { name: /what does "vehicle detections" mean/i })
    expect(tooltipTrigger).toHaveAttribute('aria-describedby')
  })

  it('puts the filename under "Source" and only the count under "Vehicle detections" (D9)', async () => {
    api.apiGet.mockResolvedValue(baseStats())

    renderDashboard()

    const table = await screen.findByRole('table')
    const headerCells = within(table).getAllByRole('columnheader')
    expect(headerCells).toHaveLength(6)
    expect(headerCells[0]).toHaveTextContent('Source')
    expect(headerCells[1]).toHaveTextContent('Vehicle detections')
    expect(headerCells[2]).toHaveTextContent('Confidence')
    expect(headerCells[3]).toHaveTextContent('Status')
    expect(headerCells[4]).toHaveTextContent('Severity')

    const rows = within(table).getAllByRole('row')
    const bodyCells = within(rows[1]).getAllByRole('cell')
    // Source (first column) carries the thumbnail + filename.
    expect(bodyCells[0]).toHaveTextContent('clip.mp4')
    // Vehicle detections (second column) carries only the numeric count —
    // never the filename, and never blank.
    expect(bodyCells[1]).toHaveTextContent('4')
    expect(bodyCells[1]).not.toHaveTextContent('clip.mp4')
  })

  it('shows status and dashes for failed/in-flight recent rows (B-RB-2)', async () => {
    const m = (f) => ({ media_id: f, filename: f, media_type: 'image', url: '/x' })
    api.apiGet.mockResolvedValue(baseStats({
      recent_analyses: [
        { analysis_id: 'f', media: m('failed.jpg'), status: 'failed', total_vehicles: 0, avg_confidence: 0, overall_severity: null },
        { analysis_id: 'r', media: m('live.jpg'), status: 'running', total_vehicles: 2, avg_confidence: 0.5, overall_severity: 'high' },
        { analysis_id: 'd', media: m('ok.jpg'), status: 'done', total_vehicles: 4, avg_confidence: 0.9, overall_severity: 'high' },
      ],
    }))
    renderDashboard()

    const table = await screen.findByRole('table')
    expect(within(table).getByText('Failed')).toBeInTheDocument()
    expect(within(table).getByText('Running')).toBeInTheDocument()
    expect(within(table).getByText('Done')).toBeInTheDocument()
    const failedRow = within(table).getByText('failed.jpg').closest('tr')
    expect(failedRow).not.toHaveTextContent('0.00')
    expect(failedRow).not.toHaveTextContent('Unknown')
    const runningRow = within(table).getByText('live.jpg').closest('tr')
    expect(runningRow).not.toHaveTextContent('High')
    expect(within(runningRow).getAllByText('—').length).toBe(3)
  })

  it('shows cancelled recent rows with the Cancelled pill and dashes', async () => {
    const m = (f) => ({ media_id: f, filename: f, media_type: 'image', url: '/x' })
    api.apiGet.mockResolvedValue(baseStats({
      recent_analyses: [
        { analysis_id: 'c', media: m('stopped.jpg'), status: 'cancelled', total_vehicles: 0, avg_confidence: 0, overall_severity: null },
      ],
    }))
    renderDashboard()

    const table = await screen.findByRole('table')
    expect(within(table).getByText('Cancelled')).toBeInTheDocument()
    const row = within(table).getByText('stopped.jpg').closest('tr')
    expect(row).not.toHaveTextContent('0.00')
    expect(within(row).getAllByText('—').length).toBe(3)
  })

  it('labels a stopping queue item "Cancelling" and keeps polling it', async () => {
    api.apiGet.mockResolvedValue(baseStats({
      processing_queue: [{ job_id: 'j1', analysis_id: 'a9', status: 'running', stage: 'cancelling', progress: 30, media: { filename: 'x.mp4' } }],
    }))
    renderDashboard()
    expect(await screen.findByText('Cancelling')).toBeInTheDocument()
  })

  it('renders a healthy multi-day series as the normal trend chart, with no sparse-history notice', async () => {
    api.apiGet.mockResolvedValue(baseStats({
      detections_over_time: Array.from({ length: 10 }, (_, i) => day(String(10 + i).padStart(2, '0'), i + 1)),
    }))

    renderDashboard()

    await screen.findByText('Detections over time')
    expect(screen.queryByText(/not enough history yet/i)).not.toBeInTheDocument()
  })

  it('treats a brand-new account\'s single active day as sparse — an honest notice instead of a flat line + hairline spike', async () => {
    const series = [
      ...Array.from({ length: 13 }, (_, i) => day(String(i + 1).padStart(2, '0'), 0)),
      day('14', 9, 3),
    ]
    api.apiGet.mockResolvedValue(baseStats({ detections_over_time: series }))

    renderDashboard()

    const notice = await screen.findByText(/not enough history yet/i)
    // The real figures are surfaced (not hidden, not fabricated) — the
    // actual count and the actual day they happened on are both named.
    const noticeContainer = notice.closest('div')
    expect(noticeContainer).toHaveTextContent('9')
    expect(noticeContainer).toHaveTextContent('Feb 14')
  })

  it('does not show a sparse-history notice when the series is entirely empty (nothing to annotate)', async () => {
    api.apiGet.mockResolvedValue(baseStats({
      detections_over_time: Array.from({ length: 14 }, (_, i) => day(String(i + 1).padStart(2, '0'), 0)),
    }))

    renderDashboard()

    await screen.findByText('Detections over time')
    expect(screen.getByText(/no detections in this range/i)).toBeInTheDocument()
    expect(screen.queryByText(/not enough history yet/i)).not.toBeInTheDocument()
  })

  describe('UX fixes', () => {
    it('formats KPI numbers with thousands separators', async () => {
      api.apiGet.mockResolvedValue(baseStats({
        totals: { analyses: 1234567, high_severity: 98765, reports: 749000, avg_confidence: 0.87 },
      }))
      const { container } = renderDashboard()
      await screen.findByText('Total analyses')
      expect(container.textContent).toMatch(/1\D234\D567/)
      expect(container.textContent).toMatch(/98\D765/)
      expect(container.textContent).toMatch(/749\D000/)
    })

    it('hides sparklines with fewer than two real points and never plots missing confidence days as 0', async () => {
      api.apiGet.mockResolvedValue(baseStats({
        sparklines: { analyses: [0, 0, 0, 5], high: [0, 0, 0, 0], reports: [0, 0, 0, 0], confidence: [0, 0, 0, 0.86] },
      }))
      const { container } = renderDashboard()
      await screen.findByText('Total analyses')
      // Count the KPI sparkline containers (fixed 92px wide): none rendered.
      expect(container.querySelectorAll('.recharts-wrapper[width="92"]')).toHaveLength(0)
    })

    it('keeps sparklines that have real shape', async () => {
      api.apiGet.mockResolvedValue(baseStats())
      const { container } = renderDashboard()
      await screen.findByText('Total analyses')
      expect(container.querySelectorAll('.recharts-wrapper[width="92"]').length).toBeGreaterThan(0)
    })

    it('uses one neutral dash when there is nothing to compare, including zero vs zero', async () => {
      api.apiGet.mockResolvedValue(baseStats({
        totals: {
          analyses: 12, high_severity: 0, reports: 8, avg_confidence: 0.87,
          analyses_delta_pct: 5, high_delta_pct: 0, reports_delta_pct: null, confidence_delta_pct: 1,
        },
      }))
      const { container } = renderDashboard()
      await screen.findByText('Total analyses')
      expect(screen.queryByText('0%')).not.toBeInTheDocument()
      expect(container.querySelectorAll('span[title="No previous period to compare"]').length).toBe(2)
    })

    it('requests the chosen range through the days param', async () => {
      api.apiGet.mockResolvedValue(baseStats())
      renderDashboard()
      await screen.findByText('Total analyses')
      await act(async () => { screen.getByRole('button', { name: '90d (last 90 days)' }).click() })
      expect(api.apiGet).toHaveBeenCalledWith('/api/dashboard/stats?days=90')
      await act(async () => { screen.getByRole('button', { name: '1y (last 365 days)' }).click() })
      expect(api.apiGet).toHaveBeenCalledWith('/api/dashboard/stats?days=365')
      expect(screen.getByRole('button', { name: '1y (last 365 days)' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByText('Last 365 days')).toBeInTheDocument()
    })

    it('range button accessible names contain the visible label (WCAG 2.5.3 label-in-name)', async () => {
      api.apiGet.mockResolvedValue(baseStats())
      renderDashboard()
      await screen.findByText('Total analyses')
      for (const visible of ['30d', '90d', '1y']) {
        const btn = screen.getByRole('button', { name: new RegExp(`^${visible}\\b`) })
        expect(btn).toHaveTextContent(visible)
        expect(btn).toHaveAttribute('aria-pressed')
      }
    })

    it('hides the upload queue card when nothing is queued and offers an upload link', async () => {
      api.apiGet.mockResolvedValue(baseStats())
      renderDashboard()
      await screen.findByText('Total analyses')
      expect(screen.queryByText('Upload queue')).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Upload media' })).toHaveAttribute('href', '/upload')
    })

    it('shows a titled, friendly error with the raw detail tucked away', async () => {
      api.apiGet.mockRejectedValue(new api.ApiError({ status: 500, detail: 'Server exploded' }))
      renderDashboard()
      expect(await screen.findByRole('heading', { name: "Couldn't load the dashboard" })).toBeInTheDocument()
      expect(screen.getByText(/Something went wrong on our side/)).toBeInTheDocument()
      expect(screen.getByText('Server exploded')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    })

    it('says the server cannot be reached on a network failure', async () => {
      api.apiGet.mockRejectedValue(new api.ApiError({ status: 0, detail: 'Failed to fetch' }))
      renderDashboard()
      expect(await screen.findByText(/Can't reach the server/)).toBeInTheDocument()
    })
  })

  describe('polling cadence', () => {
    afterEach(() => vi.useRealTimers())

    async function advance(ms) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
      })
    }

    it('polls every 30 s while idle and keeps polling an empty queue', async () => {
      vi.useFakeTimers()
      api.apiGet.mockResolvedValue(baseStats())
      renderDashboard()
      await advance(0)
      expect(api.apiGet).toHaveBeenCalledTimes(1)
      await advance(20000)
      expect(api.apiGet).toHaveBeenCalledTimes(1)
      await advance(11000)
      expect(api.apiGet).toHaveBeenCalledTimes(2)
      await advance(30000)
      expect(api.apiGet).toHaveBeenCalledTimes(3)
    })

    it('polls every 5 s while jobs are active, and picks up a late job', async () => {
      vi.useFakeTimers()
      const active = [{ job_id: 'j1', analysis_id: 'a9', status: 'processing', progress: 10, media: { filename: 'x.mp4' } }]
      api.apiGet.mockResolvedValueOnce(baseStats()).mockResolvedValue(baseStats({ processing_queue: active }))
      renderDashboard()
      await advance(0)
      await advance(30500)
      expect(api.apiGet).toHaveBeenCalledTimes(2)
      await advance(5500)
      expect(api.apiGet).toHaveBeenCalledTimes(3)
    })
  })

  describe('charts, deltas and malformed data', () => {
    const series = Array.from({ length: 6 }, (_, i) => day(String(10 + i).padStart(2, '0'), i + 1, i % 2))

    it('renders every chart without recharts size warnings', async () => {
      // jsdom has no layout; give containers the size a real browser would.
      const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        width: 600, height: 300, top: 0, left: 0, right: 600, bottom: 300, x: 0, y: 0, toJSON() {},
      })
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const err = vi.spyOn(console, 'error').mockImplementation(() => {})
      api.apiGet.mockResolvedValue(baseStats({ detections_over_time: series }))
      renderDashboard()
      await screen.findByText('Total analyses')
      const sparse = baseStats({ detections_over_time: [day('10', 5)] })
      api.apiGet.mockResolvedValue(sparse)
      renderDashboard()
      await screen.findAllByText('Total analyses')
      const calls = [...warn.mock.calls, ...err.mock.calls].map((c) => c.join(' '))
      warn.mockRestore()
      err.mockRestore()
      rect.mockRestore()
      expect(calls.filter((c) => /width\(-?\d+\)|height\(-?\d+\)/.test(c))).toEqual([])
    })

    it('does not make chart SVGs keyboard tab stops and labels the charts', async () => {
      api.apiGet.mockResolvedValue(baseStats({ detections_over_time: series }))
      const { container } = renderDashboard()
      await screen.findByText('Total analyses')
      container.querySelectorAll('svg.recharts-surface').forEach((svg) => {
        expect(svg.getAttribute('tabindex')).toBeNull()
      })
      expect(screen.getByRole('img', { name: /Vehicle detections per day/ })).toBeInTheDocument()
      expect(screen.getByRole('img', { name: /Severity distribution: Low 5/ })).toBeInTheDocument()
    })

    it('labels the donut with the 30-day window', async () => {
      api.apiGet.mockResolvedValue(baseStats())
      renderDashboard()
      await screen.findByText('Total analyses')
      expect(screen.getByText('Last 30 days')).toBeInTheDocument()
      expect(screen.queryByText('All-time breakdown')).not.toBeInTheDocument()
    })

    it('renders zero, tiny and missing deltas neutrally', async () => {
      api.apiGet.mockResolvedValue(baseStats({
        totals: {
          analyses: 12, high_severity: 2, reports: 8, avg_confidence: 0.87,
          analyses_delta_pct: 0, high_delta_pct: -0.04, reports_delta_pct: null, confidence_delta_pct: 12.5,
        },
      }))
      const { container } = renderDashboard()
      await screen.findByText('Total analyses')
      const text = container.textContent
      expect(text).not.toMatch(/[▲▼] 0\.0%/)
      expect(screen.getAllByText('0%')).toHaveLength(2)
      expect(screen.getByText('—', { selector: 'span[title]' })).toBeInTheDocument()
      expect(text).toMatch(/▲ 12\.5%/)
    })

    it('degrades gracefully on wrong-typed payloads', async () => {
      api.apiGet.mockResolvedValue(baseStats({
        totals: { analyses: 3, high_severity: 1, reports: 1, avg_confidence: 'abc' },
        processing_queue: 'x',
        recent_analyses: [null, { analysis_id: 'z', media: null, avg_confidence: 'n/a', status: 'done' }],
        severity_distribution: 'nope',
        detections_over_time: 'nope',
      }))
      renderDashboard()
      expect(await screen.findByText('Total analyses')).toBeInTheDocument()
      expect(screen.getByText('Nothing processing right now.')).toBeInTheDocument()
    })

    it('reads the donut centre from severity_total, falling back to the slice sum', async () => {
      api.apiGet.mockResolvedValue(baseStats({ severity_total: 9 }))
      const { unmount } = renderDashboard()
      expect(await screen.findByText('flagged analyses')).toBeInTheDocument()
      expect(screen.getByText('9', { selector: 'div[style]' })).toBeInTheDocument()
      unmount()

      api.apiGet.mockResolvedValue(baseStats())
      renderDashboard()
      expect(await screen.findByText('12', { selector: 'div[style]' })).toBeInTheDocument()
    })

    it('words the chart tooltip as vehicle detections', () => {
      render(
        <DetectionsTooltip
          active
          label="Feb 10"
          payload={[{ dataKey: 'detections', value: 1 }, { dataKey: 'high', value: 3 }]}
        />
      )
      expect(screen.getByText('1 vehicle detection')).toBeInTheDocument()
      expect(screen.getByText('3 with high-severity smoke')).toBeInTheDocument()
    })

    it('plots a single active day as a visible-axis window, not a 30-slot hairline', async () => {
      const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        width: 600, height: 300, top: 0, left: 0, right: 600, bottom: 300, x: 0, y: 0, toJSON() {},
      })
      const zeroFilled = Array.from({ length: 30 }, (_, i) => day(String(i + 1).padStart(2, '0'), i === 29 ? 7 : 0, i === 29 ? 3 : 0))
      api.apiGet.mockResolvedValue(baseStats({ detections_over_time: zeroFilled }))
      const { container } = renderDashboard()
      await screen.findByText('Total analyses')
      expect(container.querySelectorAll('.recharts-xAxis .recharts-cartesian-axis-tick').length).toBeLessThanOrEqual(7)
      expect(container.querySelector('.recharts-xAxis')).not.toBeNull()
      rect.mockRestore()
    })
  })
})
