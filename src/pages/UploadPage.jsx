import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '../components/ui/select'
import { Slider } from '../components/ui/slider'
import { Switch } from '../components/ui/switch'
import Spinner from '../components/ui/Spinner'
import UploadQueue from '../components/UploadQueue'
import { setSetting, resetSettings, resolveDisplaySettings, startAnalysis } from '../features/analysis/analysisSlice'
import { addFiles as addFilesAction, uploadFile, removeFile } from '../features/upload/uploadSlice'
import { fetchSettings } from '../features/settings/settingsSlice'
import { pushToast } from '../features/ui/uiSlice'
import useMediaQuery from '../hooks/useMediaQuery'
import { activeDetector } from '../lib/detectors'

/* ─────────────────────────────────────────────
   Constants & validation — the hardcoded lists below are ONLY the fallback
   used while /api/settings hasn't loaded yet (or couldn't load at all); once
   it has, the live allowed_image_formats / allowed_video_formats /
   max_upload_mb drive validation and the dropzone hint text.
───────────────────────────────────────────── */

const FALLBACK_IMAGE_FORMATS = ['jpg', 'jpeg', 'png']
const FALLBACK_VIDEO_FORMATS = ['mp4', 'avi', 'mov']
// A conservative guess (matches the API contract's own documented default),
// not an optimistic one — advertising a limit the server doesn't actually
// honour just means the operator waits out an entire doomed upload before
// finding out. Only ever used when the real limit truly could not be read.
const FALLBACK_MAX_MB = 512

function fileExt(name) {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
}

function fmtLimit(mb) {
  if (mb >= 1024) return `${(mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1)} GB`
  return `${mb} MB`
}

function validateFile(file, { formats, maxBytes, maxMb }) {
  const ext = fileExt(file.name)
  if (!formats.includes(ext)) return 'Unsupported media type'
  if (file.size > maxBytes) return `Exceeds ${fmtLimit(maxMb)} limit`
  return null
}

/* ─────────────────────────────────────────────
   Inline SVG icons — verbatim from mockup
───────────────────────────────────────────── */

function IconUpload() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v3a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-3"/>
      <path d="M12 3v12"/>
      <path d="m7 8 5-5 5 5"/>
    </svg>
  )
}

/* ─────────────────────────────────────────────
   Main page
───────────────────────────────────────────── */

/* Shown where the server has not said which model runs: never guess one. */
const UNNAMED_MODEL = 'Chosen by the system'

/* Friendly name for the backend's vehicle detector id (runtime.detector_model), e.g.
   yolo11n -> "YOLO11n", yolov8n -> "YOLOv8n". Unknown ids are shown as-is;
   an absent field (settings not loaded, or an older backend) names none, as
   the backend's default depends on what is installed. */
function detectorDisplayName(id) {
  if (typeof id !== 'string' || !id.trim()) return UNNAMED_MODEL
  const raw = id.trim()
  const m = /^yolo(v?)(\d+)([a-z]?)$/i.exec(raw)
  if (!m) return raw
  return `YOLO${m[1].toLowerCase()}${m[2]}${m[3].toLowerCase()}`
}

