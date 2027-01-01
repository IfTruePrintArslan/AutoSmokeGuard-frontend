import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter, Routes, Route, useParams, useNavigate } from 'react-router-dom'
import UploadPage from '../UploadPage'
import analysisReducer from '../../features/analysis/analysisSlice'
import uploadReducer from '../../features/upload/uploadSlice'
import settingsReducer from '../../features/settings/settingsSlice'
import uiReducer from '../../features/ui/uiSlice'
import * as api from '../../lib/api'

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiPost: vi.fn(),
    // Never resolves — these tests don't care about the real upload
    // lifecycle, only about what gets queued client-side.
    apiUpload: vi.fn(() => new Promise(() => {})),
  }
})

function renderUploadPage(preloadedState = {}) {
  const store = configureStore({
    reducer: {
      analysis: analysisReducer,
      upload: uploadReducer,
      settings: settingsReducer,
      ui: uiReducer,
    },
    preloadedState,
  })
  const utils = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/upload']}>
        <UploadPage />
      </MemoryRouter>
    </Provider>
  )
  return { store, ...utils }
}

function makeFile(name, sizeBytes, type = 'video/mp4') {
  return new File([new Uint8Array(sizeBytes)], name, { type })
}

// Renders UploadPage with real routes so a navigate() call is observable.
function renderUploadWithRoutes() {
  function AnalysisProbe() {
    const { analysis_id } = useParams()
    return <div>ANALYSIS PAGE {analysis_id}</div>
  }
  function AnalysisIndexProbe() {
    return <div>ANALYSIS INDEX</div>
  }
  const store = configureStore({
    reducer: {
      analysis: analysisReducer,
      upload: uploadReducer,
      settings: settingsReducer,
      ui: uiReducer,
    },
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/upload']}>
        <Routes>
          <Route path="/upload" element={<UploadPage />} />
          <Route path="/analysis/:analysis_id" element={<AnalysisProbe />} />
          <Route path="/analysis" element={<AnalysisIndexProbe />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  )
  return { store }
}

// A 409 exactly as API_CONTRACT.md describes it: the standard envelope plus
// analysis_id / job_id / status naming the run already in flight.
function inProgress409(analysisId) {
  return new api.ApiError({
    status: 409,
    code: 'analysis_in_progress',
    detail: 'An analysis is already in progress for this media.',
    body: { detail: 'An analysis is already in progress for this media.', code: 'analysis_in_progress', analysis_id: analysisId, job_id: analysisId, status: 'running' },
  })
}

describe('UploadPage', () => {
  it('does not promise a processing time it cannot know', () => {
    renderUploadPage({
      upload: {
        items: [{ id: 'c1', media_id: 'm1', name: 'clip.mp4', size: 10, status: 'uploaded', progress: 100 }],
      },
    })

    expect(screen.getByText(/1 ready file\./)).toBeInTheDocument()
    expect(screen.queryByText(/2 min/)).not.toBeInTheDocument()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    api.apiGet.mockResolvedValue({
      allowed_image_formats: ['jpg', 'png'],
      allowed_video_formats: ['mp4'],
      max_upload_mb: 512,
    })
  })

  it('surfaces a same-selection name+size collision as an explicit rejected row and a toast, instead of silently discarding it (D23)', async () => {
    const { store } = renderUploadPage()

    const input = document.querySelector('input[type="file"]')
    // Two different cameras' clips that happen to share a name and byte
    // size — exactly the false-positive collision D23 describes.
    const fileA = makeFile('clip.mp4', 1024)
    const fileB = makeFile('clip.mp4', 1024)

    fireEvent.change(input, { target: { files: [fileA, fileB] } })

    // Both rows exist — the second file was never silently dropped.
    const rows = await screen.findAllByText('clip.mp4')
    expect(rows).toHaveLength(2)
    expect(
      await screen.findByText(/this file is already in the queue \(same name and size\)/i)
    ).toBeInTheDocument()

    // And it's surfaced loudly (a toast), not just a quiet queue row.
    await waitFor(() =>
      expect(
        store.getState().ui.toasts.some((t) => /skipped "clip\.mp4"/i.test(t.message))
      ).toBe(true)
    )
  })

  it('shows a conservative-limit banner (not the old optimistic default) when settings failed to load (D23)', async () => {
    // UploadPage dispatches its own `fetchSettings()` on mount — mock that
    // call itself failing, rather than relying on stale preloaded state,
    // which the mount-time dispatch would immediately overwrite anyway.
    api.apiGet.mockReset()
    api.apiGet.mockRejectedValue(new Error('Network error'))

    renderUploadPage()

    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent(/upload limits could not be loaded/i)
    expect(banner).toHaveTextContent('512 MB')
    expect(document.body.textContent).not.toMatch(/2 GB/)
  })

  const withRuntime = (runtime) =>
    api.apiGet.mockResolvedValue({
      allowed_image_formats: ['jpg'], allowed_video_formats: ['mp4'], max_upload_mb: 512,
      runtime,
    })

  // The read-only box that a model label names.
  const modelRow = (label) => {
    const heading = screen.getByText(label, { selector: 'label' })
    return document.querySelector(`[aria-labelledby="${heading.id}"]`)
  }

  const MOTION_HELP = 'Chosen by the system. Videos may also use a motion model and a second vehicle detector.'
  const PLAIN_HELP = 'Chosen by the system.'
  // A row can read "Chosen by the system" too, so the help text has its own query.
  const helpText = () => screen.getByTestId('model-help').textContent

  it.each([
    ['yolo11n', 'YOLO11n'],
    ['yolov8n', 'YOLOv8n'],
    ['rtdetr-l', 'rtdetr-l'],
  ])('shows the detector from /api/settings runtime.detector_model (%s -> %s)', async (id, label) => {
    withRuntime({ detector_model: id })
    renderUploadPage()
    await waitFor(() => expect(modelRow('Vehicle detection')).toHaveTextContent(label))
  })

  it('names the smoke model and the vehicle model in separate rows', async () => {
    withRuntime({ smoke_detector: 'Smoke map (DINOv3)', smoke_map: true, detector_model: 'yolo11s' })
    renderUploadPage()
    await waitFor(() => expect(modelRow('Smoke detection')).toHaveTextContent('Smoke map (DINOv3)'))
    expect(modelRow('Vehicle detection')).toHaveTextContent('YOLO11s')
    expect(helpText()).toBe(MOTION_HELP)
    expect(screen.queryByText('Detection model')).not.toBeInTheDocument()
  })

  it('names the backup smoke detector when the server reports it, and mentions no video extras', async () => {
    withRuntime({ smoke_detector: 'Backup: SmokeUNet', smoke_map: false, detector_model: 'yolo11n' })
    renderUploadPage()
    await waitFor(() => expect(modelRow('Smoke detection')).toHaveTextContent('Backup: SmokeUNet'))
    expect(helpText()).toBe(PLAIN_HELP)
    expect(document.body.textContent).not.toMatch(/motion model|second vehicle detector/)
  })

  it.each([
    [{ smoke_map: true }, 'Smoke map (DINOv3)'],
    [{ smoke_map: false }, 'Backup: SmokeUNet'],
    [{ smoke_detector: '' }, 'Chosen by the system'],
    [{}, 'Chosen by the system'],
  ])('names the smoke model of an older server as the Settings page does (%o)', async (runtime, label) => {
    withRuntime({ ...runtime, detector_model: 'yolo11n' })
    renderUploadPage()
    // The vehicle name shows that the settings have arrived.
    await waitFor(() => expect(modelRow('Vehicle detection')).toHaveTextContent('YOLO11n'))
    expect(modelRow('Smoke detection')).toHaveTextContent(label)
  })

  it('guesses neither model while the settings are missing', async () => {
    api.apiGet.mockRejectedValue(new Error('Network error'))
    renderUploadPage()
    await screen.findByRole('alert')
    expect(modelRow('Smoke detection')).toHaveTextContent('Chosen by the system')
    expect(modelRow('Vehicle detection')).toHaveTextContent('Chosen by the system')
    expect(helpText()).toBe(PLAIN_HELP)
  })

  it('names no vehicle model when the backend does not expose detector_model', async () => {
    withRuntime({ smoke_detector: 'Smoke map (DINOv3)', smoke_map: true })
    renderUploadPage()
    await waitFor(() => expect(modelRow('Smoke detection')).toHaveTextContent('Smoke map (DINOv3)'))
    expect(modelRow('Vehicle detection')).toHaveTextContent('Chosen by the system')
    expect(document.body.textContent).not.toMatch(/YOLO/)
  })

  it('does not offer a fake multi-model choice, and drops the two toggles that do nothing (D27)', async () => {
    withRuntime({ smoke_detector: 'Smoke map (DINOv3)', smoke_map: true, detector_model: 'yolo11s' })
    renderUploadPage()

    await screen.findByText('YOLO11s')

    // The old <Select aria-label="Detection model"> (Radix renders
    // role="combobox") implied three real choices; only one model ever
    // actually ran server-side.
    expect(screen.queryByRole('combobox', { name: /detection|model/i })).not.toBeInTheDocument()

    expect(screen.queryByText(/only one detection model/i)).not.toBeInTheDocument()
    expect(helpText()).toBe(MOTION_HELP)
    expect(screen.getByLabelText('Auto-generate PDF report')).toBeInTheDocument()
    expect(screen.queryByLabelText(/license plate redaction/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/night-mode enhancement/i)).not.toBeInTheDocument()
  })

  it('labels the sensitivity slider "Low" at the 0 end and "Strict" at the 100 end, agreeing with the ascending strictness mapping (shared decision)', async () => {
    renderUploadPage()

    await screen.findByText('Analysis settings')

    const slider = screen.getByRole('slider', { name: /smoke sensitivity/i })
    expect(slider).toHaveAttribute('aria-valuemin', '0')
    expect(slider).toHaveAttribute('aria-valuemax', '100')

    // Left-to-right DOM order of the three track labels must be Low, then
    // Balanced, then Strict — "Low" (0, loosest) must never end up on the
    // high/strict end again (that's the exact D9/shared-decision defect).
    const labels = screen.getAllByText(/^(Low|Balanced|Strict)$/)
    expect(labels.map((l) => l.textContent)).toEqual(['Low', 'Balanced', 'Strict'])

    expect(screen.getByText('Strict reports only strong, clearly visible smoke, with fewer false alarms. Low also reports weak smoke.')).toBeInTheDocument()
  })

  describe('upload dropzone keyboard and pointer access (B-L7-12)', () => {
    it('is a non-interactive group with exactly one focusable control, the browse button', async () => {
      renderUploadPage()

      const zone = await screen.findByRole('group', { name: 'Upload media' })
      // No interactive role or tab stop on the container itself: that is what
      // made axe report nested-interactive around the browse control.
      expect(zone).not.toHaveAttribute('role', 'button')
      expect(zone).not.toHaveAttribute('tabindex')
      expect(zone.querySelectorAll('[role="button"], [tabindex]')).toHaveLength(0)

      const browse = within(zone).getByRole('button', { name: 'browse media' })
      expect(browse.tagName).toBe('BUTTON')
      expect(browse).toHaveAttribute('type', 'button')
      expect(browse).not.toHaveAttribute('tabindex', '-1')
    })

    it('opens the file picker from the browse button (keyboard-activatable native button)', async () => {
      renderUploadPage()

      const input = document.querySelector('input[type="file"]')
      const pickerSpy = vi.spyOn(input, 'click').mockImplementation(() => {})
      const browse = await screen.findByRole('button', { name: 'browse media' })

      fireEvent.click(browse)

      expect(pickerSpy).toHaveBeenCalledTimes(1)
      pickerSpy.mockRestore()
    })

    it('still opens the file picker when the dropzone itself is clicked', async () => {
      renderUploadPage()

      const input = document.querySelector('input[type="file"]')
      const pickerSpy = vi.spyOn(input, 'click').mockImplementation(() => {})
      const zone = await screen.findByRole('group', { name: 'Upload media' })

      fireEvent.click(zone)

      expect(pickerSpy).toHaveBeenCalledTimes(1)
      pickerSpy.mockRestore()
    })

    it('still accepts a drag-and-drop of files onto the dropzone', async () => {
      const { store } = renderUploadPage()
      const zone = await screen.findByRole('group', { name: 'Upload media' })

      fireEvent.drop(zone, { dataTransfer: { files: [makeFile('dropped.mp4', 1024)] } })

      expect(await screen.findByText('dropped.mp4')).toBeInTheDocument()
      expect(store.getState().upload.items.some((i) => i.name === 'dropped.mp4')).toBe(true)
    })
  })

  describe('Start analysis when the media already has a run in flight (B-L3-6)', () => {
    it('navigates to the running analysis for a single file instead of reporting a failure', async () => {
      api.apiUpload.mockResolvedValueOnce({ media_id: 'm1' })
      api.apiPost.mockRejectedValueOnce(inProgress409('a-running'))
      const { store } = renderUploadWithRoutes()

      fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [makeFile('clip.mp4', 1024)] } })
      const start = await screen.findByRole('button', { name: 'Start analysis' })
      await waitFor(() => expect(start).toBeEnabled())

      fireEvent.click(start)

      expect(await screen.findByText('ANALYSIS PAGE a-running')).toBeInTheDocument()
      const toasts = store.getState().ui.toasts.map((t) => t.message)
      expect(toasts.some((m) => /failed to start/i.test(m))).toBe(false)
      expect(toasts.some((m) => /already being analyzed/i.test(m))).toBe(true)
    })

    it('counts a 409 as started-elsewhere for multiple files and includes it in the /analysis navigation', async () => {
      api.apiUpload
        .mockResolvedValueOnce({ media_id: 'm1' })
        .mockResolvedValueOnce({ media_id: 'm2' })
      api.apiPost
        .mockResolvedValueOnce({ job_id: 'a-new', analysis_id: 'a-new', status: 'queued', message: 'ok' })
        .mockRejectedValueOnce(inProgress409('a-running'))
      const { store } = renderUploadWithRoutes()

      fireEvent.change(document.querySelector('input[type="file"]'), {
        target: { files: [makeFile('a.mp4', 1024), makeFile('b.mp4', 2048)] },
      })
      const start = await screen.findByRole('button', { name: 'Start analysis' })
      await waitFor(() => expect(start).toBeEnabled())

      fireEvent.click(start)

      expect(await screen.findByText('ANALYSIS INDEX')).toBeInTheDocument()
      const toasts = store.getState().ui.toasts.map((t) => t.message)
      expect(toasts.some((m) => /failed to start/i.test(m))).toBe(false)
    })
  })

  it('initialises the panel from system settings, shows "Using system defaults", and Custom + Reset after a change (B-L6-4)', async () => {
    api.apiGet.mockResolvedValue({
      allowed_image_formats: ['jpg'], allowed_video_formats: ['mp4'], max_upload_mb: 512,
      smoke_mask_threshold: 0.7, frame_sample_rate: 10, auto_generate_pdf: false,
    })
    const { store } = renderUploadPage()
    expect(await screen.findByText('Using system defaults')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('slider', { name: /smoke sensitivity/i })).toHaveAttribute('aria-valuenow', '90')
    )
    expect(screen.getByLabelText('Auto-generate PDF report')).not.toBeChecked()
    expect(store.getState().analysis.settings.sensitivity).toBeNull()

    fireEvent.click(screen.getByLabelText('Auto-generate PDF report'))
    expect(await screen.findByText('Custom')).toBeInTheDocument()
    expect(store.getState().analysis.settings.autoPdf).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /reset to defaults/i }))
    expect(await screen.findByText('Using system defaults')).toBeInTheDocument()
    expect(store.getState().analysis.settings.autoPdf).toBeNull()
  })
})

