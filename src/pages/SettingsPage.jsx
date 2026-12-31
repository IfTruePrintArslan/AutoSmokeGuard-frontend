import { useEffect, useMemo, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { Slider } from '../components/ui/slider'
import { Switch } from '../components/ui/switch'
import Spinner from '../components/ui/Spinner'
import Skeleton from '../components/ui/Skeleton'
import ErrorState from '../components/ui/ErrorState'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard'
import {
  fetchSettings, saveSettings, clearFieldErrors, adoptConflict, dismissConflict,
} from '../features/settings/settingsSlice'
import {
  RULES, FORMAT_FIELDS, normalizeFormat, formatTokenError, validateSettings,
} from '../lib/settingsRules'
import { logout } from '../features/auth/authSlice'
import { pushToast } from '../features/ui/uiSlice'
import { fmtFixed } from '../lib/safe'
import { formatDate, formatConfidence } from '../lib/format'

// `model_metrics.*` comes straight out of the ML backend's `metrics.json` —
// a file a concurrent retrain job can rewrite at any time, and nothing here
// validates its shape before it lands in this component. Optional chaining
// only guards `null`/`undefined`; a metric that came back as a STRING still
// throws on `.toFixed()`, and with no guard here that throw has nothing but
// the app-wide ErrorBoundary to catch it. Checked explicitly instead.
const fmtMetric = formatConfidence

const FORMAT_LABELS = {
  allowed_image_formats: 'Allowed image formats',
  allowed_video_formats: 'Allowed video formats',
  auto_generate_pdf: 'Auto-generate PDF report',
}

function fmtValue(v) {
  if (Array.isArray(v)) return v.join(', ') || 'none'
  if (typeof v === 'boolean') return v ? 'on' : 'off'
  return String(v)
}

function slug(label) {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
}

/* ── Comma-chip editor for the two allowed-format lists ── */
function ChipEditor({ label, values, onChange, disabled, fieldError, whitelist }) {
  const [input, setInput] = useState('')
  const [localError, setLocalError] = useState('')
  const id = `field-${slug(label)}`

  // Accepts one token or a pasted "jpg, png" list. Every token is normalized
  // (trim, strip leading dot, lower-case) and validated; the first problem
  // aborts the whole add so a half-valid paste never lands partially.
  const addChip = () => {
    const tokens = input.split(',').map(normalizeFormat).filter(Boolean)
    if (tokens.length === 0) {
      setInput('')
      setLocalError('')
      return
    }
    const next = [...values]
    for (const t of tokens) {
      const problem = formatTokenError(t, whitelist)
      if (problem) {
        setLocalError(problem)
        return
      }
      if (next.includes(t)) {
        setLocalError(`"${t}" is already in the list.`)
        return
      }
      next.push(t)
    }
    onChange(next)
    setInput('')
    setLocalError('')
  }
  const removeChip = (v) => {
    // The list changed, so any error about a rejected token is stale.
    setLocalError('')
    onChange(values.filter((x) => x !== v))
  }
  // A token error belongs to the text still sitting in the input; once that is
  // gone, list-level errors (e.g. "At least one format is required.") win.
  const shownError = input.trim() ? localError || fieldError : fieldError

  return (
    <div>
      <label htmlFor={id} className="block text-[12.5px] font-[560] text-[#d4d4d4] mb-2">{label}</label>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1.5 text-[11px] font-semibold py-1 px-2 rounded-[6px] border border-line-2 text-text-2">
            {v.toUpperCase()}
            {!disabled && (
              <button
                type="button"
                aria-label={`Remove ${v}`}
                className="text-muted hover:text-high bg-transparent border-none cursor-pointer leading-none p-0"
                onClick={() => removeChip(v)}
              >
                ×
              </button>
            )}
          </span>
        ))}
        {values.length === 0 && <span className="text-[11.5px] text-muted">None</span>}
      </div>
      {!disabled && (
        <div className="flex gap-2">
          <input
            id={id}
            value={input}
            aria-invalid={shownError ? 'true' : undefined}
            onChange={(e) => {
              setInput(e.target.value)
              if (localError) setLocalError('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault()
                addChip()
              }
            }}
            placeholder={`Add format (e.g. ${whitelist?.[whitelist.length - 1] || 'webp'})`}
            className="h-9 flex-1 rounded-[9px] border border-line-2 bg-bg-2 px-3 text-[13px] text-text outline-none focus-visible:border-text-3"
          />
          <button type="button" className="btn btn-ghost" onClick={addChip}>Add</button>
        </div>
      )}
      {shownError && <p role="alert" className="text-[11.5px] text-high mt-1.5">{shownError}</p>}
    </div>
  )
}

