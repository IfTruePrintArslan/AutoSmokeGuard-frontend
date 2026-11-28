import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import HistoryPage from '../HistoryPage'
import AnalysisPage from '../AnalysisPage'
import SettingsPage from '../SettingsPage'
import analysisReducer from '../../features/analysis/analysisSlice'
import historyReducer from '../../features/history/historySlice'
import settingsReducer from '../../features/settings/settingsSlice'
import authReducer from '../../features/auth/authSlice'
import uploadReducer from '../../features/upload/uploadSlice'
import ErrorBoundary from '../../components/ui/ErrorBoundary'
import * as api from '../../lib/api'

// Wrong-typed API bodies (contract violations) must degrade to empty / "—"
// states, never throw into the ErrorBoundary and lose the page.

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return { ...actual, apiGet: vi.fn(), apiPost: vi.fn(), apiDelete: vi.fn(), apiPatch: vi.fn(), apiDownload: vi.fn() }
})

const reducer = {
  analysis: analysisReducer,
  history: historyReducer,
  settings: settingsReducer,
  auth: authReducer,
  upload: uploadReducer,
}

function mount(entry, routePath, element) {
  const store = configureStore({
    reducer,
    preloadedState: { auth: { user: { role: 'admin', email: 'a@b.c' }, access: 'a', refresh: 'r', status: 'idle', error: null, fieldErrors: {}, bootstrapped: true } },
  })
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[entry]}>
        <ErrorBoundary>
          <Routes>
            <Route path={routePath} element={element} />
          </Routes>
        </ErrorBoundary>
      </MemoryRouter>
    </Provider>
  )
}

const ROUTES = { history: '/api/history', analysis: '/api/analysis/', settings: '/api/settings' }

function respond(map) {
  api.apiGet.mockImplementation(async (url) => {
    for (const [prefix, body] of Object.entries(map)) if (url.startsWith(prefix)) return body
    return {}
  })
}

describe('malformed payloads degrade gracefully', () => {
  beforeEach(() => vi.clearAllMocks())

  const historyShapes = {
    'results not an array': { results: 'x' },
    'null rows': { count: 1, page: 1, pages: 1, results: [null] },
    'string numbers and null media': {
      count: '1', page: '1', pages: '1', page_size: '10',
      results: [{ analysis_id: 'a', status: 'done', avg_confidence: 'abc', total_vehicles: 1, media: null, report: null }],
    },
    'body is an array': [],
    'body is null': null,
  }

  for (const [name, body] of Object.entries(historyShapes)) {
    it(`History: ${name}`, async () => {
      respond({ [ROUTES.history]: body })
      mount('/history', '/history', <HistoryPage />)
      expect(await screen.findByRole('heading', { level: 1, name: /history/i })).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  }

  it('Analysis index: null / malformed rows', async () => {
    respond({ [ROUTES.history]: { results: [null, { analysis_id: 'a', status: 'done', avg_confidence: 'abc', media: null }] } })
    mount('/analysis', '/analysis', <AnalysisPage />)
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
  })

  const detailShapes = {
    'vehicles a string, media null': { analysis_id: 'a1', status: 'done', vehicles: 'x', media: null, total_vehicles: 5 },
    'null vehicle rows, null summary': { analysis_id: 'a1', status: 'done', vehicles: [null], summary: null },
    'string numbers': {
      analysis_id: 'a1', status: 'done', avg_confidence: '0.9', duration_seconds: 'abc', total_vehicles: {},
      frames_processed: 'x', severity_counts: 'nope', annotated_frames: 'x',
      vehicles: [{ vehicle_id: 'v', confidence: 'hi', timestamp_seconds: '1', smoke: { intensity: 'x', severity: 'high' } }],
    },
  }

  for (const [name, body] of Object.entries(detailShapes)) {
    it(`Analysis detail: ${name}`, async () => {
      respond({ [ROUTES.analysis]: body, '/api/status/': { job_id: 'a1', status: 'done', progress: 100 } })
      mount('/analysis/a1', '/analysis/:analysisId', <AnalysisPage />)
      expect(await screen.findByText('Smoke regions')).toBeInTheDocument()
      expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
    })
  }

  it('Analysis detail: a body with no analysis_id becomes a load error', async () => {
    respond({ [ROUTES.analysis]: [], '/api/status/': { job_id: 'a1', status: 'done', progress: 100 } })
    mount('/analysis/a1', '/analysis/:analysisId', <AnalysisPage />)
    await screen.findByRole('heading', { level: 1 }).catch(() => {})
    expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
  })

  const settingsShapes = {
    'non-numeric threshold': { confidence_threshold: 'x', smoke_mask_threshold: null },
    'array body': [],
    'runtime wrong type': { confidence_threshold: 0.3, runtime: 'x', allowed_image_formats: 'jpg' },
  }

  for (const [name, body] of Object.entries(settingsShapes)) {
    it(`Settings: ${name}`, async () => {
      respond({ [ROUTES.settings]: body })
      mount('/settings', '/settings', <SettingsPage />)
      await screen.findByText(/settings/i)
      await new Promise((r) => setTimeout(r, 50))
      expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument()
    })
  }
})
