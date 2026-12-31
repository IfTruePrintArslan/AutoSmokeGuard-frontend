import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import AnalysisPage from '../AnalysisPage'
import analysisReducer from '../../features/analysis/analysisSlice'
import historyReducer from '../../features/history/historySlice'
import * as api from '../../lib/api'

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiPost: vi.fn(),
    apiDelete: vi.fn(),
    apiPatch: vi.fn(),
  }
})

const runningDetail = {
  analysis_id: 'a1',
  media: { media_id: 'm1', filename: 'clip.mp4', media_type: 'video', url: '/media/x.mp4' },
  status: 'running',
  progress: 40,
  created_at: '2026-01-01T00:00:00Z',
  start_time: '2026-01-01T00:00:00Z',
  end_time: null,
  duration_seconds: null,
  total_vehicles: 0,
  total_smoke: 0,
  avg_confidence: null,
  overall_severity: null,
  severity_counts: { low: 0, moderate: 0, high: 0 },
  preview_url: null,
  report: null,
  settings_snapshot: {},
  frames_processed: 0,
  error_message: '',
  annotated_frames: [],
  vehicles: [],
  segmenter_mode: 'unet',
  device: 'cpu',
}

const doneDetail = {
  ...runningDetail,
  status: 'done',
  progress: 100,
  end_time: '2026-01-01T00:05:00Z',
  duration_seconds: 12,
  total_vehicles: 2,
  total_smoke: 1,
  avg_confidence: 0.9,
  overall_severity: 'high',
  severity_counts: { low: 0, moderate: 0, high: 1 },
  frames_processed: 10,
  report: null,
  vehicles: [
    {
      vehicle_id: 'v1',
      vehicle_type: 'car',
      bounding_box: { x: 0, y: 0, w: 10, h: 10 },
      confidence: 0.9,
      frame_number: 5,
      timestamp_seconds: 1.2,
      crop_path: null,
      smoke: {
        smoke_id: 's1',
        mask_path: '/media/mask.png',
        intensity: 0.7,
        severity: 'high',
        confidence: 0.8,
        area_ratio: 0.2,
        opacity: 0.5,
      },
    },
  ],
}

// `auto_generate_pdf` on, report not written yet — the exact race defect 3
// covers: the terminal status lands slightly before the server finishes
// the report.
//
// A factory, and `end_time` is stamped at call time on purpose: how long the
// client waits for a report is anchored on when the run finished *on the
// server* (see lib/reportBudget.js), so a fixture frozen at 2026-01-01 would
// describe an analysis whose report is years overdue — never one that is
// still being written. Every branch also returns a fresh object, which
// matters: react-redux bails out on a reference-equal slice, so reusing one
// object across resolved calls would never re-render and would falsely look
// like the poll "isn't happening".
const autoPdfDetail = (overrides = {}) => ({
  ...doneDetail,
  settings_snapshot: { auto_generate_pdf: true, frame_sample_rate: 5 },
  end_time: new Date().toISOString(),
  report: null,
  ...overrides,
})

// A done analysis with a preview + annotated frames, so the frame lightbox
// (`FrameLightbox`) can actually be opened.
const doneDetailWithFrames = {
  ...doneDetail,
  preview_url: '/media/preview.jpg',
  annotated_frames: ['/media/frame1.jpg', '/media/frame2.jpg'],
}

function renderAnalysisDetail(analysisId) {
  const store = configureStore({ reducer: { analysis: analysisReducer, history: historyReducer } })
  const utils = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[`/analysis/${analysisId}`]}>
        <Routes>
          <Route path="/analysis/:analysisId" element={<AnalysisPage />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  )
  return { store, ...utils }
}

function renderAnalysisIndex(preloadedState) {
  const store = configureStore({
    reducer: { analysis: analysisReducer, history: historyReducer },
    preloadedState,
  })
  const utils = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/analysis']}>
        <Routes>
          <Route path="/analysis" element={<AnalysisPage />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  )
  return { store, ...utils }
}