describe('UploadPage dropzone copy by pointer type (UX-22)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.apiGet.mockResolvedValue({
      allowed_image_formats: ['jpg', 'png'],
      allowed_video_formats: ['mp4'],
      max_upload_mb: 512,
    })
  })

  afterEach(() => {
    delete window.matchMedia
  })

  function mockPointer(coarse) {
    window.matchMedia = (query) => ({
      matches: coarse && query === '(pointer: coarse)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    })
  }

  it('says "Tap to choose media" on a touch (coarse pointer) device', () => {
    mockPointer(true)
    renderUploadPage()
    expect(screen.getByRole('heading', { name: 'Tap to choose media' })).toBeInTheDocument()
    expect(screen.queryByText('Drag & drop traffic media')).not.toBeInTheDocument()
    expect(screen.getByText(/from your device/)).toBeInTheDocument()
    expect(screen.queryByText(/from your computer/)).not.toBeInTheDocument()
  })

  it('states the per-file limit as a plain sentence, without a leading separator', () => {
    mockPointer(false)
    renderUploadPage()
    expect(screen.getByText('Up to 512 MB per file')).toBeInTheDocument()
  })

  it('keeps the drag-and-drop copy on a fine (mouse) pointer', () => {
    mockPointer(false)
    renderUploadPage()
    expect(screen.getByRole('heading', { name: 'Drag & drop traffic media' })).toBeInTheDocument()
  })
})

