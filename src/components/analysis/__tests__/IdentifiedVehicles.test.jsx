import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider, useSelector } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import IdentifiedVehicles from '../IdentifiedVehicles'
import analysisReducer from '../../../features/analysis/analysisSlice'
import * as api from '../../../lib/api'

vi.mock('../../../lib/api', async () => {
  const actual = await vi.importActual('../../../lib/api')
  return { ...actual, apiPatch: vi.fn() }
})

const plate = (over = {}) => ({
  text: 'LEA1234', display: 'LEA-1234', text_auto: 'LEA1234', year: null, year_auto: null,
  status: 'read', confidence: 0.9, source: 'auto', image: null, corrected_at: null, corrected_by: null,
  ...over,
})
const iv = (id, over = {}) => ({
  id, track_index: 0, vehicle_type: 'truck', detections: 3, has_smoke: true, crop: null, plate: plate(), ...over,
})

const smoky = iv('iv1')
const smokyUncertain = iv('iv2', { track_index: 1, vehicle_type: 'bus', plate: plate({ display: 'XYZ-77', text: 'XYZ77', status: 'uncertain' }) })
const clean = iv('iv3', { track_index: 2, vehicle_type: 'car', has_smoke: false, plate: plate({ display: 'CLEAN-1', text: 'CLEAN1' }) })

// Like the page: the vehicle list comes from the store, so a successful PATCH re-renders it.
function Connected({ explicit, ...rest }) {
  const live = useSelector((s) => s.analysis.detail.byId.a1.identified_vehicles)
  return <IdentifiedVehicles analysisId="a1" vehicles={explicit ?? live} plateRun={{ status: 'ran', reason: '', counts: {} }} {...rest} />
}

function renderIt(props = {}) {
  const { vehicles, ...rest } = props
  const store = configureStore({
    reducer: { analysis: analysisReducer },
    preloadedState: {
      analysis: {
        ...analysisReducer(undefined, { type: '@@init' }),
        detail: { byId: { a1: { analysis_id: 'a1', report: { report_id: 'r1' }, report_stale: false, identified_vehicles: [smoky, smokyUncertain, clean] } }, status: 'fulfilled', error: null, notFound: false },
      },
    },
  })
  const utils = render(
    <Provider store={store}>
      <Connected explicit={vehicles} {...rest} />
    </Provider>
  )
  return { store, ...utils }
}