describe('AnalysisPage detail view', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders the running progress percentage with an accessible progressbar', async () => {
    api.apiGet.mockResolvedValue(runningDetail)

    renderAnalysisDetail('a1')

    const bar = await screen.findByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '40')
    expect(screen.getByRole('heading', { name: 'clip.mp4' })).toBeInTheDocument()
  })

  it('polls GET /api/status/{analysisId} directly on a cold load, so `stage` is shown', async () => {
    // No startAnalysis/pollStatus dispatched in this SPA session first — this
    // mirrors landing on /analysis/:analysisId via a History link or a page
    // refresh, where no job_id is known up front. job_id === analysis_id
    // (see API_CONTRACT.md), so /api/status/{analysisId} must be polled
    // directly rather than falling back to the stage-less analysis detail.
    api.apiGet.mockImplementation((path) => {
      if (path === '/api/status/a1') {
        return Promise.resolve({
          job_id: 'a1', analysis_id: 'a1', status: 'running', progress: 55,
          stage: 'segmenting', started_at: '2026-01-01T00:00:00Z', ended_at: null,
          error_message: '', report_id: null,
          total_vehicles: 0, total_smoke: 0, overall_severity: null,
        })
      }
      return Promise.resolve(runningDetail)
    })

    renderAnalysisDetail('a1')

    expect(await screen.findByText('Segmenting smoke…')).toBeInTheDocument()
    expect(api.apiGet).toHaveBeenCalledWith('/api/status/a1')
  })

  it('transitions to the results view once the real poll→terminal→refetch path completes (D30)', async () => {
    // Drives the ACTUAL mechanism: usePolling(pollStatus, ...) ticks
    // /api/status/a1 (first immediately, then again after the ~1000ms
    // backoff); only once that poll itself reports "done" does the
    // `job && isTerminal` effect fire the follow-up `fetchAnalysis` that
    // populates the results view. Never manually dispatches
    // `fetchAnalysis/fulfilled` — that bypasses `pollStatus`/`job.status`
    // entirely and would pass even if the poll→terminal wiring were broken
    // (exactly how defect D2 survived under the old version of this test).
    let statusCalls = 0
    api.apiGet.mockImplementation((path) => {
      if (path === '/api/status/a1') {
        statusCalls += 1
        if (statusCalls === 1) {
          return Promise.resolve({
            job_id: 'a1', analysis_id: 'a1', status: 'running', progress: 40,
            stage: 'segmenting', started_at: '2026-01-01T00:00:00Z', ended_at: null,
            error_message: '', report_id: null,
            total_vehicles: 0, total_smoke: 0, overall_severity: null,
          })
        }
        return Promise.resolve({
          job_id: 'a1', analysis_id: 'a1', status: 'done', progress: 100,
          stage: 'done', started_at: '2026-01-01T00:00:00Z', ended_at: '2026-01-01T00:05:00Z',
          error_message: '', report_id: null,
          total_vehicles: 2, total_smoke: 1, overall_severity: 'high',
        })
      }
      // GET /api/analysis/a1 — the mount-time detail fetch (before the poll
      // has ever reported "done") vs. the terminal-triggered refetch
      // (after it has).
      return Promise.resolve(statusCalls >= 2 ? doneDetail : runningDetail)
    })

    renderAnalysisDetail('a1')

    await screen.findByRole('progressbar')
    expect(api.apiGet).toHaveBeenCalledWith('/api/status/a1')

    // The second poll tick (real ~1000ms backoff) resolves "done", which
    // flips `isTerminal` and triggers the follow-up `fetchAnalysis`.
    expect(await screen.findByRole('button', { name: /generate pdf report/i }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(statusCalls).toBeGreaterThanOrEqual(2)
  }, 8000)

  it('the frame lightbox moves focus in on open, traps Tab, and restores focus to the trigger on close (D21)', async () => {
    api.apiGet.mockResolvedValue(doneDetailWithFrames)

    renderAnalysisDetail('a1')

    const openBtn = await screen.findByRole('button', { name: /open annotated frame viewer/i })
    openBtn.focus()
    expect(document.activeElement).toBe(openBtn)

    fireEvent.click(openBtn)
    const dialog = await screen.findByRole('dialog', { name: /annotated frame viewer/i })

    // Focus must move inside the dialog on open — specifically to the first
    // *enabled* focusable control ("Previous frame" is disabled at frame 1,
    // so "Next frame" is first) — never left on the trigger button behind
    // the full-screen overlay.
    const nextBtn = screen.getByRole('button', { name: 'Next frame' })
    expect(dialog.contains(nextBtn)).toBe(true)
    expect(document.activeElement).toBe(nextBtn)

    // Tab containment: Tab from the last focusable ("Close") must wrap back
    // to the first ("Next frame") rather than escaping to the page behind.
    const closeBtn = screen.getByRole('button', { name: 'Close' })
    closeBtn.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(nextBtn)

    fireEvent.click(closeBtn)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.activeElement).toBe(openBtn)
  })

  it('labels the detection count "Vehicle detections" (not "Vehicles") and explains it via a tooltip', async () => {
    api.apiGet.mockResolvedValue(doneDetail)

    renderAnalysisDetail('a1')

    expect(await screen.findByText('Vehicle detections')).toBeInTheDocument()
    // The count must never be re-labelled back to the misleading "Vehicles".
    expect(screen.queryByText('Vehicles detected')).not.toBeInTheDocument()

    const tooltipTrigger = screen.getByRole('button', { name: /what does "vehicle detections" mean/i })
    expect(tooltipTrigger).toHaveAttribute('aria-describedby')
    const tooltipId = tooltipTrigger.getAttribute('aria-describedby')
    expect(document.getElementById(tooltipId)).toHaveTextContent(/detections across sampled frames, not unique vehicles/i)

    // Sampling context (frames processed) sits right next to the number.
    expect(screen.getByText(/10 frames processed/i)).toBeInTheDocument()
  })

  it('shows "Preparing report…" — never "Generate PDF report" — while an auto-generated report is still being written, then swaps to Download once it lands', async () => {
    let calls = 0
    api.apiGet.mockImplementation(() => {
      calls += 1
      // calls 1-2 are the status poll + the initial detail fetch on mount;
      // the report only lands starting from the 3rd call, i.e. the first
      // report-poll attempt.
      if (calls <= 2) return Promise.resolve(autoPdfDetail())
      return Promise.resolve(autoPdfDetail({ report: { report_id: 'r1', generated_at: '2026-01-01T00:05:30Z' } }))
    })

    renderAnalysisDetail('a1')

    expect(await screen.findByText(/preparing report/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /generate pdf report/i })).not.toBeInTheDocument()

    // The fast path must stay fast: widening the wait budget must not cost
    // the common case (a PDF written in well under a second) any latency —
    // the first poll attempt still fires at 500ms.
    expect(await screen.findByRole('button', { name: /download pdf/i }, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /generate pdf report/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/preparing report/i)).not.toBeInTheDocument()
  }, 10000)

  it('keeps waiting for the whole server budget — no manual button while the server is still allowed to be working', async () => {
    // report stays null: the server is slow, not finished.
    api.apiGet.mockImplementation(() => Promise.resolve(autoPdfDetail()))

    renderAnalysisDetail('a1')

    expect(await screen.findByText(/preparing report/i)).toBeInTheDocument()

    // The server gives itself REPORT_BUDGET_SECONDS (30s) to render a PDF.
    // The client used to give up after ~4.7s and offer "Generate PDF report"
    // for a report that was actively being written — a misleading call to
    // action whose one effect is to force a duplicate render. Well past that
    // old mark, and still well inside the server's budget, it must still be
    // waiting.
    await new Promise((resolve) => setTimeout(resolve, 8000))

    expect(screen.queryByRole('button', { name: /generate pdf report/i })).not.toBeInTheDocument()
    expect(screen.getByText(/preparing report/i)).toBeInTheDocument()
  }, 20000)

  it('offers the manual "Generate PDF report" button immediately once the server budget is long gone', async () => {
    // Finished an hour ago with no report: generation did not merely take a
    // while, it did not happen. The manual fallback is the honest state and
    // it is owed *now* — not after another full budget of spinning.
    api.apiGet.mockImplementation(() =>
      Promise.resolve(autoPdfDetail({ end_time: new Date(Date.now() - 3600_000).toISOString() }))
    )

    renderAnalysisDetail('a1')

    expect(
      await screen.findByRole('button', { name: /generate pdf report/i }, { timeout: 2000 })
    ).toBeInTheDocument()
    expect(screen.queryByText(/preparing report/i)).not.toBeInTheDocument()
  }, 10000)

  it('surfaces the manual fallback the moment the server says the report FAILED, without waiting out the budget', async () => {
    // The residual defect the `report_status` field exists for. Aligning the
    // client's patience with the server's 30s budget fixed giving up too
    // EARLY; it left waiting too LONG. A render that dies two seconds in is,
    // to a client with only a clock, indistinguishable from one still going —
    // so the user watched a disabled "Preparing report…" for the remaining
    // twenty-eight seconds of work that was already over.
    //
    // Everything here says "a report is on its way" to the old reasoning:
    // auto_generate_pdf is on and the run finished moments ago. Only the
    // server's own signal says otherwise, and it must be believed at once.
    api.apiGet.mockImplementation(() => Promise.resolve(autoPdfDetail({ report_status: 'failed' })))

    renderAnalysisDetail('a1')

    // Two seconds, against a 30s budget: this can only pass by reading the
    // signal, never by waiting the budget out.
    expect(
      await screen.findByRole('button', { name: /generate pdf report/i }, { timeout: 2000 })
    ).toBeInTheDocument()
    expect(screen.queryByText(/preparing report/i)).not.toBeInTheDocument()
  }, 10000)

  it('believes the server over the snapshot: "skipped" offers the manual button even though the run asked for a PDF', async () => {
    // `settings_snapshot.auto_generate_pdf` records what was *requested*;
    // `report_status` records what actually happened. When they disagree the
    // outcome wins — inferring "a PDF must be coming" from the request is the
    // guess this field replaces.
    api.apiGet.mockImplementation(() => Promise.resolve(autoPdfDetail({ report_status: 'skipped' })))

    renderAnalysisDetail('a1')

    expect(
      await screen.findByRole('button', { name: /generate pdf report/i }, { timeout: 2000 })
    ).toBeInTheDocument()
    expect(screen.queryByText(/preparing report/i)).not.toBeInTheDocument()
  }, 10000)

  it('shows "Preparing report…" when the server says it is generating one the snapshot never asked for', async () => {
    // The mirror image: auto-PDF was off for this run, so the old reasoning
    // offers "Generate PDF report" — a call to action for a render that is
    // already in flight (a manual generation started from another tab, or by
    // this user a moment ago), whose one effect is to duplicate it. The
    // server says it is working; that is not something a client can infer.
    api.apiGet.mockImplementation(() =>
      Promise.resolve(autoPdfDetail({ settings_snapshot: { auto_generate_pdf: false }, report_status: 'generating' }))
    )

    renderAnalysisDetail('a1')

    expect(await screen.findByText(/preparing report/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /generate pdf report/i })).not.toBeInTheDocument()
  }, 10000)

  it('keeps polling through a failed refetch instead of stranding the user on "Preparing report…"', async () => {
    let calls = 0
    api.apiGet.mockImplementation(() => {
      calls += 1
      // A dropped connection mid-wait. The previous loop hung its next
      // attempt off `detail` changing identity, and a rejection leaves
      // `detail` untouched — so the chain died silently right here and the
      // hero sat on "Preparing report…" forever, manual fallback included.
      if (calls === 3) return Promise.reject(new Error('network'))
      if (calls <= 4) return Promise.resolve(autoPdfDetail())
      return Promise.resolve(autoPdfDetail({ report: { report_id: 'r1', generated_at: '2026-01-01T00:05:30Z' } }))
    })

    renderAnalysisDetail('a1')

    expect(await screen.findByText(/preparing report/i)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /download pdf/i }, { timeout: 8000 })).toBeInTheDocument()
  }, 15000)
})

