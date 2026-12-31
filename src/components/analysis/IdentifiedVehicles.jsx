import { useEffect, useId, useRef, useState } from 'react'
import { useDispatch } from 'react-redux'
import { patchPlate } from '../../features/analysis/analysisSlice'
import { mediaUrl } from '../../lib/api'
import SeverityBadge from '../ui/SeverityBadge'
import PlateChip from './PlateChip'
import { isPlateChecked, normalisePlate } from '../../lib/plates'
import { asRows, fmtFixed } from '../../lib/safe'
import { strongestDetection, vehicleTypeLabel } from '../../lib/vehicles'

const RUN_NOTES = {
  off: 'Plate reading was switched off for this analysis.',
  unavailable: "Plate reading isn't available on this server.",
  failed: 'Plate reading failed for this analysis.',
}
const GENERIC_ERROR = "Couldn't save the plate. Please try again."

// An image that may have a stale signed URL: on error show a placeholder
// instead of a broken-image icon.
function Thumb({ src, alt, className, fit = 'object-cover' }) {
  // Remember WHICH src failed, so a new src (refreshed signed URL) is tried again.
  const [failedSrc, setFailedSrc] = useState(null)
  const failed = failedSrc === src
  if (!src || failed) {
    return (
      <div className={`${className} flex items-center justify-center text-[10px] text-muted text-center`} role="img" aria-label={src ? `${alt} unavailable` : undefined} aria-hidden={src ? undefined : 'true'}>
        {src ? 'No image' : null}
      </div>
    )
  }
  return <img src={mediaUrl(src)} alt={alt} className={`${className} ${fit}`} onError={() => setFailedSrc(src)} />
}

function VehicleRow({ analysisId, vehicle, label, smoke, editing, onEdit, onClose, editButtonRef }) {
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
    const next = value.trim()
    // Nothing would change: don't hit the server or mark the report stale.
    const unchanged = next === ''
      ? plate?.source !== 'officer'
      : plate?.source === 'officer' && normalisePlate(next) === normalisePlate(plate.text || plate.display)
    if (unchanged) {
      onClose()
      return
    }
    setSaving(true)
    setError('')
    const result = await dispatch(patchPlate({ analysisId, id: vehicle.id, plateText: next }))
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
      <Thumb src={vehicle.crop} alt={`${label} crop`} className="w-16 h-12 rounded-[7px] border border-line-2 bg-bg-2 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-text-2">
          <span>
            {label}
            <span className="text-muted"> · {vehicle.detections} detection{vehicle.detections === 1 ? '' : 's'}</span>
          </span>
          {smoke && (
            <span className="flex items-center gap-1.5">
              <SeverityBadge severity={smoke.severity} />
              <span className="mono">{fmtFixed(smoke.intensity)}</span>
            </span>
          )}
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
                onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); if (!saving) onClose() } }}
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
            {isPlateChecked(plate) ? (
              <>
                <span className="mono text-[15px] font-semibold tracking-[0.02em]">{plate?.display || '—'}</span>
                <PlateChip plate={plate} />
              </>
            ) : (
              <span className="text-[15px] text-muted">
                <span aria-hidden="true">—</span>
                <span className="sr-only">Plate not checked</span>
              </span>
            )}
            {plate?.year ? <span className="text-[11.5px] text-text-2">Year {plate.year}</span> : null}
            {plate?.source === 'officer' && plate.corrected_by ? (
              <span className="text-[11px] text-muted">by {plate.corrected_by}</span>
            ) : null}
          </div>
        )}
      </div>
      {plate?.image && !editing && (
        <Thumb src={plate.image} alt={`Plate image for ${label.toLowerCase()}`} className="h-10 w-[120px] rounded-[6px] border border-line-2 bg-bg-2 shrink-0" fit="object-contain" />
      )}
      {!editing && (
        <button ref={editButtonRef} type="button" className="btn btn-ghost" aria-label={`Edit plate for ${label.toLowerCase()}`} onClick={startEdit}>
          Edit
        </button>
      )}
    </li>
  )
}

// Why the card lists nobody: no smoke at all, smoke of no known vehicle, or vehicles without a plate.
function noneListed(detections) {
  const smoke = detections.filter((d) => d?.smoke)
  if (!smoke.length) return 'No smoking vehicle was found.'
  if (smoke.every((d) => d.vehicle_type === 'unidentified')) return 'Smoke was found, but it could not be assigned to a vehicle.'
  return 'No smoking vehicles with a plate to show.'
}

// The "Identified vehicles" card: one row per distinct smoking vehicle with its
// severity on its strongest frame (from the `detections`, as the marked-up picture
// shows it), its number plate, status chip and an inline editor (no modal).
export default function IdentifiedVehicles({ analysisId, vehicles, detections, plateRun }) {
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
  // "Truck 1", "Truck 2", "Bus 1": numbered within each vehicle type.
  const perType = {}
  const smokeOf = (v) => strongestDetection(asRows(detections).filter((d) => d.smoke && d.identified_vehicle_id === v.id))?.smoke
  const numberOf = new Map(smoking.map((v) => {
    perType[v.vehicle_type] = (perType[v.vehicle_type] || 0) + 1
    return [v.id, perType[v.vehicle_type]]
  }))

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
    body = <p className="px-[18px] py-4 text-[13px] text-muted">{noneListed(asRows(detections))}</p>
  } else {
    body = (
      <ul aria-label="Identified vehicles">
        {smoking.map((v) => (
          <VehicleRow
            key={v.id}
            analysisId={analysisId}
            vehicle={v}
            label={`${vehicleTypeLabel(v)} ${numberOf.get(v.id)}`}
            smoke={smokeOf(v)}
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
