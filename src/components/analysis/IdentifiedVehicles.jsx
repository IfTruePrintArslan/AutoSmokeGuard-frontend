import { useEffect, useId, useRef, useState } from 'react'
import { useDispatch } from 'react-redux'
import { patchPlate } from '../../features/analysis/analysisSlice'
import { mediaUrl } from '../../lib/api'
import PlateChip from './PlateChip'

const RUN_NOTES = {
  off: 'Plate reading was switched off for this analysis.',
  unavailable: "Plate reading isn't available on this server.",
  failed: 'Plate reading failed for this analysis.',
}
const GENERIC_ERROR = "Couldn't save the plate. Please try again."

function capitalise(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Vehicle'
}

function VehicleRow({ analysisId, vehicle, label, editing, onEdit, onClose, editButtonRef }) {
  const dispatch = useDispatch()
  const uid = useId()
  const inputRef = useRef(null)
  const plate = vehicle.plate
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const errorId = `${uid}-err`
  const inputId = `${uid}-input`

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  const startEdit = () => {
    setValue(plate?.display || '')
    setError('')
    onEdit()
  }

  const save = async (e) => {
    e?.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    const result = await dispatch(patchPlate({ analysisId, id: vehicle.id, plateText: value.trim() }))
    setSaving(false)
    if (patchPlate.fulfilled.match(result)) {
      onClose()
    } else {
      setError(result.payload?.errors?.plate_text || result.payload?.detail || GENERIC_ERROR)
      inputRef.current?.focus()
    }
  }

  const reverting = value.trim() === ''

  return (
    <li className="flex flex-wrap items-start gap-3 px-[18px] py-3.5 border-t border-line first:border-t-0">
      {vehicle.crop ? (
        <img src={mediaUrl(vehicle.crop)} alt={`${label} crop`} className="w-16 h-12 rounded-[7px] border border-line-2 object-cover bg-bg-2 shrink-0" />
      ) : (
        <div className="w-16 h-12 rounded-[7px] border border-line-2 bg-bg-2 shrink-0" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1">
        <div className="text-[12px] text-text-2">
          {label}
          <span className="text-muted"> · {vehicle.detections} detection{vehicle.detections === 1 ? '' : 's'}</span>
        </div>
        {editing ? (
          <form onSubmit={save} className="mt-1.5">
            <label htmlFor={inputId} className="block text-[11px] font-semibold text-muted mb-1">Plate for {label.toLowerCase()}</label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id={inputId}
                ref={inputRef}
                value={value}
                onChange={(e) => { setValue(e.target.value); if (error) setError('') }}
                onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? errorId : undefined}
                autoComplete="off"
                spellCheck={false}
                className="mono h-9 w-44 rounded-[9px] border border-line-2 bg-bg-2 px-3 text-[13px] text-text outline-none focus-visible:border-text-3 focus-visible:ring-2 focus-visible:ring-white/10"
              />
              <button type="submit" className="btn btn-pri" disabled={saving}>
                {reverting ? 'Use automatic reading' : 'Save'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
            </div>
            {error && <p id={errorId} role="alert" className="text-[11.5px] text-high mt-1.5">{error}</p>}
          </form>
        ) : (
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <span className="mono text-[15px] font-semibold tracking-[0.02em]">{plate?.display || '—'}</span>
            <PlateChip plate={plate} />
            {plate?.year ? <span className="text-[11.5px] text-text-2">Year {plate.year}</span> : null}
            {plate?.source === 'officer' && plate.corrected_by ? (
              <span className="text-[11px] text-muted">by {plate.corrected_by}</span>
            ) : null}
          </div>
        )}
      </div>
      {plate?.image && !editing && (
        <img src={mediaUrl(plate.image)} alt={`Plate image for ${label.toLowerCase()}`} className="h-10 max-w-[120px] rounded-[6px] border border-line-2 object-contain bg-bg-2 shrink-0" />
      )}
      {!editing && (
        <button ref={editButtonRef} type="button" className="btn btn-ghost" aria-label={`Edit plate for ${label.toLowerCase()}`} onClick={startEdit}>
          Edit
        </button>
      )}
    </li>
  )
}

// The "Identified vehicles" card: one row per distinct smoking vehicle with
// its number plate, status chip and an inline editor (no modal).
export default function IdentifiedVehicles({ analysisId, vehicles, plateRun }) {
  const [editingId, setEditingId] = useState(null)
  const [focusId, setFocusId] = useState(null)
  const buttons = useRef({})

  // After Save/Cancel the editor unmounts; hand focus back to its Edit button.
  useEffect(() => {
    if (focusId && editingId === null) {
      buttons.current[focusId]?.focus()
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFocusId(null)
    }
  }, [focusId, editingId])

  const status = plateRun?.status || ''
  const smoking = (Array.isArray(vehicles) ? vehicles : []).filter((v) => v && v.has_smoke)
  const note = RUN_NOTES[status]

  let body
  if (status === '') {
    // Analysed before plate reading existed.
    body = (
      <p className="px-[18px] py-4 text-[13px] text-muted">
        <span aria-hidden="true">—</span>
        <span className="sr-only">Plate reading was not part of this analysis.</span>
      </p>
    )
  } else if (note) {
    body = (
      <div className="px-[18px] py-4 text-[13px]">
        <p className="text-text-2">{note}</p>
        {plateRun?.reason ? <p className="text-[11.5px] text-muted mt-1">{plateRun.reason}</p> : null}
      </div>
    )
  } else if (smoking.length === 0) {
    body = <p className="px-[18px] py-4 text-[13px] text-muted">No smoking vehicles with a plate to show.</p>
  } else {
    body = (
      <ul aria-label="Identified vehicles">
        {smoking.map((v, i) => (
          <VehicleRow
            key={v.id}
            analysisId={analysisId}
            vehicle={v}
            label={`${capitalise(v.vehicle_type)} ${i + 1}`}
            editing={editingId === v.id}
            onEdit={() => setEditingId(v.id)}
            onClose={() => { setEditingId(null); setFocusId(v.id) }}
            editButtonRef={(el) => { buttons.current[v.id] = el }}
          />
        ))}
      </ul>
    )
  }

  return (
    <div className="card overflow-hidden">
      <div className="card-head">
        <h2 className="text-[13.5px] font-semibold">Identified vehicles</h2>
        {status !== '' && !note && <span className="sub">Number plates read from smoking vehicles</span>}
      </div>
      {body}
    </div>
  )
}