function preloadedAnalysisState(overrides = {}) {
  return {
    settings: { model: 'yolov8-2.3', frameSampling: 'every5', sensitivity: 68, autoPdf: true },
    current: null,
    detail: { byId: {}, status: 'idle', error: null },
    polling: {},
    pollErrors: {},
    ...overrides,
  }
}

describe('AnalysisIndexView polling (D4)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('actually polls every job tracked in `polling`, not just ones started in this SPA session', async () => {
    // A job some OTHER view (e.g. UploadPage's multi-file start) put into
    // `analysis.polling` — the index view used to have no poller at all for
    // this, so its status/progress/badge count went stale forever.
    api.apiGet.mockImplementation((path) => {
      if (path === '/api/status/j1') {
        return Promise.resolve({ job_id: 'j1', analysis_id: 'j1', status: 'running', progress: 20, stage: 'segmenting' })
      }
      return Promise.resolve({ count: 0, page: 1, pages: 1, page_size: 20, results: [] })
    })

    renderAnalysisIndex({
      analysis: preloadedAnalysisState({
        polling: { j1: { job_id: 'j1', analysis_id: 'j1', status: 'running', progress: 5, stage: 'queued' } },
      }),
    })

    await waitFor(() => expect(api.apiGet).toHaveBeenCalledWith('/api/status/j1'))
    expect(await screen.findByText(/segmenting smoke/i)).toBeInTheDocument()
  })
})

describe('AnalysisIndexView server sync (B-L3-1/2/3)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('promotes server-side running rows into "In progress" with filename', async () => {
    const row = {
      analysis_id: 'srv1',
      status: 'running',
      progress: 30,
      media: { filename: 'other_tab.mp4' },
    }
    api.apiGet.mockImplementation((path) => {
      if (path.startsWith('/api/status/')) {
        return Promise.resolve({ job_id: 'srv1', analysis_id: 'srv1', status: 'running', progress: 35, stage: 'segmenting' })
      }
      return Promise.resolve({ count: 1, page: 1, pages: 1, page_size: 20, results: [row] })
    })
    const { store } = renderAnalysisIndex({ analysis: preloadedAnalysisState() })
    expect(await screen.findByText('In progress')).toBeInTheDocument()
    await waitFor(() => expect(store.getState().analysis.polling.srv1).toBeTruthy())
    expect(store.getState().analysis.polling.srv1.filename).toBe('other_tab.mp4')
    expect((await screen.findAllByText('other_tab.mp4')).length).toBeGreaterThan(1)
  })

  it('refetches history when a tracked job reaches a terminal state', async () => {
    api.apiGet.mockImplementation((path) => {
      if (path === '/api/status/j9') {
        return Promise.resolve({ job_id: 'j9', analysis_id: 'j9', status: 'done', progress: 100, stage: 'done' })
      }
      return Promise.resolve({ count: 0, page: 1, pages: 1, page_size: 20, results: [] })
    })
    renderAnalysisIndex({
      analysis: preloadedAnalysisState({
        polling: { j9: { job_id: 'j9', analysis_id: 'j9', status: 'running', progress: 5, stage: 'queued' } },
      }),
    })
    await waitFor(() => expect(api.apiGet).toHaveBeenCalledWith('/api/status/j9'))
    const historyCalls = () => api.apiGet.mock.calls.filter(([p]) => p.startsWith('/api/history?') && p.includes('page_size=20')).length
    await waitFor(() => expect(historyCalls()).toBeGreaterThanOrEqual(2))
  })
})

describe('AnalysisDetailView layout and counts (B-L7-3/4, B-L3-7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('makes the detections table scroll region focusable, labelled, and labels counts precisely', async () => {
    api.apiGet.mockResolvedValue(doneDetail)
    renderAnalysisDetail('a1')
    const region = await screen.findByRole('region', { name: /detections table/i })
    expect(region).toHaveAttribute('tabindex', '0')
    expect(screen.getByText('Showing 1–1 of 1')).toBeInTheDocument()
    expect(screen.getByText('smoke regions')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'clip.mp4' })).toBeInTheDocument()
  })

  it('labels the smoke column "Severity score" with two decimals (no "Intensity")', async () => {
    api.apiGet.mockResolvedValue(doneDetail)
    renderAnalysisDetail('a1')
    await screen.findByRole('region', { name: /detections table/i })
    expect(screen.getByText('Severity score')).toBeInTheDocument()
    expect(screen.queryByText('Intensity')).not.toBeInTheDocument()
    expect(screen.getByText('0.70')).toBeInTheDocument()
  })

  it('omits the timestamp column for still images', async () => {
    api.apiGet.mockResolvedValue({
      ...doneDetail,
      media: { ...doneDetail.media, media_type: 'image' },
      vehicles: [{ ...doneDetail.vehicles[0], timestamp_seconds: 0 }],
    })
    renderAnalysisDetail('a1')
    await screen.findByRole('region', { name: /detections table/i })
    expect(screen.queryByText('Timestamp')).not.toBeInTheDocument()
    expect(screen.queryByText('0.0s')).not.toBeInTheDocument()
  })

  it('says "No smoke detected" for a done run with zero smoke regions', async () => {
    api.apiGet.mockResolvedValue({
      ...doneDetail,
      total_smoke: 0,
      overall_severity: 'none',
      severity_counts: { low: 0, moderate: 0, high: 0 },
    })
    renderAnalysisDetail('a1')
    expect(await screen.findByText('No smoke detected')).toBeInTheDocument()
    expect(screen.queryByText('No detections yet.')).not.toBeInTheDocument()
  })
})

