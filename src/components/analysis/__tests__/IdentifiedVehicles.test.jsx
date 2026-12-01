import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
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
    renderIt()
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
})