describe('IdentifiedVehicles', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists only vehicles with smoke', () => {
    renderIt()
    expect(screen.getByText('LEA-1234')).toBeInTheDocument()
    expect(screen.getByText('XYZ-77')).toBeInTheDocument()
    expect(screen.queryByText('CLEAN-1')).not.toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('shows Read and Check chips with different text', () => {
    renderIt()
    expect(screen.getByText('Read')).toBeInTheDocument()
    expect(screen.getByText('Check')).toBeInTheDocument()
  })

  it('old analysis (blank status, no vehicles) shows a dash and no list', () => {
    renderIt({ vehicles: [], plateRun: { status: '', reason: '', counts: {} } })
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it.each([
    ['off', "Plate reading was switched off for this analysis."],
    ['unavailable', "Plate reading isn't available on this server."],
    ['failed', 'Plate reading failed for this analysis.'],
  ])('status %s shows a plain note, with the reason as secondary detail', (status, text) => {
    renderIt({ vehicles: [], plateRun: { status, reason: 'model weights missing', counts: {} } })
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByText(/model weights missing/)).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('edit -> PATCH with the typed text -> chip becomes Corrected', async () => {
    const user = userEvent.setup()
    api.apiPatch.mockResolvedValueOnce(iv('iv1', { plate: plate({ display: 'LEB-9999', text: 'LEB9999', source: 'officer', corrected_by: 'Sam' }) }))
    const { store } = renderIt()
    await user.click(screen.getByRole('button', { name: /edit plate.*truck/i }))
    const input = screen.getByRole('textbox', { name: /plate.*truck/i })
    expect(input).toHaveValue('LEA-1234')
    expect(input).toHaveFocus()
    await user.clear(input)
    await user.type(input, 'LEB-9999')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.apiPatch).toHaveBeenCalledWith('/api/analysis/a1/identified-vehicles/iv1/plate', { plate_text: 'LEB-9999' }))
    expect(await screen.findByText('Corrected')).toBeInTheDocument()
    expect(screen.getByText('LEB-9999')).toBeInTheDocument()
    // focus returns to the Edit button
    await waitFor(() => expect(screen.getByRole('button', { name: /edit plate.*truck/i })).toHaveFocus())
    // report is marked stale
    expect(store.getState().analysis.detail.byId.a1.report_stale).toBe(true)
  })

  it('shows the server 400 message under the input, tied by aria-describedby', async () => {
    const user = userEvent.setup()
    api.apiPatch.mockRejectedValueOnce(new api.ApiError({
      status: 400, detail: 'Invalid', errors: { plate_text: ['Enter 2–10 letters and digits, e.g. LEA-1234.'] },
    }))
    renderIt()
    await user.click(screen.getByRole('button', { name: /edit plate.*truck/i }))
    const input = screen.getByRole('textbox', { name: /plate.*truck/i })
    await user.clear(input)
    await user.type(input, '!')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const msg = await screen.findByText('Enter 2–10 letters and digits, e.g. LEA-1234.')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input.getAttribute('aria-describedby')).toBe(msg.id)
    // still editing
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it('empty input turns Save into "Use automatic reading" and sends an empty string', async () => {
    const user = userEvent.setup()
    api.apiPatch.mockResolvedValueOnce(iv('iv1'))
    const corrected = iv('iv1', { plate: plate({ display: 'LEB-9999', text: 'LEB9999', source: 'officer' }) })
    renderIt({ vehicles: [corrected] })
    await user.click(screen.getByRole('button', { name: /edit plate.*truck/i }))
    await user.clear(screen.getByRole('textbox', { name: /plate.*truck/i }))
    await user.click(screen.getByRole('button', { name: 'Use automatic reading' }))
    await waitFor(() => expect(api.apiPatch).toHaveBeenCalledWith('/api/analysis/a1/identified-vehicles/iv1/plate', { plate_text: '' }))
  })

  it('cancel closes the editor without a request and restores focus to Edit', async () => {
    const user = userEvent.setup()
    renderIt()
    await user.click(screen.getByRole('button', { name: /edit plate.*truck/i }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.apiPatch).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: /edit plate.*truck/i })).toHaveFocus())
    expect(within(screen.getAllByRole('listitem')[0]).getByText('Read')).toBeInTheDocument()
  })

  it('shows the severity of the strongest frame of each vehicle, as the marked-up picture does', () => {
    const on = (identified_vehicle_id, intensity, severity) => ({ identified_vehicle_id, smoke: { intensity, severity } })
    renderIt({ detections: [on('iv1', 0.48, 'low'), on('iv1', 0.82, 'high'), on('iv1', 0.6, 'moderate'), { identified_vehicle_id: 'iv1', smoke: null }, on('iv2', 0.51, 'moderate'), null] })
    const [truck, bus] = screen.getAllByRole('listitem')
    expect(truck).toHaveTextContent('Truck 1')
    expect(truck).toHaveTextContent('High0.82')
    expect(bus).toHaveTextContent('Moderate0.51')
    expect(screen.queryByText('Low')).not.toBeInTheDocument()
  })

  it('uses the label of the server for a type when there is one', () => {
    renderIt({ vehicles: [iv('iv1', { vehicle_type: 'vehicle', vehicle_type_label: 'Vehicle' }), iv('iv2', { vehicle_type: 'minibus', vehicle_type_label: 'Small bus' })] })
    expect(screen.getByText('Vehicle 1')).toBeInTheDocument()
    expect(screen.getByText('Small bus 1')).toBeInTheDocument()
  })

  it('numbers vehicles within their own type', () => {
    const t2 = iv('iv4', { track_index: 3, vehicle_type: 'truck', plate: plate({ display: 'TRK-2', text: 'TRK2' }) })
    renderIt({ vehicles: [smoky, smokyUncertain, t2] })
    expect(screen.getByRole('button', { name: 'Edit plate for truck 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit plate for bus 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit plate for truck 2' })).toBeInTheDocument()
  })

  it('a skipped plate shows a dash, never "No plate found"', () => {
    const skipped = iv('iv5', { plate: plate({ status: 'skipped', display: '', text: '' }) })
    renderIt({ vehicles: [skipped] })
    expect(screen.queryByText('No plate found')).not.toBeInTheDocument()
    expect(screen.getByText('Plate not checked')).toBeInTheDocument()
  })

  it('does not close on Escape while a save is in flight', async () => {
    const user = userEvent.setup()
    let resolve
    api.apiPatch.mockReturnValueOnce(new Promise((r) => { resolve = r }))
    renderIt()
    await user.click(screen.getByRole('button', { name: /edit plate.*truck/i }))
    const input = screen.getByRole('textbox')
    await user.clear(input)
    await user.type(input, 'LEB-9999')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('textbox')).toBeInTheDocument()
    resolve(iv('iv1', { plate: plate({ display: 'LEB-9999', text: 'LEB9999', source: 'officer' }) }))
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument())
  })

  it('skips the PATCH when nothing would change (auto plate, "Use automatic reading")', async () => {
    const user = userEvent.setup()
    renderIt()
    await user.click(screen.getByRole('button', { name: /edit plate.*truck/i }))
    await user.clear(screen.getByRole('textbox'))
    await user.click(screen.getByRole('button', { name: 'Use automatic reading' }))
    expect(api.apiPatch).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('skips the PATCH when an already corrected plate is saved unchanged', async () => {
    const user = userEvent.setup()
    const corrected = iv('iv1', { plate: plate({ display: 'LEB-9999', text: 'LEB9999', source: 'officer' }) })
    renderIt({ vehicles: [corrected] })
    await user.click(screen.getByRole('button', { name: /edit plate.*truck/i }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(api.apiPatch).not.toHaveBeenCalled()
  })

  it('reverting a corrected plate does send the PATCH', async () => {
    const user = userEvent.setup()
    api.apiPatch.mockResolvedValueOnce(iv('iv1'))
    const corrected = iv('iv1', { plate: plate({ display: 'LEB-9999', text: 'LEB9999', source: 'officer' }) })
    renderIt({ vehicles: [corrected] })
    await user.click(screen.getByRole('button', { name: /edit plate.*truck/i }))
    await user.clear(screen.getByRole('textbox'))
    await user.click(screen.getByRole('button', { name: 'Use automatic reading' }))
    await waitFor(() => expect(api.apiPatch).toHaveBeenCalledWith(expect.any(String), { plate_text: '' }))
  })

  it('shows a "No image" placeholder when a crop fails to load', () => {
    const withImg = iv('iv6', { crop: '/media/gone.jpg' })
    renderIt({ vehicles: [withImg] })
    fireEvent.error(screen.getByRole('img', { name: /crop/i }))
    expect(screen.getByText('No image')).toBeInTheDocument()
  })

  it('retries an image when its src changes after a failure', () => {
    const v = (crop) => [iv('iv6', { crop })]
    const store = configureStore({ reducer: { analysis: analysisReducer } })
    const ui = (crop) => (
      <Provider store={store}>
        <IdentifiedVehicles analysisId="a1" vehicles={v(crop)} plateRun={{ status: 'ran', reason: '', counts: {} }} />
      </Provider>
    )
    const { rerender } = render(ui('/media/old.jpg?sig=1'))
    fireEvent.error(screen.getByRole('img', { name: /crop/i }))
    expect(screen.getByText('No image')).toBeInTheDocument()
    rerender(ui('/media/new.jpg?sig=2'))
    expect(screen.queryByText('No image')).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: /crop/i })).toHaveAttribute('src', expect.stringContaining('new.jpg'))
  })

  it('letterboxes the plate image (object-contain) so it is never clipped', () => {
    const v = iv('iv7', { plate: plate({ image: '/media/plate.jpg' }) })
    renderIt({ vehicles: [v] })
    expect(screen.getByRole('img', { name: /plate image/i }).className).toMatch(/object-contain/)
  })
})