describe('AnalysisDetailView expired media links', () => {
  // Media URLs are signed and expire (backend common/media_signing.py). A
  // page left open past `exp` holds <img>s the server answers with 403; the
  // view must refetch the detail — which carries freshly signed URLs — once
  // per failed URL, and must never loop on an image that is simply broken.
  const STALE = '/media/analyses/a1/preview.jpg?exp=100&sig=old'
  const FRESH = '/media/analyses/a1/preview.jpg?exp=200&sig=new'

  beforeEach(() => {
    vi.clearAllMocks()
  })

  function mockDetail() {
    const state = { fresh: false, detailCalls: 0 }
    api.apiGet.mockImplementation((path) => {
      if (path === '/api/analysis/a1') state.detailCalls += 1
      return Promise.resolve({
        ...doneDetailWithFrames,
        preview_url: state.fresh ? FRESH : STALE,
        annotated_frames: [state.fresh ? FRESH : STALE],
      })
    })
    return state
  }

  it('refetches the detail once when the preview fails and swaps in the freshly signed URL', async () => {
    const state = mockDetail()
    renderAnalysisDetail('a1')

    const preview = await screen.findByAltText('Annotated preview of clip.mp4')
    // The signed query string must reach the <img> untouched.
    expect(preview.getAttribute('src')).toMatch(/\/media\/analyses\/a1\/preview\.jpg\?exp=100&sig=old$/)
    await act(async () => {})
    const before = state.detailCalls

    state.fresh = true
    fireEvent.error(preview)

    await waitFor(() =>
      expect(screen.getByAltText('Annotated preview of clip.mp4').getAttribute('src')).toMatch(/sig=new$/)
    )
    expect(state.detailCalls).toBe(before + 1)
  })

  it('does not loop when the refreshed image fails too', async () => {
    const state = mockDetail()
    state.fresh = true
    renderAnalysisDetail('a1')

    const preview = await screen.findByAltText('Annotated preview of clip.mp4')
    await act(async () => {})
    const before = state.detailCalls

    fireEvent.error(preview)
    await waitFor(() => expect(state.detailCalls).toBe(before + 1))
    // Same URL came back: the link was not the problem, so stop asking.
    fireEvent.error(screen.getByAltText('Annotated preview of clip.mp4'))
    fireEvent.error(screen.getByAltText('Annotated preview of clip.mp4'))
    await act(async () => {})
    expect(state.detailCalls).toBe(before + 1)
  })

  it('recovers a frame in the lightbox the same way', async () => {
    const state = mockDetail()
    renderAnalysisDetail('a1')

    fireEvent.click(await screen.findByRole('button', { name: /open annotated frame viewer/i }))
    const frame = await screen.findByAltText('Annotated frame 1 of 1')
    await act(async () => {})
    const before = state.detailCalls

    state.fresh = true
    fireEvent.error(frame)

    await waitFor(() =>
      expect(screen.getByAltText('Annotated frame 1 of 1').getAttribute('src')).toMatch(/sig=new$/)
    )
    expect(state.detailCalls).toBe(before + 1)
  })
})

describe('AnalysisDetailView failed panel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('names the source file and time of the failed run so several failures are distinguishable', async () => {
    api.apiGet.mockResolvedValue({
      ...runningDetail,
      media: { ...runningDetail.media, filename: 'highway-cam-07.mp4' },
      status: 'failed',
      error_message: 'decode error',
      end_time: '2026-01-02T10:30:00Z',
    })
    renderAnalysisDetail('a1')
    expect(await screen.findByText("The analysis couldn't finish.")).toBeInTheDocument()
    expect(screen.getAllByText('highway-cam-07.mp4').length).toBeGreaterThan(0)
    expect(screen.getByText(/2026/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run again' })).toBeInTheDocument()
  })
})

function routeApi(map) {
  api.apiGet.mockImplementation(async (path) => {
    for (const [prefix, value] of map) {
      if (path.startsWith(prefix)) return typeof value === 'function' ? value(path) : value
    }
    throw new Error(`unmocked ${path}`)
  })
}