function NumberField({ label, value, onChange, disabled, min, max, step, fieldError, suffix }) {
  const id = `field-${slug(label)}`
  return (
    <div>
      <label htmlFor={id} className="block text-[12.5px] font-[560] text-[#d4d4d4] mb-2">{label}</label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          aria-invalid={fieldError ? 'true' : undefined}
          // An emptied input stays '' (and is reported) instead of becoming 0.
          onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
          className="h-9 w-full rounded-[9px] border border-line-2 bg-bg-2 px-3 text-[13px] text-text outline-none focus-visible:border-text-3 disabled:opacity-50"
        />
        {suffix && <span className="text-[12px] text-muted shrink-0">{suffix}</span>}
      </div>
      {fieldError && <p className="text-[11.5px] text-high mt-1.5">{fieldError}</p>}
    </div>
  )
}

// The validation error is NOT rendered here: it is shown by <SliderPairError>
// in a row spanning both grid columns, so an error under one slider never
// pushes its partner out of alignment. `errorId` links the two for screen readers.
function SliderField({ label, value, onChange, disabled, min = 0, max = 1, step = 0.01, hint, errorId, invalid }) {
  // The shared Slider only forwards props to its root, not to the focusable
  // thumb (role=slider), which is where assistive tech reads state from. Mirror
  // the state onto the thumb here instead of editing the shared component.
  const wrapRef = useRef(null)
  useEffect(() => {
    const thumb = wrapRef.current?.querySelector('[role="slider"]')
    if (!thumb) return
    const set = (name, val) => (val ? thumb.setAttribute(name, val) : thumb.removeAttribute(name))
    set('aria-disabled', disabled ? 'true' : '')
    set('aria-invalid', invalid ? 'true' : '')
    set('aria-describedby', invalid ? errorId : '')
  }, [disabled, invalid, errorId])
  return (
    <div ref={wrapRef}>
      <div className="flex justify-between items-center mb-2">
        <span className="text-[12.5px] font-[560] text-[#d4d4d4]">{label}</span>
        <span className="mono text-[12px] text-text-2">{fmtFixed(Number(value))}</span>
      </div>
      <Slider
        value={[value]}
        onValueChange={(v) => onChange(v[0])}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        aria-label={label}
        className={disabled ? 'opacity-60 cursor-not-allowed [&_[role=slider]]:cursor-not-allowed! [&_[role=slider]]:shadow-none! [&_[role=slider]]:bg-[#a3a3a3]!' : undefined}
      />
      {hint && <p className="text-[11px] text-muted mt-1.5">{hint}</p>}
    </div>
  )
}

function SliderPairError({ id, message }) {
  if (!message) return null
  return <p id={id} role="alert" className="sm:col-span-2 text-[11.5px] text-high -mt-2.5">{message}</p>
}

function StatChip({ label, value }) {
  return (
    <div className="rounded-[9px] border border-line-2 bg-bg-2 px-3 py-2.5">
      <div className="text-[10.5px] text-muted uppercase tracking-[0.06em]">{label}</div>
      <div className="mono text-[14px] font-semibold mt-1">{value}</div>
    </div>
  )
}

const FIELDS = [
  'allowed_image_formats', 'allowed_video_formats', 'max_upload_mb',
  'confidence_threshold', 'smoke_mask_threshold', 'severity_low_max',
  'severity_moderate_max', 'frame_sample_rate', 'auto_generate_pdf', 'max_video_seconds',
  'plate_reading_enabled', 'plate_confidence_threshold',
]

// The name the server gives; an older server only says whether the smoke map runs.
function activeDetector(runtime) {
  if (runtime.smoke_detector) return runtime.smoke_detector
  if (runtime.smoke_map === true) return 'Smoke map (DINOv3)'
  return runtime.smoke_map === false ? 'Backup: SmokeUNet' : ''
}