describe('starting analyses does not restart files already started', () => {
  const ready = (n) => ({ id: `c${n}`, media_id: `m${n}`, name: `f${n}.mp4`, size: n, status: 'uploaded', progress: 100 })
  const startedMedia = () => api.apiPost.mock.calls.map(([, body]) => body.media_id)
  const queued = (store) => store.getState().upload.items.map((i) => i.media_id)
  const start = () => fireEvent.click(screen.getByRole('button', { name: 'Start analysis' }))
  const accept = (body) => Promise.resolve({ job_id: `a-${body.media_id}`, analysis_id: `a-${body.media_id}`, status: 'queued' })

  function renderQueue(count) {
    const store = configureStore({
      reducer: { analysis: analysisReducer, upload: uploadReducer, settings: settingsReducer, ui: uiReducer },
      preloadedState: { upload: { items: Array.from({ length: count }, (_, i) => ready(i + 1)) } },
    })
    function Result() {
      const { analysisId } = useParams()
      const navigate = useNavigate()
      return <button onClick={() => navigate('/upload')}>{analysisId ? `RESULT ${analysisId}` : 'LIST'}</button>
    }
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/upload']}>
          <Routes>
            <Route path="/upload" element={<UploadPage />} />
            <Route path="/analysis/:analysisId" element={<Result />} />
            <Route path="/analysis" element={<Result />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )
    return store
  }

  beforeEach(() => {
    vi.clearAllMocks()
    api.apiPost.mockImplementation((path, body) => accept(body))
  })

  it('takes one started file out of the queue and opens its result', async () => {
    const store = renderQueue(1)
    start()
    expect(await screen.findByText('RESULT a-m1')).toBeInTheDocument()
    expect(queued(store)).toEqual([])
  })

  it('takes several started files out of the queue', async () => {
    const store = renderQueue(3)
    start()
    expect(await screen.findByText('LIST')).toBeInTheDocument()
    expect(queued(store)).toEqual([])
  })

  it('keeps only the file that failed, so it can be retried', async () => {
    api.apiPost.mockImplementation((path, body) =>
      body.media_id === 'm2' ? Promise.reject(new api.ApiError({ status: 500, detail: 'boom' })) : accept(body))
    const store = renderQueue(3)
    start()
    expect(await screen.findByText('LIST')).toBeInTheDocument()
    expect(queued(store)).toEqual(['m2'])
  })

  it('keeps the file when the only start fails', async () => {
    api.apiPost.mockRejectedValue(new api.ApiError({ status: 500, detail: 'boom' }))
    const store = renderQueue(1)
    start()
    await waitFor(() => expect(store.getState().ui.toasts).toHaveLength(1))
    expect(queued(store)).toEqual(['m1'])
  })

  it('takes out a file that is already being analyzed', async () => {
    api.apiPost.mockRejectedValue(inProgress409('running-1'))
    const store = renderQueue(1)
    start()
    expect(await screen.findByText('RESULT running-1')).toBeInTheDocument()
    expect(queued(store)).toEqual([])
  })

  it('opens the new result after going back and adding another file', async () => {
    const store = renderQueue(1)
    start()
    fireEvent.click(await screen.findByText('RESULT a-m1'))
    act(() => { store.dispatch({ type: 'upload/addFiles', payload: [ready(2)] }) })
    api.apiPost.mockClear()
    start()
    expect(await screen.findByText('RESULT a-m2')).toBeInTheDocument()
    expect(startedMedia()).toEqual(['m2'])
  })
})