describe('AnalysisDetailView cancel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const runningStatus = (over = {}) => ({
    job_id: 'a1', analysis_id: 'a1', status: 'running', progress: 40, stage: 'detecting',
    cancel_requested: false, ...over,
  })

  it('offers Cancel analysis while running and confirms before sending', async () => {
    routeApi([['/api/status/', runningStatus()], ['/api/analysis/a1', runningDetail]])
    api.apiPost.mockResolvedValue(runningStatus({ stage: 'cancelling', cancel_requested: true }))
    renderAnalysisDetail('a1')

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel analysis' }))
    expect(screen.getByText('Cancel this analysis?')).toBeInTheDocument()
    expect(screen.getByText('Progress so far will be discarded.')).toBeInTheDocument()
    expect(api.apiPost).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Keep running' }))
    expect(api.apiPost).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel analysis' }))
    const dialogButton = within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel analysis' })
    fireEvent.click(dialogButton)
    await waitFor(() => expect(api.apiPost).toHaveBeenCalledWith('/api/analysis/a1/cancel', {}))
    expect(await screen.findAllByText('Cancelling…')).not.toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Cancelling…' })).toBeDisabled()
  })

  it('is disabled and reads Cancelling… when the server says a cancel was requested', async () => {
    routeApi([['/api/status/', runningStatus({ stage: 'cancelling', cancel_requested: true })], ['/api/analysis/a1', { ...runningDetail, cancel_requested: true }]])
    renderAnalysisDetail('a1')
    const btn = await screen.findByRole('button', { name: 'Cancelling…' })
    expect(btn).toBeDisabled()
  })

  it('shows a neutral Cancelled view with Run again, no failure details and no results', async () => {
    routeApi([['/api/analysis/a1', { ...runningDetail, status: 'cancelled', progress: 30, end_time: '2026-01-02T10:30:00Z', report_status: 'skipped' }]])
    api.apiPost.mockResolvedValue({ analysis_id: 'a2', job_id: 'a2', status: 'queued' })
    renderAnalysisDetail('a1')

    expect(await screen.findByText('Analysis cancelled')).toBeInTheDocument()
    expect(screen.queryByText('Technical details')).not.toBeInTheDocument()
    expect(screen.queryByText("The analysis couldn't finish.")).not.toBeInTheDocument()
    expect(screen.queryByText('Detections')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /report/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Run again' }))
    await waitFor(() =>
      expect(api.apiPost).toHaveBeenCalledWith('/api/analyze', expect.objectContaining({ media_id: 'm1' }))
    )
  })

  it('stops polling the status once it reports cancelled', async () => {
    vi.useFakeTimers()
    try {
      routeApi([
        ['/api/status/', runningStatus({ status: 'cancelled', stage: 'cancelled', cancel_requested: true })],
        ['/api/analysis/a1', runningDetail],
      ])
      renderAnalysisDetail('a1')
      await act(async () => { await vi.advanceTimersByTimeAsync(0) })
      await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
      const statusCalls = () => api.apiGet.mock.calls.filter(([p]) => p.startsWith('/api/status/')).length
      const before = statusCalls()
      expect(before).toBeGreaterThan(0)
      await act(async () => { await vi.advanceTimersByTimeAsync(30000) })
      expect(statusCalls()).toBe(before)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('AnalysisDetailView media length and resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows Video length (m:ss) next to Processing time and the resolution', async () => {
    api.apiGet.mockResolvedValue({
      ...doneDetail,
      media: { ...doneDetail.media, width: 1920, height: 1080, duration_seconds: 125.4, fps: 30, frame_count: 3762 },
    })
    renderAnalysisDetail('a1')
    expect(await screen.findByText('Video length')).toBeInTheDocument()
    expect(screen.getByText('2:05')).toBeInTheDocument()
    expect(screen.getByText('Processing time')).toBeInTheDocument()
    expect(screen.getByText(/1920 × 1080/)).toBeInTheDocument()
  })

  it('hides length and resolution when the metadata is null', async () => {
    api.apiGet.mockResolvedValue({
      ...doneDetail,
      media: { ...doneDetail.media, width: null, height: null, duration_seconds: null, fps: null, frame_count: null },
    })
    renderAnalysisDetail('a1')
    expect(await screen.findByText('Processing time')).toBeInTheDocument()
    expect(screen.queryByText('Video length')).not.toBeInTheDocument()
    expect(screen.queryByText(/×/)).not.toBeInTheDocument()
  })

  it('shows resolution but no length tile for images, and tolerates extra smoke keys', async () => {
    api.apiGet.mockResolvedValue({
      ...doneDetail,
      media: { ...doneDetail.media, media_type: 'image', width: 640, height: 480, duration_seconds: null },
      vehicles: [{ ...doneDetail.vehicles[0], smoke: { ...doneDetail.vehicles[0].smoke, mask_box: { x: 1, y: 2, width: 3, height: 4, frame_index: 0 } } }],
    })
    renderAnalysisDetail('a1')
    expect(await screen.findByText(/640 × 480/)).toBeInTheDocument()
    expect(screen.queryByText('Video length')).not.toBeInTheDocument()
  })
})

describe('AnalysisDetailView recoverable connection state (D2)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows a recoverable "connection problem" banner (not the terminal Analysis failed panel) once poll failures cross the threshold, and Retry clears it', async () => {
    api.apiGet.mockResolvedValue(runningDetail)

    const { store } = renderAnalysisDetail('a1')
    await screen.findByRole('progressbar')

    // Simulate the poll having accumulated enough consecutive transport
    // failures to cross POLL_FAILURE_THRESHOLD (3) — exactly what
    // `pollStatus.rejected` writes into `state.analysis.pollErrors`.
    store.dispatch({
      type: 'analysis/pollStatus/rejected',
      payload: { job_id: 'a1', detail: 'Network error', code: null, status: 0 },
      meta: { arg: 'a1' },
    })
    store.dispatch({
      type: 'analysis/pollStatus/rejected',
      payload: { job_id: 'a1', detail: 'Network error', code: null, status: 0 },
      meta: { arg: 'a1' },
    })
    store.dispatch({
      type: 'analysis/pollStatus/rejected',
      payload: { job_id: 'a1', detail: 'Network error', code: null, status: 0 },
      meta: { arg: 'a1' },
    })

    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent(/losing the connection/i)
    // Must never look like the terminal failure panel.
    expect(screen.queryByText(/^analysis failed$/i)).not.toBeInTheDocument()
    // The progress UI (this is still "running" as far as the pipeline goes)
    // must stay visible alongside the banner.
    expect(screen.getByRole('progressbar')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /retry/i }))
    expect(store.getState().analysis.pollErrors.a1).toBeUndefined()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  // Status requests hang, so the poller never lands a reading of its own:
  // every progress value these tests see is one they dispatched. Dispatches
  // go through act() so each render lands before the assertions run.
  const hangStatusPolls = () =>
    api.apiGet.mockImplementation((url) =>
      url.startsWith('/api/status/') ? new Promise(() => {}) : Promise.resolve(runningDetail)
    )
  const dispatchIn = (store, action) => act(() => {
    store.dispatch(action)
  })
  const livePoll = (store, progress, stage) =>
    dispatchIn(store, {
      type: 'analysis/pollStatus/fulfilled',
      payload: { job_id: 'a1', analysis_id: 'a1', status: 'running', progress, stage, started_at: runningDetail.start_time, ended_at: null },
      meta: { arg: 'a1' },
    })
  const failPolls = (store) =>
    [0, 1, 2].forEach(() =>
      dispatchIn(store, {
        type: 'analysis/pollStatus/rejected',
        payload: { job_id: 'a1', detail: 'Network error', code: null, status: 0 },
        meta: { arg: 'a1' },
      })
    )

  it('Retry keeps the last known progress and stage until the next status answer (never regresses)', async () => {
    hangStatusPolls()
    const { store } = renderAnalysisDetail('a1')
    await screen.findByRole('progressbar')

    livePoll(store, 45, 'segmenting')
    expect(await screen.findByText('Segmenting smoke…')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '45')

    failPolls(store)
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: /retry/i }))
    // The reconnecting poll is in flight; no new reading yet.
    dispatchIn(store, { type: 'analysis/pollStatus/pending', meta: { arg: 'a1' } })

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '45')
    expect(screen.getByText('Segmenting smoke…')).toBeInTheDocument()
    expect(screen.queryByText('Processing…')).not.toBeInTheDocument()

    livePoll(store, 50, 'segmenting')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
  })

  it('a missing live entry mid-run does not fall back to the page-load snapshot (45% must not drop to the detail value)', async () => {
    hangStatusPolls()
    const { store } = renderAnalysisDetail('a1')
    await screen.findByRole('progressbar')

    livePoll(store, 45, 'segmenting')
    await screen.findByText('Segmenting smoke…')

    // The tracked entry is dropped while the job is still running. The bar
    // must keep the last live reading, not runningDetail.progress (40) and
    // the generic "Processing" stage.
    dispatchIn(store, { type: 'analysis/clearPolling', payload: 'a1' })

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '45')
    expect(screen.getByText('Segmenting smoke…')).toBeInTheDocument()
  })
})

describe('AnalysisDetailView load failures', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('a 404 shows "Analysis not found" with no Retry button', async () => {
    api.apiGet.mockRejectedValue(
      new api.ApiError({ status: 404, code: 'analysis_not_found', detail: 'Analysis not found.' })
    )

    renderAnalysisDetail('gone')

    expect(await screen.findByText('Analysis not found')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /try again|retry/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to history/i })).toHaveAttribute('href', '/history')
  })

  it('a 500 shows the error state with a Retry button', async () => {
    api.apiGet.mockRejectedValue(new api.ApiError({ status: 500, code: null, detail: 'Server exploded.' }))

    renderAnalysisDetail('a1')

    expect(await screen.findByText("We couldn't load this analysis. Check your connection and try again.")).toBeInTheDocument()
    expect(screen.queryByText('Analysis not found')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })
})

