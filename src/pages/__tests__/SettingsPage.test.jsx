import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter, RouterProvider, createMemoryRouter, Link } from 'react-router-dom'
import SettingsPage from '../SettingsPage'
import authReducer from '../../features/auth/authSlice'
import settingsReducer from '../../features/settings/settingsSlice'
import uiReducer from '../../features/ui/uiSlice'
import * as api from '../../lib/api'

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiPatch: vi.fn(),
  }
})

const settingsPayload = {
  allowed_image_formats: ['jpg', 'png'],
  allowed_video_formats: ['mp4'],
  max_upload_mb: 512,
  confidence_threshold: 0.35,
  smoke_mask_threshold: 0.5,
  severity_low_max: 0.5,
  severity_moderate_max: 0.65,
  frame_sample_rate: 5,
  auto_generate_pdf: true,
  max_video_seconds: 300,
  plate_reading_enabled: true,
  plate_confidence_threshold: 0.6,
  updated_at: '2026-01-01T00:00:00Z',
  updated_by: null,
  runtime: null,
}

function renderSettingsPage(role) {
  const store = configureStore({
    reducer: { auth: authReducer, settings: settingsReducer, ui: uiReducer },
    preloadedState: {
      auth: {
        user: {
          user_id: 1,
          email: 'a@b.com',
          full_name: 'A B',
          role,
          created_at: '2025-01-01T00:00:00Z',
        },
        access: 'a',
        refresh: 'r',
        status: 'idle',
        error: null,
        fieldErrors: {},
        bootstrapped: true,
      },
    },
  })
  const utils = render(
    <Provider store={store}>
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    </Provider>
  )
  return { store, ...utils }
}

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('a non-admin sees disabled inputs and no Save button', async () => {
    api.apiGet.mockResolvedValueOnce(settingsPayload)

    renderSettingsPage('user')

    expect(await screen.findByText('Only administrators can change system settings.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /save changes/i })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Max upload size')).toBeDisabled()
    expect(screen.getByLabelText('Frame sample rate')).toBeDisabled()
  })

  it('an admin sees enabled inputs and a Save button', async () => {
    api.apiGet.mockResolvedValueOnce(settingsPayload)

    renderSettingsPage('admin')

    expect(await screen.findByLabelText('Max upload size')).not.toBeDisabled()
    // Save is disabled until the form is dirty, but it is present for admins.
    expect(screen.getByRole('button', { name: /save changes/i })).toBeInTheDocument()
    expect(screen.queryByText(/administrator access required/i)).not.toBeInTheDocument()
  })

  it('uses h2 for card titles under the page h1 (no skipped level)', async () => {
    api.apiGet.mockResolvedValueOnce(settingsPayload)
    renderSettingsPage('admin')
    await screen.findByLabelText('Max upload size')
    expect(screen.getByRole('heading', { level: 2, name: 'Account' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'System configuration' })).toBeInTheDocument()
    expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0)
  })

  it('sends only the changed field(s) plus the loaded updated_at in the PATCH (D14, B-L6-5)', async () => {
    api.apiGet.mockResolvedValueOnce(settingsPayload)
    api.apiPatch.mockResolvedValueOnce({ ...settingsPayload, max_upload_mb: 600 })

    renderSettingsPage('admin')

    const input = await screen.findByLabelText('Max upload size')
    fireEvent.change(input, { target: { value: '600' } })

    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))

    await waitFor(() => expect(api.apiPatch).toHaveBeenCalledTimes(1))
    expect(api.apiPatch).toHaveBeenCalledWith('/api/settings', {
      max_upload_mb: 600,
      expected_updated_at: settingsPayload.updated_at,
    })
  })

  it('re-syncs the form when a fresh fetch updates the store and there are no local edits (D14)', async () => {
    api.apiGet.mockResolvedValueOnce(settingsPayload)
    const { store } = renderSettingsPage('admin')

    expect(await screen.findByLabelText('Max upload size')).toHaveValue(512)

    // Simulate another page's own fetchSettings landing in the shared store
    // (e.g. visiting /upload right before this page's own fetch resolves) —
    // this page must adopt the fresh value, not discard it.
    await act(async () => {
      store.dispatch({
        type: 'settings/fetchSettings/fulfilled',
        payload: { ...settingsPayload, max_upload_mb: 100 },
      })
    })

    expect(await screen.findByLabelText('Max upload size')).toHaveValue(100)
  })

  it('does not stomp an in-progress edit when the server value changes underneath, and shows an indicator (D14)', async () => {
    api.apiGet.mockResolvedValueOnce(settingsPayload)
    const { store } = renderSettingsPage('admin')

    const frameInput = await screen.findByLabelText('Frame sample rate')
    fireEvent.change(frameInput, { target: { value: '9' } })
    expect(frameInput).toHaveValue(9)

    // Someone else's save updates a DIFFERENT field on the server while this
    // admin is still mid-edit.
    await act(async () => {
      store.dispatch({
        type: 'settings/fetchSettings/fulfilled',
        payload: { ...settingsPayload, max_upload_mb: 100 },
      })
    })

    // The in-progress edit must survive...
    expect(frameInput).toHaveValue(9)
    // ...and the admin must be told the server moved on underneath them.
    expect(await screen.findByRole('alert')).toHaveTextContent(/someone else changed these settings/i)
  })

  it('does not throw when model_metrics comes back with a string value instead of a number', async () => {
    // Exactly the shape a concurrent retrain rewriting metrics.json can
    // produce — optional chaining guards null/undefined, not a wrong type.
    api.apiGet.mockResolvedValueOnce({
      ...settingsPayload,
      runtime: {
        device: 'cpu',
        segmenter_mode: 'unet',
        yolo_weights_present: true,
        segmenter_weights_present: true,
        worker_threads: 4,
        model_metrics: { dice: '0.87', iou: null, pixel_accuracy: 0.91 },
      },
    })

    renderSettingsPage('admin')

    expect(await screen.findByText('Dice')).toBeInTheDocument()
    // A malformed (string) metric must render a safe placeholder, not throw.
    // (StatChip's label div matches `.closest('div')` itself, so go one more
    // level up to the chip's own container to see the value alongside it.)
    const diceChip = screen.getByText('Dice').parentElement
    expect(diceChip).toHaveTextContent('—')
    const iouChip = screen.getByText('IoU').parentElement
    expect(iouChip).toHaveTextContent('—')
    const pixelChip = screen.getByText('Pixel accuracy').parentElement
    expect(pixelChip).toHaveTextContent('0.91')
  })

  it.each([
    [{ smoke_detector: 'Backup: SmokeUNet', smoke_map: false }, 'Backup: SmokeUNet'],
    [{ smoke_map: true }, 'Smoke map (DINOv3)'],
  ])('names the active smoke detector and whose scores it shows (%o)', async (runtime, name) => {
    api.apiGet.mockResolvedValueOnce({
      ...settingsPayload,
      runtime: { device: 'mps', segmenter_mode: 'unet', model_metrics: { dice: 0.78, iou: 0.64, pixel_accuracy: 0.97 }, ...runtime },
    })
    renderSettingsPage('admin')

    expect((await screen.findByText('Smoke detector')).parentElement).toHaveTextContent(name)
    expect(screen.getByText('Scores of the backup model SmokeUNet, not of the smoke map.')).toBeInTheDocument()
  })

  // ── B-L6-6: client-side validation ──────────────────────────────────────

  describe('client-side validation (B-L6-6)', () => {
    async function adminPage() {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      renderSettingsPage('admin')
      await screen.findByLabelText('Max upload size')
    }
    const saveBtn = () => screen.getByRole('button', { name: /save changes/i })

    it('an emptied number field stays empty, shows an error and blocks Save', async () => {
      await adminPage()
      const input = screen.getByLabelText('Max upload size')
      fireEvent.change(input, { target: { value: '' } })

      expect(input).toHaveValue(null)
      expect(screen.getByText('Enter a value.')).toBeInTheDocument()
      expect(saveBtn()).toBeDisabled()
      fireEvent.click(saveBtn())
      expect(api.apiPatch).not.toHaveBeenCalled()
    })

    it('rejects out-of-range numbers (below min and above max)', async () => {
      await adminPage()
      const input = screen.getByLabelText('Max upload size')
      fireEvent.change(input, { target: { value: '5000' } })
      expect(screen.getByText(/between 1 and 4096/)).toBeInTheDocument()
      expect(saveBtn()).toBeDisabled()
      fireEvent.change(input, { target: { value: '-5' } })
      expect(saveBtn()).toBeDisabled()
      fireEvent.change(input, { target: { value: '100' } })
      expect(saveBtn()).not.toBeDisabled()
    })

    it('chip editor normalizes ".PNG" to png and strips the dot', async () => {
      await adminPage()
      const input = screen.getByLabelText('Allowed image formats')
      fireEvent.change(input, { target: { value: '.WEBP' } })
      fireEvent.keyDown(input, { key: 'Enter' })

      expect(screen.getByText('WEBP')).toBeInTheDocument()
    })

    it.each(['j p g', 'a/b', 'toolongtoken', 'xyz'])('chip editor rejects "%s"', async (bad) => {
      await adminPage()
      const input = screen.getByLabelText('Allowed image formats')
      fireEvent.change(input, { target: { value: bad } })
      fireEvent.keyDown(input, { key: 'Enter' })

      expect(screen.getAllByRole('alert')[0]).toHaveTextContent(/not a valid|not supported/)
      expect(screen.queryByText(bad.toUpperCase())).not.toBeInTheDocument()
      expect(saveBtn()).toBeDisabled()
    })

    it('chip editor rejects duplicates', async () => {
      await adminPage()
      const input = screen.getByLabelText('Allowed image formats')
      fireEvent.change(input, { target: { value: 'JPG' } })
      fireEvent.keyDown(input, { key: 'Enter' })

      expect(screen.getByRole('alert')).toHaveTextContent(/already in the list/)
    })

    it('a stale chip error does not mask the list-level error after chips are removed (B-RE-2)', async () => {
      await adminPage()
      const input = screen.getByLabelText('Allowed video formats')
      fireEvent.change(input, { target: { value: 'tif' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(screen.getByRole('alert')).toHaveTextContent(/"tif" is not supported/)

      fireEvent.click(screen.getByRole('button', { name: 'Remove mp4' }))

      expect(screen.getByText('At least one format is required.')).toBeInTheDocument()
      expect(screen.queryByText(/"tif" is not supported/)).not.toBeInTheDocument()

      fireEvent.change(input, { target: { value: 'mov' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByText('MOV')).toBeInTheDocument()
    })

    it('removing the last format shows an inline error and blocks Save', async () => {
      await adminPage()
      fireEvent.click(screen.getByRole('button', { name: 'Remove mp4' }))

      expect(screen.getByText('At least one format is required.')).toBeInTheDocument()
      expect(saveBtn()).toBeDisabled()
    })

    it('blocks Save when severity low >= moderate', async () => {
      await adminPage()
      // Only the number fields are directly settable; use frame rate + severity via sliders is
      // fiddly, so drive the store through the slider's keyboard handler instead.
      const low = screen.getByRole('slider', { name: 'Severity: low max' })
      low.focus()
      for (let i = 0; i < 40; i += 1) fireEvent.keyDown(low, { key: 'ArrowRight' })

      expect(screen.getByText(/less than the moderate threshold/i)).toBeInTheDocument()
      expect(saveBtn()).toBeDisabled()
    })
  })

  // ── B-L6-5: optimistic concurrency / conflict banner ────────────────────

  describe('settings conflict (B-L6-5)', () => {
    const serverNow = { ...settingsPayload, max_upload_mb: 77, updated_at: '2026-02-02T00:00:00Z' }
    const conflictError = () => new api.ApiError({
      status: 409,
      code: 'settings_conflict',
      detail: 'changed',
      body: { code: 'settings_conflict', current: serverNow },
    })

    async function reachConflict() {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      api.apiPatch.mockRejectedValueOnce(conflictError())
      renderSettingsPage('admin')
      fireEvent.change(await screen.findByLabelText('Max upload size'), { target: { value: '100' } })
      fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
      return screen.findByTestId('settings-conflict')
    }

    it('shows the banner with both values and the two actions on 409', async () => {
      const banner = await reachConflict()

      expect(banner).toHaveTextContent(/someone else saved/i)
      expect(banner).toHaveTextContent('100')
      expect(banner).toHaveTextContent('77')
      expect(screen.getByRole('button', { name: 'Reload latest' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Overwrite with mine' })).toBeInTheDocument()
      // my edit is still in the form
      expect(screen.getByLabelText('Max upload size')).toHaveValue(100)
    })

    it('Reload latest drops my edits and shows the server values', async () => {
      await reachConflict()
      fireEvent.click(screen.getByRole('button', { name: 'Reload latest' }))

      await waitFor(() => expect(screen.getByLabelText('Max upload size')).toHaveValue(77))
      expect(screen.queryByTestId('settings-conflict')).not.toBeInTheDocument()
      expect(api.apiPatch).toHaveBeenCalledTimes(1)
    })

    it('Overwrite with mine resends my changes with the new updated_at', async () => {
      await reachConflict()
      api.apiPatch.mockResolvedValueOnce({ ...serverNow, max_upload_mb: 100, updated_at: '2026-03-03T00:00:00Z' })
      fireEvent.click(screen.getByRole('button', { name: 'Overwrite with mine' }))

      await waitFor(() => expect(api.apiPatch).toHaveBeenCalledTimes(2))
      expect(api.apiPatch).toHaveBeenLastCalledWith('/api/settings', {
        max_upload_mb: 100,
        expected_updated_at: '2026-02-02T00:00:00Z',
      })
      await waitFor(() => expect(screen.queryByTestId('settings-conflict')).not.toBeInTheDocument())
      expect(screen.getByLabelText('Max upload size')).toHaveValue(100)
    })
  })

  // ── UX-35 / UX-36 / UX-37 ───────────────────────────────────────────────

  function renderRouted(role = 'admin') {
    const store = configureStore({
      reducer: { auth: authReducer, settings: settingsReducer, ui: uiReducer },
      preloadedState: {
        auth: {
          user: { user_id: 1, email: 'a@b.com', full_name: 'A B', role, created_at: '2025-01-01T00:00:00Z' },
          access: 'a', refresh: 'r', status: 'idle', error: null, fieldErrors: {}, bootstrapped: true,
        },
      },
    })
    const router = createMemoryRouter(
      [
        { path: '/settings', element: <><Link to="/history">Go history</Link><SettingsPage /></> },
        { path: '/history', element: <p>History page</p> },
      ],
      { initialEntries: ['/settings'] },
    )
    render(<Provider store={store}><RouterProvider router={router} /></Provider>)
    return { store, router }
  }

  describe('unsaved changes guard (UX-35)', () => {
    it('confirms before leaving with unsaved edits; Keep editing stays and keeps the edit', async () => {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      renderRouted()
      fireEvent.change(await screen.findByLabelText('Max upload size'), { target: { value: '600' } })

      fireEvent.click(screen.getByRole('link', { name: 'Go history' }))
      expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))

      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
      expect(screen.queryByText('History page')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Max upload size')).toHaveValue(600)
    })

    it('Discard changes proceeds with the navigation', async () => {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      renderRouted()
      fireEvent.change(await screen.findByLabelText('Max upload size'), { target: { value: '600' } })
      fireEvent.click(screen.getByRole('link', { name: 'Go history' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }))
      expect(await screen.findByText('History page')).toBeInTheDocument()
    })

    it('does not prompt when the form is clean', async () => {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      renderRouted()
      await screen.findByLabelText('Max upload size')
      fireEvent.click(screen.getByRole('link', { name: 'Go history' }))
      expect(await screen.findByText('History page')).toBeInTheDocument()
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })

    it('does not prompt after a successful save', async () => {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      api.apiPatch.mockResolvedValueOnce({ ...settingsPayload, max_upload_mb: 600 })
      renderRouted()
      fireEvent.change(await screen.findByLabelText('Max upload size'), { target: { value: '600' } })
      fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
      await waitFor(() => expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled())
      fireEvent.click(screen.getByRole('link', { name: 'Go history' }))
      expect(await screen.findByText('History page')).toBeInTheDocument()
    })

    it('registers a beforeunload guard only while dirty', async () => {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      renderRouted()
      const input = await screen.findByLabelText('Max upload size')
      const clean = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(clean)
      expect(clean.defaultPrevented).toBe(false)

      fireEvent.change(input, { target: { value: '600' } })
      const dirtyEv = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(dirtyEv)
      expect(dirtyEv.defaultPrevented).toBe(true)
    })
  })

  describe('read-only view (UX-36)', () => {
    it('shows the note, disables sliders visibly and hides the runtime panel from non-admins', async () => {
      api.apiGet.mockResolvedValueOnce({
        ...settingsPayload,
        runtime: { device: 'mps', segmenter_mode: 'unet', model_metrics: { dice: 0.9, iou: 0.8, pixel_accuracy: 0.99 } },
      })
      renderSettingsPage('user')
      expect(await screen.findByText('Only administrators can change system settings.')).toBeInTheDocument()
      const slider = screen.getByRole('slider', { name: 'Vehicle threshold' })
      expect(slider).toHaveAttribute('aria-disabled', 'true')
      expect(slider.closest('[data-disabled]')).not.toBeNull()
      // The dim applies to the control only; label and hint text stay at full contrast.
      expect(slider.closest('.opacity-60')).not.toBeNull()
      expect(screen.getByText('Vehicle threshold').closest('.opacity-60')).toBeNull()
      expect(screen.queryByText('Runtime')).not.toBeInTheDocument()
      expect(screen.queryByText('Dice')).not.toBeInTheDocument()
    })

    it('explains the vehicle and smoke thresholds', async () => {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      renderSettingsPage('admin')
      expect(await screen.findByRole('slider', { name: 'Vehicle threshold' })).toBeInTheDocument()
      expect(screen.getByRole('slider', { name: 'Smoke threshold' })).toBeInTheDocument()
      expect(screen.getByText('How sure the app must be that something is a vehicle.')).toBeInTheDocument()
      expect(screen.getByText('How strong smoke must be before it is reported. 0.50 is the tested setting.')).toBeInTheDocument()
    })

    it('still shows the runtime panel to admins', async () => {
      api.apiGet.mockResolvedValueOnce({ ...settingsPayload, runtime: { device: 'cpu', model_metrics: null } })
      renderSettingsPage('admin')
      expect(await screen.findByText('Runtime')).toBeInTheDocument()
    })

    it('labels use no em dashes', async () => {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      renderSettingsPage('admin')
      expect(await screen.findByRole('slider', { name: 'Severity: low max' })).toBeInTheDocument()
      expect(screen.getByRole('slider', { name: 'Severity: moderate max' })).toBeInTheDocument()
    })
  })

  describe('severity score hints (inclusive band edges)', () => {
    it('explains that the low and moderate thresholds are inclusive, using the app severity names', async () => {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      renderSettingsPage('admin')
      expect(await screen.findByRole('slider', { name: 'Severity: low max' })).toBeInTheDocument()
      expect(
        screen.getByText("At or below this severity score, detections are classified 'Low'.")
      ).toBeInTheDocument()
      expect(
        screen.getByText("At or below this score, 'Moderate'; above it, 'High'.")
      ).toBeInTheDocument()
    })
  })

  describe('error presentation (UX-37)', () => {
    it('renders slider-pair errors in a row spanning both columns and links them to the slider', async () => {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      renderSettingsPage('admin')
      const low = await screen.findByRole('slider', { name: 'Severity: low max' })
      low.focus()
      for (let i = 0; i < 40; i += 1) fireEvent.keyDown(low, { key: 'ArrowRight' })
      const err = screen.getByText(/less than the moderate threshold/i)
      expect(err.className).toMatch(/sm:col-span-2/)
      expect(low).toHaveAttribute('aria-describedby', expect.stringContaining(err.id))
    })

    it('a 500 on save shows a friendly message inline and in a toast, raw text only in details', async () => {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      api.apiPatch.mockRejectedValueOnce(new api.ApiError({ status: 500, detail: 'DB locked' }))
      const { store } = renderSettingsPage('admin')
      fireEvent.change(await screen.findByLabelText('Max upload size'), { target: { value: '600' } })
      fireEvent.click(screen.getByRole('button', { name: /save changes/i }))

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent("Couldn't save settings. Please try again.")
      expect(alert.querySelector('details')).not.toBeNull()
      expect(alert.querySelector('details')).toHaveTextContent('DB locked')
      await waitFor(() => {
        const toasts = store.getState().ui.toasts
        expect(toasts.some((t) => t.variant === 'error' && /Couldn't save settings/.test(t.message))).toBe(true)
      })
    })

    it('a network failure gets the same friendly wording', async () => {
      api.apiGet.mockResolvedValueOnce(settingsPayload)
      api.apiPatch.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      renderSettingsPage('admin')
      fireEvent.change(await screen.findByLabelText('Max upload size'), { target: { value: '600' } })
      fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save settings. Please try again.")
    })
  })
})

describe('SettingsPage plate reading', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the plate switch and threshold, and saves a toggle', async () => {
    api.apiGet.mockResolvedValueOnce(settingsPayload)
    api.apiPatch.mockResolvedValueOnce({ ...settingsPayload, plate_reading_enabled: false })
    renderSettingsPage('admin')
    const sw = await screen.findByRole('switch', { name: 'Read number plates' })
    expect(sw).toBeChecked()
    expect(screen.getByRole('slider', { name: 'Plate confidence threshold' })).toHaveAttribute('aria-valuemin', '0.3')
    expect(screen.getByRole('slider', { name: 'Plate confidence threshold' })).toHaveAttribute('aria-valuemax', '0.99')
    fireEvent.click(sw)
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(api.apiPatch).toHaveBeenCalled())
    expect(api.apiPatch.mock.calls[0][1]).toMatchObject({ plate_reading_enabled: false })
  })

  it('a non-admin sees both controls disabled', async () => {
    api.apiGet.mockResolvedValueOnce(settingsPayload)
    renderSettingsPage('user')
    expect(await screen.findByRole('switch', { name: 'Read number plates' })).toBeDisabled()
  })

  it('keeps working against a server that does not send the plate settings yet', async () => {
    const old = { ...settingsPayload }
    delete old.plate_reading_enabled
    delete old.plate_confidence_threshold
    api.apiGet.mockResolvedValueOnce(old)
    renderSettingsPage('admin')
    expect(await screen.findByRole('switch', { name: 'Read number plates' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled()
  })
})