export default function SettingsPage() {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const user = useSelector((s) => s.auth.user)
  const isAdmin = user?.role === 'admin'
  const { data, status, error, errorDetail, fieldErrors, saveStatus, conflict } = useSelector((s) => s.settings)

  const [form, setForm] = useState(null)
  // Snapshot of the server value `form` was last synced from — dirtiness and
  // the save patch are both computed against THIS, not the live `data`, so a
  // field the user never touched is never resent just because someone else
  // changed it on the server in the meantime (see D14).
  const [baseline, setBaseline] = useState(null)
  // The `data` reference this component has already reacted to — lets the
  // render-phase sync below run at most once per actual change, without an
  // effect (React's documented pattern for adjusting state from a prop/store
  // value that just changed: https://react.dev/learn/you-might-not-need-an-effect).
  const [syncedData, setSyncedData] = useState(null)

  useEffect(() => {
    dispatch(fetchSettings())
  }, [dispatch])

  const dirty = useMemo(() => {
    if (!form || !baseline) return false
    return FIELDS.some((key) => JSON.stringify(form[key]) !== JSON.stringify(baseline[key]))
  }, [form, baseline])

  // Re-sync the form whenever a fresh SettingsObj arrives from the server —
  // but only while there are no unsaved local edits. This covers both the
  // first load AND every subsequent refetch (e.g. another page's own
  // `fetchSettings()` populating the shared store before this page mounts),
  // without ever stomping in-progress typing. While `dirty` is true this
  // deliberately does NOT mark `data` as synced, so it tries again on every
  // render until the edits are saved or discarded.
  if (data && data !== syncedData && !dirty) {
    setSyncedData(data)
    setForm(data)
    setBaseline(data)
  }

  // True once the admin has unsaved edits AND the server's copy has moved
  // on from the snapshot those edits started from — i.e. someone else saved
  // a change in the meantime. Surfaced as a banner rather than silently
  // discarding either side.
  const remoteChangedWhileEditing = useMemo(() => {
    if (!dirty || !baseline || !data) return false
    return FIELDS.some((key) => JSON.stringify(baseline[key]) !== JSON.stringify(data[key]))
  }, [dirty, baseline, data])

  const dirtyKeys = useMemo(() => {
    if (!form || !baseline) return []
    return FIELDS.filter((key) => JSON.stringify(form[key]) !== JSON.stringify(baseline[key]))
  }, [form, baseline])
  const dirtyFieldCount = dirtyKeys.length

  // Inline client-side validation of the fields the admin has changed. Save is
  // blocked while any of them is invalid; the server re-validates regardless.
  const clientErrors = useMemo(() => validateSettings(form, dirtyKeys), [form, dirtyKeys])
  const hasClientErrors = Object.keys(clientErrors).length > 0
  const errFor = (key) => clientErrors[key] || fieldErrors[key]

  const blocker = useUnsavedChangesGuard(dirty && isAdmin)

  useEffect(() => {
    if (saveStatus === 'fulfilled') {
      dispatch(pushToast({ message: 'Settings saved.', variant: 'success' }))
    }
  }, [saveStatus, dispatch])

  // Conflicts and per-field errors have their own inline UI; any other failed
  // save also gets a toast so it is noticed even when the footer is off screen.
  const genericSaveError = saveStatus === 'rejected' && !!error && !conflict && Object.keys(fieldErrors).length === 0
  useEffect(() => {
    if (genericSaveError) {
      dispatch(pushToast({ message: error, variant: 'error' }))
    }
  }, [genericSaveError, error, dispatch])

  const setField = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }))
    if (Object.keys(fieldErrors).length) dispatch(clearFieldErrors())
  }

  const handleReset = () => {
    setForm(data)
    setBaseline(data)
    dispatch(clearFieldErrors())
  }

  // The changed-fields patch, pinned to the `updated_at` this form was loaded
  // from so the server can refuse it if someone else saved in between.
  const buildPatch = () => {
    const patch = {}
    dirtyKeys.forEach((key) => { patch[key] = form[key] })
    return patch
  }

  const submit = async (patch, expectedUpdatedAt) => {
    const body = expectedUpdatedAt ? { ...patch, expected_updated_at: expectedUpdatedAt } : patch
    const result = await dispatch(saveSettings(body))
    if (saveSettings.fulfilled.match(result)) {
      // Adopt the server's authoritative merged state as the new baseline —
      // this also picks up any fields a concurrent save changed that we
      // deliberately left out of our own patch.
      setForm(result.payload)
      setBaseline(result.payload)
    }
  }

  // "Reload latest": drop my edits, take the server's current values.
  const handleReloadLatest = () => {
    const latest = conflict
    dispatch(adoptConflict())
    if (latest) {
      setSyncedData(latest)
      setForm(latest)
      setBaseline(latest)
    }
    dispatch(clearFieldErrors())
  }

  // "Overwrite with mine": resend my changed fields against the server's
  // current updated_at.
  const handleOverwrite = () => {
    if (!conflict) return
    const patch = buildPatch()
    dispatch(dismissConflict())
    return submit(patch, conflict.updated_at)
  }

  const handleSave = async () => {
    if (hasClientErrors || dirtyKeys.length === 0) return
    return submit(buildPatch(), baseline.updated_at)
  }

  async function handleSignOut() {
    await dispatch(logout())
    navigate('/login')
  }

  if (status === 'pending' && !data) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[220px]" />
        <Skeleton className="h-[420px]" />
      </div>
    )
  }

  if (status === 'rejected' && !data) {
    return <ErrorState message={error} onRetry={() => dispatch(fetchSettings())} />
  }

  if (!form) return null

  return (
    <div className="flex flex-col gap-4">
      <ConfirmDialog
        open={blocker?.state === 'blocked'}
        title="Discard unsaved changes?"
        description="You have changes that are not saved. If you leave this page they will be lost."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => blocker.proceed()}
        onCancel={() => blocker.reset()}
      />

      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Configure your workspace and system preferences.</p>
        </div>
      </div>

      {!isAdmin && (
        <p className="text-[12.5px] text-text-2 -mt-1">Only administrators can change system settings.</p>
      )}

      {/* Account */}
      <div className="card">
        <div className="card-head"><h2>Account</h2></div>
        <div className="p-[18px] flex flex-col gap-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <div className="text-[14px] font-semibold">{user?.full_name}</div>
              <div className="text-[12.5px] text-text-2 mt-0.5">{user?.email}</div>
            </div>
            <div className="flex items-center gap-3">
              <span className="sev bg-accent-glow text-accent">
                <i className="bg-accent" />
                {user?.role === 'admin' ? 'Administrator' : 'User'}
              </span>
              <button type="button" className="btn btn-ghost" onClick={handleSignOut}>Sign out</button>
            </div>
          </div>
          <div className="text-[11.5px] text-muted">Member since {formatDate(user?.created_at)}</div>
        </div>
      </div>

      {/* System configuration */}
      <div className="card">
        <div className="card-head">
          <div>
            <h2>System configuration</h2>
            <div className="sub">Applies to every new analysis unless overridden per-upload.</div>
          </div>
          {dirty && isAdmin && <span className="text-[11px] font-semibold text-mod">Unsaved changes</span>}
        </div>

        {conflict && (
          <div
            role="alert"
            data-testid="settings-conflict"
            className="mx-[18px] mt-4 rounded-[9px] border border-mod/30 bg-mod-bg px-3 py-2.5 text-[12px] text-mod"
          >
            <p className="font-semibold">
              Someone else saved these settings after you loaded them. Your changes were not saved.
            </p>
            {dirtyKeys.length > 0 && (
              <ul className="mt-1.5 flex flex-col gap-0.5">
                {dirtyKeys.map((key) => (
                  <li key={key}>
                    <b>{RULES[key]?.label || FORMAT_LABELS[key] || key}</b>: yours{' '}
                    <span className="mono">{fmtValue(form[key])}</span>, server now{' '}
                    <span className="mono">{fmtValue(conflict[key])}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2 mt-2.5">
              <button type="button" className="btn btn-ghost" onClick={handleReloadLatest}>Reload latest</button>
              <button type="button" className="btn btn-pri" onClick={handleOverwrite}>Overwrite with mine</button>
            </div>
          </div>
        )}

        {remoteChangedWhileEditing && !conflict && (
          <div
            role="alert"
            className="mx-[18px] mt-4 rounded-[9px] border border-mod/30 bg-mod-bg px-3 py-2.5 text-[12px] text-mod"
          >
            Someone else changed these settings while you were editing. Saving now will only apply the
            field{dirtyFieldCount === 1 ? '' : 's'} you changed here. Everything else keeps its value.{' '}
            <button type="button" className="link" style={{ color: 'inherit' }} onClick={handleReset}>
              Discard my edits and reload the latest values
            </button>
            .
          </div>
        )}

        <div className="p-[18px] grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
          <ChipEditor
            label="Allowed image formats"
            values={form.allowed_image_formats}
            onChange={(v) => setField('allowed_image_formats', v)}
            disabled={!isAdmin}
            fieldError={errFor('allowed_image_formats')}
            whitelist={FORMAT_FIELDS.allowed_image_formats.whitelist}
          />
          <ChipEditor
            label="Allowed video formats"
            values={form.allowed_video_formats}
            onChange={(v) => setField('allowed_video_formats', v)}
            disabled={!isAdmin}
            fieldError={errFor('allowed_video_formats')}
            whitelist={FORMAT_FIELDS.allowed_video_formats.whitelist}
          />
          <NumberField
            label="Max upload size"
            value={form.max_upload_mb}
            onChange={(v) => setField('max_upload_mb', v)}
            disabled={!isAdmin}
            min={1}
            suffix="MB"
            max={RULES.max_upload_mb.max}
            fieldError={errFor('max_upload_mb')}
          />
          <NumberField
            label="Max video duration"
            value={form.max_video_seconds}
            onChange={(v) => setField('max_video_seconds', v)}
            disabled={!isAdmin}
            min={1}
            suffix="sec"
            max={RULES.max_video_seconds.max}
            fieldError={errFor('max_video_seconds')}
          />
          <NumberField
            label="Frame sample rate"
            value={form.frame_sample_rate}
            onChange={(v) => setField('frame_sample_rate', v)}
            disabled={!isAdmin}
            min={1}
            suffix="frames"
            max={RULES.frame_sample_rate.max}
            fieldError={errFor('frame_sample_rate')}
          />

          <div className="flex items-center justify-between gap-3 sm:col-span-1">
            <div>
              <b className="text-[12.5px] font-[550] block">Auto-generate PDF report</b>
              <span className="text-[11px] text-muted">Create a report automatically when an analysis completes</span>
            </div>
            <Switch
              checked={form.auto_generate_pdf}
              onCheckedChange={(v) => setField('auto_generate_pdf', v)}
              disabled={!isAdmin}
              aria-label="Auto-generate PDF report"
            />
          </div>

          <div className="flex items-center justify-between gap-3 sm:col-span-1">
            <div>
              <b className="text-[12.5px] font-[550] block">Read number plates</b>
              <span className="text-[11px] text-muted">Read the plate of each smoking vehicle during an analysis</span>
            </div>
            <Switch
              checked={form.plate_reading_enabled !== false}
              onCheckedChange={(v) => setField('plate_reading_enabled', v)}
              disabled={!isAdmin}
              aria-label="Read number plates"
            />
          </div>

          <SliderField
            label="Plate confidence threshold"
            value={form.plate_confidence_threshold}
            onChange={(v) => setField('plate_confidence_threshold', v)}
            disabled={!isAdmin}
            hint="Plates read below this confidence are marked 'Check' instead of 'Read'."
            min={RULES.plate_confidence_threshold.min}
            max={RULES.plate_confidence_threshold.max}
            errorId="err-plate_confidence_threshold"
            invalid={!!errFor('plate_confidence_threshold')}
          />
          <SliderPairError id="err-plate_confidence_threshold" message={errFor('plate_confidence_threshold')} />

          <SliderField
            label="Vehicle threshold"
            value={form.confidence_threshold}
            onChange={(v) => setField('confidence_threshold', v)}
            disabled={!isAdmin}
            hint="How sure the app must be that something is a vehicle."
            min={RULES.confidence_threshold.min}
            max={RULES.confidence_threshold.max}
            errorId="err-confidence_threshold"
            invalid={!!errFor('confidence_threshold')}
          />
          <SliderField
            label="Smoke threshold"
            value={form.smoke_mask_threshold}
            onChange={(v) => setField('smoke_mask_threshold', v)}
            disabled={!isAdmin}
            hint="How strong smoke must be before it is reported. 0.50 is the tested setting."
            min={RULES.smoke_mask_threshold.min}
            max={RULES.smoke_mask_threshold.max}
            errorId="err-smoke_mask_threshold"
            invalid={!!errFor('smoke_mask_threshold')}
          />
          <SliderPairError id="err-confidence_threshold" message={errFor('confidence_threshold')} />
          <SliderPairError id="err-smoke_mask_threshold" message={errFor('smoke_mask_threshold')} />

          <SliderField
            label="Severity: low max"
            value={form.severity_low_max}
            onChange={(v) => setField('severity_low_max', v)}
            disabled={!isAdmin}
            hint="At or below this severity score, detections are classified 'Low'."
            min={RULES.severity_low_max.min}
            max={RULES.severity_low_max.max}
            errorId="err-severity_low_max"
            invalid={!!errFor('severity_low_max')}
          />
          <SliderField
            label="Severity: moderate max"
            value={form.severity_moderate_max}
            onChange={(v) => setField('severity_moderate_max', v)}
            disabled={!isAdmin}
            hint="At or below this score, 'Moderate'; above it, 'High'."
            min={RULES.severity_moderate_max.min}
            max={RULES.severity_moderate_max.max}
            errorId="err-severity_moderate_max"
            invalid={!!errFor('severity_moderate_max')}
          />
          <SliderPairError id="err-severity_low_max" message={errFor('severity_low_max')} />
          <SliderPairError id="err-severity_moderate_max" message={errFor('severity_moderate_max')} />
        </div>

        {genericSaveError && (
          <div role="alert" className="text-[12px] text-high px-[18px] pb-2">
            <p>{error}</p>
            {errorDetail && (
              <details className="mt-1 text-muted">
                <summary className="cursor-pointer">Details</summary>
                <p className="mono mt-1 break-words">{errorDetail}</p>
              </details>
            )}
          </div>
        )}

        {isAdmin && (
          <div className="flex items-center justify-end gap-2 px-[18px] pb-[18px]">
            <button type="button" className="btn btn-ghost" onClick={handleReset} disabled={!dirty}>
              Reset
            </button>
            <button
              type="button"
              className="btn btn-pri disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={handleSave}
              disabled={!dirty || hasClientErrors || saveStatus === 'pending'}
            >
              {saveStatus === 'pending' && <Spinner size={14} />}
              {saveStatus === 'pending' ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        )}
      </div>

      {/* Runtime — read-only */}
      {isAdmin && data?.runtime && (
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Runtime</h2>
              <div className="sub">Read-only. What a new analysis uses.</div>
            </div>
          </div>
          <div className="p-[18px] grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            <StatChip label="Device" value={data.runtime.device} />
            {activeDetector(data.runtime) && (
              <div className="col-span-2">
                <StatChip label="Smoke detector" value={activeDetector(data.runtime)} />
              </div>
            )}
            <StatChip label="Backup segmenter" value={data.runtime.segmenter_mode} />
            <StatChip label="YOLO weights" value={data.runtime.yolo_weights_present ? 'Present' : 'Missing'} />
            <StatChip label="Backup weights" value={data.runtime.segmenter_weights_present ? 'Present' : 'Missing'} />
            <StatChip label="Worker threads" value={data.runtime.worker_threads} />
            {data.runtime.model_metrics ? (
              <>
                <p className="col-span-full text-[11.5px] text-muted">Scores of the backup model SmokeUNet, not of the smoke map.</p>
                <StatChip label="Dice" value={fmtMetric(data.runtime.model_metrics.dice)} />
                <StatChip label="IoU" value={fmtMetric(data.runtime.model_metrics.iou)} />
                <StatChip label="Pixel accuracy" value={fmtMetric(data.runtime.model_metrics.pixel_accuracy)} />
              </>
            ) : (
              <StatChip label="Model metrics" value="Unavailable" />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