describe('Analysis UX fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const manyVehicles = Array.from({ length: 60 }, (_, i) => ({
    vehicle_id: `v${i}`,
    vehicle_type: 'car',
    bounding_box: { x: 0, y: 0, w: 1, h: 1 },
    confidence: 0.9,
    frame_number: i,
    timestamp_seconds: i,
    smoke: i % 2 ? { smoke_id: `s${i}`, severity: 'high', intensity: 0.5 } : null,
  }))

  it('paginates the detections table with a count and a severity filter', async () => {
    api.apiGet.mockResolvedValue({ ...doneDetail, total_vehicles: 60, vehicles: manyVehicles })
    renderAnalysisDetail('a1')
    expect(await screen.findByText('Showing 1–25 of 60')).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(26)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Showing 26–50 of 60')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Filter detections by severity'), { target: { value: 'high' } })
    expect(screen.getByText('Showing 1–25 of 30')).toBeInTheDocument()
  })

  it('pluralises frames and hides frame/duration cards for stills', async () => {
    api.apiGet.mockResolvedValue({ ...doneDetail, frames_processed: 1 })
    const { unmount } = renderAnalysisDetail('a1')
    expect(await screen.findByText(/1 frame processed/)).toBeInTheDocument()
    unmount()
    api.apiGet.mockResolvedValue({ ...doneDetail, media: { ...doneDetail.media, media_type: 'image' } })
    renderAnalysisDetail('a1')
    await screen.findByText('Overall severity')
    expect(screen.queryByText('Processing time')).not.toBeInTheDocument()
    expect(screen.queryByText('Frames processed')).not.toBeInTheDocument()
  })

  it('shows a friendly failure with raw details in a disclosure', async () => {
    api.apiGet.mockResolvedValue({ ...runningDetail, status: 'failed', error_message: 'RuntimeError: CUDA out of memory.' })
    renderAnalysisDetail('a1')
    expect(await screen.findByText("The analysis couldn't finish.")).toBeInTheDocument()
    expect(screen.getByText(/ran out of memory/)).toBeInTheDocument()
    expect(screen.getByText('Technical details')).toBeInTheDocument()
    expect(screen.getByText('RuntimeError: CUDA out of memory.').closest('details')).not.toBeNull()
  })

  it('shows the staged pipeline and a Cancel button for a running analysis', async () => {
    api.apiGet.mockImplementation((path) =>
      path.startsWith('/api/status/')
        ? Promise.resolve({ job_id: 'a1', analysis_id: 'a1', status: 'running', progress: 50, stage: 'segmenting' })
        : Promise.resolve({ ...runningDetail, media: { ...runningDetail.media, media_type: 'image', url: '/media/x.jpg' } })
    )
    renderAnalysisDetail('a1')
    const steps = await screen.findByRole('list', { name: 'Analysis steps' })
    expect(steps.querySelector('[aria-current="step"]')).toHaveTextContent('Segmenting smoke')
    expect(screen.getByRole('button', { name: 'Cancel analysis' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Preview of clip.mp4/ })).toBeInTheDocument()
  })

  it('list: in-flight rows show dashes and a status pill, no raw status line', async () => {
    api.apiGet.mockImplementation((path) =>
      path.startsWith('/api/history')
        ? Promise.resolve({
            count: 1, page: 1, pages: 1, page_size: 20,
            results: [{
              analysis_id: 'r1', media: { filename: 'busy.mp4' }, status: 'running',
              total_vehicles: 0, avg_confidence: 0, overall_severity: null, preview_url: null,
            }],
          })
        : Promise.resolve({ count: 0, page: 1, pages: 1, page_size: 20, results: [] })
    )
    renderAnalysisIndex()
    await screen.findAllByText('busy.mp4')
    const row = screen.getAllByText('busy.mp4').map((e) => e.closest('tr')).find(Boolean)
    expect(row).not.toHaveTextContent('0.00')
    expect(row).toHaveTextContent('Running')
    expect(screen.queryByText(/^Status:/)).not.toBeInTheDocument()
  })
})

describe('AnalysisIndexView below sm (stacked cards)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.matchMedia = vi.fn().mockImplementation((q) => ({
      matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {},
    }))
  })
  afterEach(() => { delete window.matchMedia })

  it('renders cards instead of a table, with placeholders for unfinished rows and a View link', async () => {
    const rows = [
      { analysis_id: 'd1', status: 'done', total_vehicles: 4, total_smoke: 1, avg_confidence: 0.9, overall_severity: 'low', media: { filename: 'done.mp4' } },
      { analysis_id: 'q1', status: 'queued', media: { filename: 'waiting.mp4' } },
    ]
    api.apiGet.mockImplementation((path) => {
      if (path.startsWith('/api/status/')) return Promise.resolve({ job_id: 'q1', analysis_id: 'q1', status: 'queued', progress: 0 })
      return Promise.resolve({ count: 2, page: 1, pages: 1, page_size: 20, results: rows })
    })
    const { container } = renderAnalysisIndex({ analysis: preloadedAnalysisState() })
    await screen.findByText('done.mp4')
    expect(container.querySelector('table')).toBeNull()
    const cards = screen.getByRole('list', { name: 'Recent analyses' }).querySelectorAll('li')
    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveTextContent('0.90')
    expect(cards[1]).toHaveTextContent('waiting.mp4')
    expect(cards[1].querySelectorAll('dd')[0]).toHaveTextContent('—')
    expect(cards[1].querySelectorAll('dd')[1]).toHaveTextContent('—')
    expect(screen.getAllByRole('link', { name: 'View' })[0]).toHaveAttribute('href', '/analysis/d1')
  })
})