export default function UploadPage() {
  const [dragOver, setDragOver] = useState(false)
  const [starting, setStarting] = useState(false)
  // Touch screens can't drag files, so the dropzone copy says "tap" there.
  const isTouch = useMediaQuery('(pointer: coarse)')

  const dispatch = useDispatch()
  const navigate = useNavigate()
  const settings = useSelector((s) => s.analysis.settings)
  const queueItems = useSelector((s) => s.upload.items)
  const liveSettings = useSelector((s) => s.settings.data)
  const liveSettingsStatus = useSelector((s) => s.settings.status)
  const liveSettingsError = useSelector((s) => s.settings.error)
  const display = resolveDisplaySettings(settings, liveSettings)
  const runtime = liveSettings?.runtime
  const smokeModelLabel = (runtime && activeDetector(runtime)) || UNNAMED_MODEL
  const vehicleModelLabel = detectorDisplayName(runtime?.detector_model)
  const { frameSampling, sensitivity, autoPdf } = display
  const isCustom =
    settings.sensitivity != null || settings.frameSampling != null || settings.autoPdf != null
  // Store an override only when it differs from the system default; setting a
  // control back to the default returns it to "follow the system" (null).
  const setOverride = (key, value) =>
    dispatch(setSetting({ key, value: value === display.defaults[key] ? null : value }))

  const inputRef = useRef(null)

  // Pull the live upload limits once on mount; UploadPage always wants a
  // fresh read since limits are admin-configurable.
  useEffect(() => {
    dispatch(fetchSettings())
  }, [dispatch])

  // The fetch genuinely failed and nothing was ever cached — the limits
  // below are the conservative fallback, not a confirmed value, and the UI
  // says so rather than presenting a guess as fact.
  const limitsUnknown = !liveSettings && liveSettingsStatus === 'rejected'

  const limits = useMemo(() => {
    const imageFormats = liveSettings?.allowed_image_formats || FALLBACK_IMAGE_FORMATS
    const videoFormats = liveSettings?.allowed_video_formats || FALLBACK_VIDEO_FORMATS
    const maxMb = liveSettings?.max_upload_mb || FALLBACK_MAX_MB
    return {
      formats: [...imageFormats, ...videoFormats].map((f) => f.toLowerCase()),
      imageFormats,
      videoFormats,
      maxMb,
      maxBytes: maxMb * 1024 * 1024,
    }
  }, [liveSettings])

  const acceptAttr = useMemo(
    () => limits.formats.map((f) => `.${f}`).join(','),
    [limits.formats]
  )

  /* ── Add files → build serializable items, push to Redux, start real upload ── */
  const addFiles = useCallback(
    (fileList) => {
      const incoming = Array.from(fileList)
      // Grows as we walk `incoming`, so two files in the SAME selection that
      // happen to share a name+size (e.g. two cameras' identically-sized
      // clips, both literally named clip.mp4) are caught too, not just
      // duplicates of something already in the queue.
      const seenKeys = new Set(queueItems.map((i) => `${i.name}|${i.size}`))
      const skippedNames = []

      incoming.forEach((f) => {
        const key = `${f.name}|${f.size}`
        const id = crypto.randomUUID()

        if (seenKeys.has(key)) {
          // Surfaced explicitly — silently dropping this meant the second
          // camera's footage was never analyzed, with nothing to notice.
          skippedNames.push(f.name)
          dispatch(
            addFilesAction([
              {
                id,
                name: f.name,
                size: f.size,
                type: f.type,
                previewUrl: null,
                progress: 0,
                status: 'rejected',
                sub: '',
                error: 'This file is already in the queue (same name and size).',
                media_id: null,
              },
            ])
          )
          return
        }
        seenKeys.add(key)

        const error = validateFile(f, limits)
        const isImage = f.type === 'image/jpeg' || f.type === 'image/png'

        if (error) {
          // Rejected client-side — no preview, no upload attempt.
          dispatch(
            addFilesAction([
              {
                id,
                name: f.name,
                size: f.size,
                type: f.type,
                previewUrl: null,
                progress: 0,
                status: 'rejected',
                sub: '',
                error,
                media_id: null,
              },
            ])
          )
          return
        }

        // Valid — derive serializable fields only (never store the File in Redux).
        const item = {
          id,
          name: f.name,
          size: f.size,
          type: f.type,
          previewUrl: isImage ? URL.createObjectURL(f) : null,
          progress: 0,
          status: 'queued',
          sub: 'Waiting to upload…',
          error: null,
          media_id: null,
        }
        dispatch(addFilesAction([item]))
        dispatch(uploadFile({ file: f, clientId: id }))
      })

      if (skippedNames.length === 1) {
        dispatch(pushToast({
          message: `Skipped "${skippedNames[0]}" because it is already in the queue (same name and size).`,
          variant: 'error',
        }))
      } else if (skippedNames.length > 1) {
        dispatch(pushToast({
          message: `Skipped ${skippedNames.length} ${skippedNames.length === 1 ? 'file' : 'files'} already in the queue (same name and size).`,
          variant: 'error',
        }))
      }
    },
    [dispatch, queueItems, limits]
  )

  /* ── Drag handlers ── */
  const onDragEnter = (e) => { e.preventDefault(); e.stopPropagation(); setDragOver(true) }
  const onDragOver  = (e) => { e.preventDefault(); e.stopPropagation(); setDragOver(true) }
  const onDragLeave = (e) => {
    e.preventDefault(); e.stopPropagation()
    if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false)
  }
  const onDrop = (e) => {
    e.preventDefault(); e.stopPropagation(); setDragOver(false)
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files)
  }

  const openPicker = () => inputRef.current?.click()

  // ready files = fully-uploaded rows with a server media_id
  const uploadedItems = queueItems.filter((i) => i.status === 'uploaded' && i.media_id)
  const readyCount = uploadedItems.length

  const handleStartAnalysis = async () => {
    if (readyCount === 0 || starting) return
    setStarting(true)
    try {
      const results = await Promise.all(
        uploadedItems.map(async (item) => {
          const result = await dispatch(startAnalysis({ media_id: item.media_id, settings }))
          // A file with a run leaves the queue, so the next Start cannot run
          // it again. One that failed to start stays for a retry.
          if (startAnalysis.fulfilled.match(result) || result.payload?.code === 'analysis_in_progress') {
            if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
            dispatch(removeFile(item.id))
          }
          return result
        })
      )
      // A 409 analysis_in_progress is not a failure: the media already has a
      // run in flight, and the body names it. Treat it as started elsewhere.
      const succeeded = results.filter((r) => startAnalysis.fulfilled.match(r))
      const alreadyRunning = results.filter(
        (r) => startAnalysis.rejected.match(r) && r.payload?.code === 'analysis_in_progress' && r.payload?.analysis_id
      )
      const failedCount = results.length - succeeded.length - alreadyRunning.length
      if (failedCount > 0) {
        dispatch(
          pushToast({
            message: `${failedCount} of ${results.length} analyses failed to start.`,
            variant: 'error',
          })
        )
      }
      const openIds = [
        ...succeeded.map((r) => r.payload.analysis_id),
        ...alreadyRunning.map((r) => r.payload.analysis_id),
      ]
      if (openIds.length === 1) {
        if (alreadyRunning.length === 1 && succeeded.length === 0) {
          dispatch(pushToast({ message: 'Already being analyzed. Opening the running analysis.', variant: 'info' }))
        }
        navigate(`/analysis/${openIds[0]}`)
      } else if (openIds.length > 1) {
        const newCount = succeeded.length
        const message = !alreadyRunning.length
          ? `Started ${newCount} analyses.`
          : newCount === 0
            ? `${alreadyRunning.length} analyses already being analyzed.`
            : `Started ${newCount} ${newCount === 1 ? 'analysis' : 'analyses'}; ${alreadyRunning.length} already being analyzed.`
        dispatch(pushToast({ message, variant: 'success' }))
        navigate('/analysis')
      }
    } finally {
      setStarting(false)
    }
  }

  return (
    <div className={'flex flex-col xl:h-full' + (queueItems.length > 0 ? ' max-xl:pb-28' : '')}>
      {/* Page header */}
      <div className="page-head">
        <div>
          <h1>Upload media</h1>
          <p>Add traffic videos or images for emission analysis.</p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }} />
      </div>

      {/* Hidden file input */}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={acceptAttr}
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files?.length) addFiles(e.target.files)
          e.target.value = ''
        }}
      />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_372px] gap-4 xl:flex-1 xl:min-h-0">
        {/* ── LEFT column ── */}
        <div className="flex flex-col min-h-0">
          {limitsUnknown && (
            <div role="alert" className="card mb-4 px-4 py-3 text-[12px] text-mod border border-mod/30 bg-mod-bg">
              Upload limits could not be loaded{liveSettingsError ? ` (${liveSettingsError})` : ''}. Showing a
              conservative {fmtLimit(FALLBACK_MAX_MB)} estimate until this is confirmed. Large media may still be
              rejected by the server.{' '}
              <button type="button" className="link" style={{ color: 'inherit' }} onClick={() => dispatch(fetchSettings())}>
                Retry
              </button>
            </div>
          )}

          {/* Dropzone */}
          {/* Non-interactive group: the only focusable control inside is the
              "browse media" button, so there are no nested interactive controls.
              The click handler is a pointer convenience; keyboard users use the button. */}
          <div
            className="card p-2.5 cursor-pointer"
            onClick={openPicker}
            onDragEnter={onDragEnter}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            role="group"
            aria-label="Upload media"
          >
            <div
              className={
                'border-[1.5px] border-dashed rounded-[11px] flex flex-col items-center justify-center min-h-[220px] sm:min-h-[260px] xl:min-h-[300px] py-7 px-4 text-center transition-[border-color,background] duration-150 ease-out ' +
                (dragOver ? 'border-accent bg-[rgba(250,250,250,0.04)]' : 'border-white/40')
              }
            >
              <div className="w-[58px] h-[58px] rounded-[16px] bg-accent-glow text-accent flex items-center justify-center mb-[18px] shadow-[0_0_0_8px_rgba(255,255,255,0.05)]">
                <IconUpload />
              </div>
              <h2 className="text-[16.5px] font-[620]">{isTouch ? 'Tap to choose media' : 'Drag & drop traffic media'}</h2>
              <p className="text-[13px] text-text-2 mt-[7px]">
                or{' '}
                <button
                  type="button"
                  className="link"
                  onClick={(e) => { e.stopPropagation(); openPicker() }}
                >
                  browse media
                </button>{' '}
                {isTouch ? 'from your device' : 'from your computer'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 mt-5">
                {limits.formats.map((f) => (
                  <span key={f} className="text-[10.5px] font-semibold tracking-[0.04em] border border-line-2 rounded-[6px] py-1 px-[9px] text-text-2">
                    {f.toUpperCase()}
                  </span>
                ))}
              </div>
              <p className="text-[11.5px] text-muted mt-2.5">Up to {fmtLimit(limits.maxMb)} per file</p>
            </div>
          </div>

          {/* Upload queue — shared, Redux-backed widget */}
          <UploadQueue className="mt-4 min-h-[200px] xl:flex-1 xl:min-h-0" />
        </div>

        {/* ── RIGHT column — Analysis settings ── */}
        <div className="flex flex-col min-h-0">
        <div className="card">
          <div className="card-head">
            <h2 className="text-[13.5px] font-semibold">Analysis settings</h2>
            <div className="flex items-center gap-2 text-[11px] text-muted">
              <span data-testid="settings-mode">{isCustom ? 'Custom' : 'Using system defaults'}</span>
              {isCustom && (
                <button type="button" className="link" onClick={() => dispatch(resetSettings())}>
                  Reset to defaults
                </button>
              )}
            </div>
          </div>
          <div className="pt-1.5 pb-[18px] px-[18px]">
            {/* The user does not choose the models, so these are read-outs, not
                pickers. */}
            {[
              ['smoke-model-label', 'Smoke detection', smokeModelLabel],
              ['vehicle-model-label', 'Vehicle detection', vehicleModelLabel],
            ].map(([id, label, model]) => (
              <div key={id}>
                <label id={id} className="block text-[12.5px] font-[560] text-[#d4d4d4] mt-4 mb-2">{label}</label>
                {/* min-h, not h: a backup detector's name takes two lines. */}
                <div
                  aria-labelledby={id}
                  className="min-h-9 flex items-center rounded-[9px] border border-line-2 bg-bg-2 px-3 py-1.5 text-[13px] text-text-2"
                >
                  {model}
                </div>
              </div>
            ))}
            {/* Both extras of a video belong to the smoke map, and either can be
                left out. */}
            <p data-testid="model-help" className="text-[11px] text-muted mt-1.5">
              {runtime?.smoke_map === true
                ? 'Chosen by the system. Videos may also use a motion model and a second vehicle detector.'
                : 'Chosen by the system.'}
            </p>

            <label className="block text-[12.5px] font-[560] text-[#d4d4d4] mt-4 mb-2">Smoke sensitivity</label>
            <div className="pt-1.5 px-0.5">
              <Slider
                value={[sensitivity]}
                onValueChange={(v) => setOverride('sensitivity', v[0])}
                min={0}
                max={100}
                step={1}
                aria-label="Smoke sensitivity"
              />
              <div className="flex justify-between text-[10.5px] text-muted mt-[9px]">
                <span>Low</span>
                <span>Balanced</span>
                <span>Strict</span>
              </div>
              <p className="text-[11px] text-muted mt-1.5">
                Strict reports only strong, clearly visible smoke, with fewer false alarms. Low also
                reports weak smoke.
              </p>
            </div>

            <label className="block text-[12.5px] font-[560] text-[#d4d4d4] mt-4 mb-2">Frame sampling</label>
            <Select value={frameSampling} onValueChange={(v) => setOverride('frameSampling', v)}>
              <SelectTrigger aria-label="Frame sampling">
                <SelectValue placeholder="Select sampling" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="every1">Every frame</SelectItem>
                <SelectItem value="every5">Every 5th frame</SelectItem>
                <SelectItem value="every10">Every 10th frame</SelectItem>
                {![1, 5, 10].some((n) => frameSampling === `every${n}`) && (
                  <SelectItem value={frameSampling}>
                    Every {frameSampling.replace('every', '')}th frame
                  </SelectItem>
                )}
              </SelectContent>
            </Select>

            {/* License plate redaction / night-mode enhancement toggles were
                removed — they were never implemented server-side (silently
                dropped by the settings→API mapping), so they looked live
                but did nothing. Only the toggle that actually has an effect
                remains. */}
            <div className="mt-[22px] flex flex-col gap-[15px]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <b className="text-[12.5px] font-[550] block">Auto-generate PDF report</b>
                  <span className="text-[11px] text-muted">Create report when analysis completes</span>
                </div>
                <Switch checked={autoPdf} onCheckedChange={(v) => setOverride('autoPdf', v)} aria-label="Auto-generate PDF report" />
              </div>
            </div>

            {/* With a queue, this block pins to the bottom of the viewport below
                xl so Start analysis is reachable without scrolling past the
                queue. On desktop it stays in the card as before. */}
            <div
              className={
                'mt-[22px] ' +
                (queueItems.length > 0
                  ? 'max-xl:fixed max-xl:inset-x-0 max-xl:bottom-0 max-xl:z-30 max-xl:mt-0 max-xl:bg-surface max-xl:border-t max-xl:border-line max-xl:px-4 max-xl:pt-3 max-xl:pb-3'
                  : '')
              }
            >
              <button
                className="btn btn-pri w-full h-11 xl:h-[42px] justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                type="button"
                disabled={readyCount === 0 || starting}
                onClick={handleStartAnalysis}
              >
                {starting && <Spinner size={14} />}
                {starting ? 'Starting…' : 'Start analysis'}
              </button>

              <p className="text-[11.5px] text-muted text-center mt-3">
                {readyCount} ready file{readyCount !== 1 ? 's' : ''}. Processing time depends on the length of
                each file and the speed of the server.
              </p>
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  )
}