describe('AnalysisPage plate reading', () => {
  beforeEach(() => vi.clearAllMocks())

  const plate = (over = {}) => ({ text: 'LEA1234', display: 'LEA-1234', text_auto: 'LEA1234', year: null, year_auto: null, status: 'read', confidence: 0.9, source: 'auto', image: null, corrected_at: null, corrected_by: null, ...over })
  const plateDetail = (over = {}) => ({
    ...doneDetail,
    vehicles: [{ ...doneDetail.vehicles[0], identified_vehicle_id: 'iv1' }],
    identified_vehicles: [{ id: 'iv1', track_index: 0, vehicle_type: 'car', detections: 1, has_smoke: true, crop: null, plate: plate({ status: 'uncertain' }) }],
    plate_run: { status: 'ran', reason: '', counts: {} },
    report_stale: false,
    ...over,
  })

  it('shows an Identified vehicles list and a read-only Plate column with the uncertain chip', async () => {
    api.apiGet.mockResolvedValue(plateDetail())
    renderAnalysisDetail('a1')
    expect(await screen.findByRole('heading', { name: 'Identified vehicles' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Plate' })).toBeInTheDocument()
    // once in the list, once in the table
    expect(screen.getAllByText('LEA-1234')).toHaveLength(2)
    expect(screen.getAllByText('Check')).toHaveLength(2)
    // only the list is editable
    expect(screen.getAllByRole('button', { name: /edit plate/i })).toHaveLength(1)
  })

  it('an analysis from before the feature shows a dash and no list', async () => {
    api.apiGet.mockResolvedValue({ ...doneDetail, identified_vehicles: [], plate_run: { status: '', reason: '', counts: {} }, report_stale: false })
    renderAnalysisDetail('a1')
    expect(await screen.findByRole('heading', { name: 'Identified vehicles' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: /identified vehicles/i })).not.toBeInTheDocument()
  })

  it('shows the stale-report banner with a working regenerate action', async () => {
    api.apiGet.mockResolvedValue(plateDetail({ report: { report_id: 'r1', generated_at: 't' }, report_stale: true }))
    api.apiPost.mockResolvedValueOnce({ report_id: 'r2', generated_at: 't2' })
    renderAnalysisDetail('a1')
    const banner = await screen.findByRole('status', { name: /report out of date/i })
    expect(banner).toHaveTextContent(/plate was corrected/i)
    fireEvent.click(within(banner).getByRole('button', { name: /regenerate report/i }))
    await waitFor(() => expect(api.apiPost).toHaveBeenCalledWith('/api/analysis/a1/report', {}))
    await waitFor(() => expect(screen.queryByRole('status', { name: /report out of date/i })).not.toBeInTheDocument())
  })

  it('no banner when the report is current', async () => {
    api.apiGet.mockResolvedValue(plateDetail({ report: { report_id: 'r1', generated_at: 't' }, report_stale: false }))
    renderAnalysisDetail('a1')
    await screen.findByRole('heading', { name: 'Identified vehicles' })
    expect(screen.queryByRole('status', { name: /report out of date/i })).not.toBeInTheDocument()
  })

  it('shows the stale banner after correcting a plate in the page', async () => {
    api.apiGet.mockResolvedValue(plateDetail({ report: { report_id: 'r1', generated_at: 't' }, report_stale: false }))
    api.apiPatch.mockResolvedValueOnce({
      id: 'iv1', track_index: 0, vehicle_type: 'car', detections: 1, has_smoke: true, crop: null,
      plate: plate({ display: 'NEW-1', text: 'NEW1', source: 'officer', status: 'read' }),
    })
    renderAnalysisDetail('a1')
    fireEvent.click(await screen.findByRole('button', { name: /edit plate for car 1/i }))
    const input = screen.getByRole('textbox', { name: /plate for car 1/i })
    fireEvent.change(input, { target: { value: 'NEW-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('status', { name: /report out of date/i })).toBeInTheDocument()
    expect(screen.getAllByText('Corrected').length).toBeGreaterThan(0)
  })

  it('a skipped (non-smoking) vehicle row shows a dash, not "No plate found"', async () => {
    const skippedPlate = plate({ status: 'skipped', text: '', display: '' })
    api.apiGet.mockResolvedValue(plateDetail({
      vehicles: [
        { ...doneDetail.vehicles[0], identified_vehicle_id: 'iv1' },
        { ...doneDetail.vehicles[0], vehicle_id: 'v2', smoke: null, identified_vehicle_id: 'iv2' },
      ],
      identified_vehicles: [
        { id: 'iv1', track_index: 0, vehicle_type: 'car', detections: 1, has_smoke: true, crop: null, plate: plate({ status: 'read' }) },
        { id: 'iv2', track_index: 1, vehicle_type: 'car', detections: 1, has_smoke: false, crop: null, plate: skippedPlate },
      ],
    }))
    renderAnalysisDetail('a1')
    await screen.findByRole('heading', { name: 'Identified vehicles' })
    expect(screen.queryByText('No plate found')).not.toBeInTheDocument()
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[1]).toHaveTextContent('—')
    expect(rows[1]).toHaveTextContent('Plate not checked')
  })

  it('when plate reading was off, every table row shows a dash and no chip', async () => {
    const skipped = plate({ status: 'skipped', text: '', display: '' })
    api.apiGet.mockResolvedValue(plateDetail({
      plate_run: { status: 'off', reason: '', counts: {} },
      identified_vehicles: [{ id: 'iv1', track_index: 0, vehicle_type: 'car', detections: 1, has_smoke: true, crop: null, plate: skipped }],
    }))
    renderAnalysisDetail('a1')
    expect(await screen.findByText('Plate reading was switched off for this analysis.')).toBeInTheDocument()
    expect(screen.queryByText('No plate found')).not.toBeInTheDocument()
    for (const row of screen.getAllByRole('row').slice(1)) expect(row).toHaveTextContent('Plate not checked')
  })
})

describe('AnalysisPage smoke without a vehicle', () => {
  beforeEach(() => vi.clearAllMocks())

  const lone = (frame_number, intensity, severity) => ({
    ...doneDetail.vehicles[0],
    vehicle_id: `u${frame_number}`,
    vehicle_type: 'unidentified',
    vehicle_type_label: 'Vehicle not identified',
    identified_vehicle_id: null,
    confidence: null,
    frame_number,
    timestamp_seconds: frame_number / 15,
    smoke: { ...doneDetail.vehicles[0].smoke, intensity, severity },
  })
  const findingDetail = (over = {}) => ({
    ...doneDetail,
    total_vehicles: 0,
    total_smoke: 3,
    vehicles: [lone(30, 0.48, 'low'), lone(75, 0.76, 'high'), lone(105, 0.6, 'moderate')],
    identified_vehicles: [],
    plate_run: { status: 'ran', reason: '', counts: {} },
    preview_url: '/media/preview.jpg',
    annotated_frames: ['/media/frames/frame_000030.jpg', '/media/frames/frame_000075.jpg?sig=1'],
    ...over,
  })
  const card = async () => (await screen.findByRole('heading', { name: 'Smoke without a vehicle' })).closest('.card')

  it('is one entry with the picture of its strongest frame, and one row in the table', async () => {
    api.apiGet.mockResolvedValue(findingDetail())
    renderAnalysisDetail('a1')
    const entry = await card()
    expect(entry).toHaveTextContent('Vehicle not identified')
    expect(entry).toHaveTextContent('High0.76')
    expect(entry).toHaveTextContent('On 3 frames from 2.0s to 7.0s, strongest at 5.0s.')
    expect(within(entry).getByRole('img')).toHaveAttribute('src', expect.stringContaining('/media/frames/frame_000075.jpg'))

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Vehicle not identified75')
    expect(rows[0]).toHaveTextContent('High0.76')
    expect(screen.getByText('Showing 1–1 of 1')).toBeInTheDocument()

    fireEvent.click(within(entry).getByRole('button'))
    expect(screen.getByRole('img', { name: 'Annotated frame 2 of 2' })).toBeInTheDocument()
  })

  it('is found by the filter of each severity it has, not only of its strongest frame', async () => {
    api.apiGet.mockResolvedValue(findingDetail())
    renderAnalysisDetail('a1')
    await card()
    const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)
    const filter = screen.getByLabelText('Filter detections by severity')

    fireEvent.change(filter, { target: { value: 'moderate' } })
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toHaveTextContent('Vehicle not identified105')
    expect(screen.queryByText('No detections match this filter.')).not.toBeInTheDocument()

    fireEvent.change(filter, { target: { value: 'none' } })
    expect(screen.getByText('No detections match this filter.')).toBeInTheDocument()
  })

  it('is not called a smoking vehicle without a plate', async () => {
    api.apiGet.mockResolvedValue(findingDetail())
    renderAnalysisDetail('a1')
    expect(await screen.findByText('Smoke was found, but it could not be assigned to a vehicle.')).toBeInTheDocument()
  })

  it.each([
    ['No smoking vehicle was found.', [{ ...doneDetail.vehicles[0], smoke: null }]],
    ['No smoking vehicles with a plate to show.', doneDetail.vehicles],
  ])('says "%s" where the card lists nobody', async (text, vehicles) => {
    api.apiGet.mockResolvedValue(findingDetail({ vehicles }))
    renderAnalysisDetail('a1')
    expect(await screen.findByText(text)).toBeInTheDocument()
  })

  it('does not hide the vehicles beside it', async () => {
    const bus = { ...doneDetail.vehicles[0], vehicle_id: 'b1', vehicle_type: 'bus', vehicle_type_label: 'Bus', smoke: null }
    api.apiGet.mockResolvedValue(findingDetail({ vehicles: [bus, ...findingDetail().vehicles, { ...bus, vehicle_id: 'b2', frame_number: 110 }] }))
    renderAnalysisDetail('a1')
    await card()
    expect(within(screen.getByRole('table')).getAllByRole('row').slice(1).map((r) => r.firstChild.textContent)).toEqual(['Bus', 'Vehicle not identified', 'Bus'])
  })

  it('in a photo it has no times, and the main picture stands in for a missing one', async () => {
    api.apiGet.mockResolvedValue(findingDetail({
      media: { ...doneDetail.media, media_type: 'image' }, total_smoke: 1, vehicles: [lone(0, 0.6, 'moderate')], annotated_frames: [],
    }))
    renderAnalysisDetail('a1')
    const entry = await card()
    expect(entry).toHaveTextContent('Moderate0.60')
    expect(entry).not.toHaveTextContent('frame')
    expect(within(entry).getByRole('img')).toHaveAttribute('src', expect.stringContaining('/media/preview.jpg'))
  })

  it('there is no such card without such smoke', async () => {
    api.apiGet.mockResolvedValue(doneDetail)
    renderAnalysisDetail('a1')
    expect(await screen.findByRole('cell', { name: 'Car' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Smoke without a vehicle' })).not.toBeInTheDocument()
  })
})

describe('original video playback on a result', () => {
  const show = async (detail) => {
    api.apiGet.mockImplementation((path) =>
      Promise.resolve(path.includes('/api/status/') ? { job_id: 'a1', analysis_id: 'a1', status: 'done', progress: 100 } : detail))
    const utils = renderAnalysisDetail('a1')
    await screen.findByRole('heading', { name: 'Detections' })
    return utils
  }
  const video = () => document.querySelector('video')
  const openVideo = () => fireEvent.click(screen.getByRole('button', { name: 'Original video' }))
  const fallback = /cannot be played in this browser/i

  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.unstubAllGlobals())

  it('plays the upload with native controls, labelled as unmarked, and never autoplays', async () => {
    await show(doneDetailWithFrames)
    expect(video()).toBeNull()
    openVideo()
    expect(video()).toHaveAttribute('src', expect.stringContaining('/media/x.mp4'))
    expect(video().controls).toBe(true)
    expect(video().autoplay).toBe(false)
    expect(screen.getByText(/as uploaded, without smoke marks/i)).toBeInTheDocument()
  })

  it('is not offered for a still image', async () => {
    await show({ ...doneDetailWithFrames, media: { ...doneDetail.media, media_type: 'image' } })
    expect(screen.queryByRole('button', { name: 'Original video' })).not.toBeInTheDocument()
  })

  it('says so when the browser cannot play the file, and the frames keep working', async () => {
    await show(doneDetailWithFrames)
    openVideo()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    fireEvent.error(video())
    expect(await screen.findByText(fallback)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Marked-up frame' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open annotated frame viewer' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('refetches once when the link fails and plays the freshly signed one', async () => {
    let url = '/media/x.mp4?exp=1'
    api.apiGet.mockImplementation((path) =>
      Promise.resolve(path.includes('/api/status/')
        ? { job_id: 'a1', analysis_id: 'a1', status: 'done', progress: 100 }
        : { ...doneDetail, media: { ...doneDetail.media, url } }))
    renderAnalysisDetail('a1')
    await screen.findByRole('heading', { name: 'Detections' })
    openVideo()
    url = '/media/x.mp4?exp=2'
    fireEvent.error(video())
    await waitFor(() => expect(video()).toHaveAttribute('src', expect.stringContaining('exp=2')))
  })

  it('seeks to a detection time when it is clicked', async () => {
    await show(doneDetailWithFrames)
    fireEvent.click(screen.getByRole('button', { name: 'Play the original video from 1.2s' }))
    expect(video()).not.toBeNull()
    Object.defineProperty(video(), 'videoWidth', { value: 640 })
    fireEvent.loadedMetadata(video())
    expect(video().currentTime).toBe(1.2)
  })

  it('keeps the current position, not the clicked time, across views', async () => {
    await show(doneDetailWithFrames)
    fireEvent.click(screen.getByRole('button', { name: 'Play the original video from 1.2s' }))
    Object.defineProperty(video(), 'videoWidth', { value: 640 })
    fireEvent.loadedMetadata(video())
    video().currentTime = 7
    fireEvent.timeUpdate(video())
    fireEvent.click(screen.getByRole('button', { name: 'Marked-up frame' }))
    openVideo()
    Object.defineProperty(video(), 'videoWidth', { value: 640 })
    fireEvent.loadedMetadata(video())
    expect(video().currentTime).toBe(7)
  })

  it.each([
    ['the server cannot be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the server answers with an error', () => Promise.resolve({ ok: false, status: 503 })],
  ])('offers a retry, not a format message, when %s', async (_, probe) => {
    await show(doneDetailWithFrames)
    openVideo()
    vi.stubGlobal('fetch', vi.fn(probe))
    fireEvent.error(video())
    expect(await screen.findByText(/couldn.t be loaded/i)).toBeInTheDocument()
    expect(screen.queryByText(fallback)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(video()).not.toBeNull()
  })
})

describe('AnalysisDetailView backup smoke detector notice', () => {
  const sentence = 'This file was checked with the backup smoke detector, which is less accurate.'

  async function show(smokeDetector) {
    api.apiGet.mockResolvedValue({ ...doneDetail, smoke_detector: smokeDetector })
    renderAnalysisDetail('a1')
    await screen.findByText('Overall severity')
  }

  it('says so, with the server note', async () => {
    await show({ source: 'dbnet', backup: true, note: 'The main detector was not available.' })
    const notice = screen.getByTestId('backup-detector-notice')
    expect(notice).toHaveAttribute('role', 'status')
    expect(notice.textContent).toBe(`${sentence} The main detector was not available.`)
  })

  it('says so without a note', async () => {
    await show({ source: 'classical', backup: true, note: '' })
    expect(screen.getByTestId('backup-detector-notice').textContent).toBe(sentence)
  })

  it('shows only the note when the main detector ran', async () => {
    await show({ source: 'smoke_map', backup: true, note: 'The vehicle detector was not available.' })
    const notice = screen.getByTestId('backup-detector-notice')
    expect(notice.textContent).toBe('The vehicle detector was not available.')
    expect(notice.textContent).not.toContain(sentence)
  })

  it('shows no notice when the main detector ran and there is no note', async () => {
    await show({ source: 'smoke_map', backup: true, note: '' })
    expect(screen.queryByTestId('backup-detector-notice')).not.toBeInTheDocument()
  })

  it.each([
    ['null', null],
    ['missing', undefined],
    ['not a backup', { source: 'smoke_map', backup: false, note: '' }],
  ])('shows nothing when the detector information is %s', async (_, smokeDetector) => {
    await show(smokeDetector)
    expect(screen.queryByTestId('backup-detector-notice')).not.toBeInTheDocument()
  })

  it('shows the note alone when the smoke map ran without the movement step', async () => {
    await show({ source: 'smoke_map', backup: false, note: 'The step that looks at movement did not run, so faint smoke may be missed.' })
    const notice = screen.getByTestId('backup-detector-notice')
    expect(notice.textContent).toBe('The step that looks at movement did not run, so faint smoke may be missed.')
    expect(notice.textContent).not.toContain('backup smoke detector')
  })

  it('shows no notice when there is no backup and the note is empty', async () => {
    await show({ source: 'smoke_map', backup: false, note: '' })
    expect(screen.queryByTestId('backup-detector-notice')).not.toBeInTheDocument()
  })
})
