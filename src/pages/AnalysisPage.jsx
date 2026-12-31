import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import usePolling from '../hooks/usePolling'
import useRefetchOnMediaError from '../hooks/useRefetchOnMediaError'
import { asArray, finiteOr, fmtFixed } from '../lib/safe'
import { formatDateTime, formatConfidence } from '../lib/format'
import AnalysisCard from '../components/AnalysisCard'
import useMediaQuery from '../hooks/useMediaQuery'
import {
  pollStatus,
  syncActiveJobs,
  fetchAnalysis,
  generateReport,
  startAnalysis,
  cancelAnalysis,
  isTerminalStatus,
  selectActiveJobs,
  selectActiveJobIds,
  prunePolling,
  selectPollConnectionLost,
  selectPollError,
  clearPollError,
} from '../features/analysis/analysisSlice'
import { fetchHistory } from '../features/history/historySlice'
import { pushToast } from '../features/ui/uiSlice'
import { useModalFocusTrap } from '../hooks/useModalFocusTrap'
import SeverityDistribution from '../components/SeverityDistribution'
import SeverityBadge from '../components/ui/SeverityBadge'
import Pagination from '../components/ui/Pagination'
import StatusBadge from '../components/ui/StatusBadge'
import PipelineSteps from '../components/analysis/PipelineSteps'
import MediaPreview from '../components/analysis/MediaPreview'
import ResultMedia from '../components/analysis/ResultMedia'
import IdentifiedVehicles from '../components/analysis/IdentifiedVehicles'
import PlateCell from '../components/analysis/PlateCell'
import UnidentifiedSmoke from '../components/analysis/UnidentifiedSmoke'
import { isFinished, stageLabel, pipelineStepIndex, describeFailure, LOAD_ERROR_MESSAGE } from '../lib/analysisStatus'
import Spinner from '../components/ui/Spinner'
import Skeleton from '../components/ui/Skeleton'
import EmptyState from '../components/ui/EmptyState'
import ErrorState from '../components/ui/ErrorState'
import InfoTooltip from '../components/ui/InfoTooltip'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import { apiDownload, mediaUrl } from '../lib/api'
import { severityCountsToDistribution } from '../lib/severity'
import { nextReportPollDelayMs, reportBudgetRemainingMs } from '../lib/reportBudget'
import { reportStatusOf, serverIsGeneratingReport, serverHasNoReportComing } from '../lib/reportStatus'
import { VEHICLE_DETECTIONS_LABEL, VEHICLE_DETECTIONS_TOOLTIP_TEXT } from '../lib/copy'
import { foldUnidentified, pictureOfFrame, vehicleTypeLabel } from '../lib/vehicles'

function ordinalSuffix(n) {
  const j = n % 10
  const k = n % 100
  if (j === 1 && k !== 11) return 'st'
  if (j === 2 && k !== 12) return 'nd'
  if (j === 3 && k !== 13) return 'rd'
  return 'th'
}

// `frame_sample_rate` from `settings_snapshot` -> "every 5th frame" (or
// "every frame" for the rate=1 case) — the sampling context shown next to
// the vehicle-detections stat so the raw count is interpretable.
function fmtSampleRate(rate) {
  if (rate === null || rate === undefined) return null
  if (rate <= 1) return 'every frame'
  return `every ${rate}${ordinalSuffix(rate)} frame`
}

function pluralFrames(n) {
  if (n === null || n === undefined) return 'Frames processed: —'
  return `${n} ${n === 1 ? 'frame' : 'frames'} processed`
}

function positiveNumber(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null
}

function positiveInt(v) {
  const n = positiveNumber(v)
  return n === null ? null : Math.round(n)
}

function fmtSeconds(sec) {
  if (sec === null || sec === undefined) return '—'
  const total = Math.max(0, Math.round(sec))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/* ───────────────────────── Elapsed timer ───────────────────────── */
function useElapsed(startedAt, active) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    if (!active || !startedAt) return undefined
    const start = new Date(startedAt).getTime()
    if (Number.isNaN(start)) return undefined
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000)))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [startedAt, active])
  return elapsed
}

/* ───────────────────────── Frame lightbox ───────────────────────── */
function FrameLightbox({ frames, index, setIndex, onClose, onImageError }) {
  // Escape + focus-in/Tab-trap/focus-restore are handled by the shared hook;
  // only the arrow-key frame navigation is unique to this dialog.
  const dialogRef = useModalFocusTrap(true, onClose)

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, frames.length - 1))
      else if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0))
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [frames.length, setIndex])

  if (!frames.length) return null

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Annotated frame viewer">
      <div className="absolute inset-0 bg-black/85" aria-hidden="true" onClick={onClose} />
      <div ref={dialogRef} tabIndex={-1} className="relative max-w-[min(90vw,900px)] max-h-[85vh] flex flex-col items-center gap-3">
        <img
          src={mediaUrl(frames[index])}
          onError={() => onImageError?.(frames[index])}
          alt={`Annotated frame ${index + 1} of ${frames.length}`}
          className="max-h-[75vh] max-w-full rounded-[10px] border border-line-2 object-contain"
        />
        <div className="flex items-center gap-4 text-[12.5px] text-text-2">
          <button
            type="button"
            aria-label="Previous frame"
            className="btn btn-ghost h-8 px-3 disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(i - 1, 0))}
          >
            ←
          </button>
          <span className="mono">{index + 1} / {frames.length}</span>
          <button
            type="button"
            aria-label="Next frame"
            className="btn btn-ghost h-8 px-3 disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={index === frames.length - 1}
            onClick={() => setIndex((i) => Math.min(i + 1, frames.length - 1))}
          >
            →
          </button>
          <button type="button" className="btn btn-ghost h-8 px-3" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

// Polls a single tracked job's status. Renders nothing — `usePolling` (now
// hardened against duplicate/overlapping chains, see the hook itself) does
// all the work and its own cleanup on unmount, so mounting/unmounting one of
// these per active job id is enough to start and stop polling exactly with
// the set of jobs actually in flight.
function JobPoller({ jobId }) {
  usePolling(pollStatus, jobId, {
    isDone: (result) => isTerminalStatus(result?.payload?.status),
  })
  return null
}

const INDEX_REFRESH_MS = 5000

/* ───────────────────────── Index (list) view ───────────────────────── */
function AnalysisIndexView() {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const { items, status } = useSelector((s) => s.history)
  const stacked = useMediaQuery('(max-width: 639px)')
  // Every active job gets its OWN poller (below) — without this, jobs
  // started/observed elsewhere in the SPA session sit in `polling` with no
  // live view ever refreshing their status, so a completed job's badge/entry
  // here can go stale indefinitely (the "sidebar says 3 running forever" bug).
  const inFlight = useSelector(selectActiveJobs)
  const activeJobIds = useSelector(selectActiveJobIds)

  const load = useCallback(() => {
    dispatch(fetchHistory({ page: 1, page_size: 20, ordering: '-created_at' }))
    dispatch(syncActiveJobs())
  }, [dispatch])

  useEffect(() => {
    load()
  }, [load])

  // Keep the table and the tracked set in step with the server while the
  // page is open (jobs may be started/finished elsewhere).
  useEffect(() => {
    const t = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) load()
    }, INDEX_REFRESH_MS)
    return () => clearInterval(t)
  }, [load])

  // Refresh the table as soon as a tracked job reaches a terminal state
  // (the active set shrinks) instead of leaving "Queued 0 0.00" rows.
  const prevActiveCount = useRef(activeJobIds.length)
  useEffect(() => {
    if (activeJobIds.length < prevActiveCount.current) {
      dispatch(fetchHistory({ page: 1, page_size: 20, ordering: '-created_at' }))
    }
    prevActiveCount.current = activeJobIds.length
  }, [activeJobIds.length, dispatch])

  // One-time sweep of anything already terminal from a previous session/tab
  // so a stale entry can never inflate the "N active" count on first paint.
  useEffect(() => {
    dispatch(prunePolling())
  }, [dispatch])

  return (
    <div className="flex flex-col">
      {/* Invisible — one live poller per active job, so this view (unlike
          the old version) actually keeps their status moving. */}
      {activeJobIds.map((id) => <JobPoller key={id} jobId={id} />)}

      <div className="page-head">
        <div>
          <h1>Analyses</h1>
          <p>Track running analyses and open past results.</p>
        </div>
      </div>

      {status === 'pending' && !items.length ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : status === 'rejected' && !items.length ? (
        <ErrorState message="We couldn't load your analyses. Check your connection and try again." onRetry={load} />
      ) : !items.length && !inFlight.length ? (
        <EmptyState
          title="No analyses yet"
          description="Upload traffic media to run your first smoke detection analysis."
          action={
            <button type="button" className="btn btn-pri" onClick={() => navigate('/upload')}>
              Upload media
            </button>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          {inFlight.length > 0 && (
            <div className="card">
              <div className="card-head">
                <h2 className="text-[13.5px] font-semibold">In progress</h2>
                <span className="sev" style={{ background: 'var(--accent-glow)', color: 'var(--accent)' }}>
                  <i style={{ background: 'var(--accent)' }} />
                  {inFlight.length} active
                </span>
              </div>
              <div className="py-3.5 px-[18px] flex flex-col gap-4">
                {inFlight.map((job) => (
                  <button
                    key={job.job_id}
                    type="button"
                    className="text-left w-full bg-transparent border-none p-0 cursor-pointer"
                    onClick={() => navigate(`/analysis/${job.analysis_id}`)}
                  >
                    {job.filename && (
                      <div className="text-[13px] font-[550] truncate" title={job.filename}>{job.filename}</div>
                    )}
                    <div className="flex justify-between text-[13px]">
                      <b className="font-[550]">{stageLabel(job.stage)}</b>
                      <span className="mono text-accent font-semibold text-[12px]">{job.progress ?? 0}%</span>
                    </div>
                    <div className="h-1.5 rounded-[99px] bg-[rgba(148,163,184,0.12)] mt-2 mb-1.5 overflow-hidden">
                      <i className="block h-full rounded-[99px] bg-[#e5e5e5]" style={{ width: `${job.progress ?? 0}%` }} />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {items.length > 0 && (
            <div className="card overflow-hidden">
              <div className="card-head">
                <h2 className="text-[13.5px] font-semibold">Recent analyses</h2>
              </div>
              {stacked ? (
                <ul className="flex flex-col gap-3 p-3" aria-label="Recent analyses">
                  {items.map((row) => (
                    <AnalysisCard
                      key={row.analysis_id}
                      row={row}
                      onClick={(e) => {
                        if (e.defaultPrevented || e.target.closest('a, button, input, [role="button"]')) return
                        navigate(`/analysis/${row.analysis_id}`)
                      }}
                      actions={<Link className="btn btn-ghost h-11 flex-1 justify-center" to={`/analysis/${row.analysis_id}`}>View</Link>}
                    />
                  ))}
                </ul>
              ) : (
              <div className="relative overflow-x-auto scroll-x-affordance" tabIndex={0} role="region" aria-label="Recent analyses table, scrollable">
                <table>
                  <tbody>
                    <tr>
                      <th>Source</th>
                      <th>
                        <span className="inline-flex items-center gap-1.5">
                          {VEHICLE_DETECTIONS_LABEL}
                          <InfoTooltip label={`What does "${VEHICLE_DETECTIONS_LABEL}" mean?`}>
                            {VEHICLE_DETECTIONS_TOOLTIP_TEXT}
                          </InfoTooltip>
                        </span>
                      </th>
                      <th>Confidence</th>
                      <th>Status</th>
                      <th>Severity</th>
                      <th><span className="sr-only">Actions</span></th>
                    </tr>
                    {items.map((row) => (
                      <tr key={row.analysis_id}>
                        <td>
                          <div className="flex items-center gap-3">
                            {row.preview_url ? (
                              <img src={mediaUrl(row.preview_url)} alt="" className="thumb object-cover" />
                            ) : (
                              <div className="thumb" />
                            )}
                            <div className="text-[13px] font-[550] truncate max-w-[220px]" title={row.media?.filename}>{row.media?.filename}</div>
                          </div>
                        </td>
                        <td className="mono">{isFinished(row) ? (row.total_vehicles ?? '—') : '—'}</td>
                        <td className="mono">{isFinished(row) ? formatConfidence(row.avg_confidence) : '—'}</td>
                        <td><StatusBadge status={row.status} /></td>
                        <td>{isFinished(row) && row.overall_severity ? <SeverityBadge severity={row.overall_severity} /> : '—'}</td>
                        <td><Link className="link" to={`/analysis/${row.analysis_id}`}>View</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ───────────────────────── Detail view ───────────────────────── */
// The backend can send a smoke_detector note while backup is false (the smoke map
// ran, but a step did not). Then the note is the whole notice.
function backupNoticeText(smokeDetector) {
  if (!smokeDetector) return null
  if (smokeDetector.backup === true) {
    if (smokeDetector.source === 'smoke_map') return smokeDetector.note || null
    return `This file was checked with the backup smoke detector, which is less accurate.${
      smokeDetector.note ? ` ${smokeDetector.note}` : ''
    }`
  }
  return typeof smokeDetector.note === 'string' && smokeDetector.note ? smokeDetector.note : null
}

function AnalysisDetailView({ analysisId }) {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [lightboxIndex, setLightboxIndex] = useState(0)
  const [generating, setGenerating] = useState(false)
  const [rerunning, setRerunning] = useState(false)
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false)
  const [cancelRequesting, setCancelRequesting] = useState(false)
  const [tablePage, setTablePage] = useState(1)
  const [tablePageSize, setTablePageSize] = useState(25)
  const [severityFilter, setSeverityFilter] = useState('all')
  // A detection time picked in the table; a new object each click.
  const [seek, setSeek] = useState(null)

  const detailById = useSelector((s) => s.analysis.detail.byId)
  const detailStatus = useSelector((s) => s.analysis.detail.status)
  const detailNotFound = useSelector((s) => s.analysis.detail.notFound)
  const pollingMap = useSelector((s) => s.analysis.polling)
  const settings = useSelector((s) => s.analysis.settings)

  const detail = detailById[analysisId]

  // `job_id` and `analysis_id` are always equal (see API_CONTRACT.md,
  // "Analysis" section) and either may be passed to GET /api/status/{...},
  // so the analysis id is polled against /api/status directly here in
  // every case — a cold page load, a History link, or a refresh all still
  // get a populated `stage`, not just the bare status/progress pair
  // GET /api/analysis/{id} carries.
  const job = pollingMap[analysisId] || null
  const liveStatus = job?.status || detail?.status
  const isTerminal = liveStatus ? isTerminalStatus(liveStatus) : false
  const isRunning = liveStatus && !isTerminal

  usePolling(pollStatus, isTerminal ? null : analysisId, {
    isDone: (result) => isTerminalStatus(result?.payload?.status),
  })

  // Transport-level poll failures (dropped Wi-Fi, a 429, a mid-deploy 502)
  // accumulate separately from `status` — polling itself never stops on
  // these, so once the failures cross the threshold this is a recoverable
  // "connection problem", never the terminal "Analysis failed" panel below
  // (which must now mean only a genuine server-side failure).
  const connectionLost = useSelector(selectPollConnectionLost(analysisId))
  const pollError = useSelector(selectPollError(analysisId))

  // Last live reading this view saw. The tracked entry can go missing while
  // the job is still running (dropped by a store sweep, or re-seeded from
  // history), and the fallback below would then show the page-load snapshot
  // in `detail` plus a generic "Processing" stage: the bar jumps backwards.
  // Keep the last reading so Retry / reconnects never regress the progress.
  const [lastLive, setLastLive] = useState(null)
  if (
    job &&
    (lastLive?.analysisId !== analysisId ||
      lastLive.progress !== job.progress ||
      lastLive.stage !== job.stage)
  ) {
    setLastLive({ analysisId, progress: job.progress, stage: job.stage })
  }
  const liveSnapshot = lastLive?.analysisId === analysisId ? lastLive : null

  // Full detail: fetched once up front so the media/filename render even
  // while still running, and again whenever the polled status flips
  // terminal so the final vehicles/report/etc. land.
  useEffect(() => {
    dispatch(fetchAnalysis(analysisId))
  }, [dispatch, analysisId])

  useEffect(() => {
    if (job && isTerminal) {
      dispatch(fetchAnalysis(analysisId))
    }
  }, [dispatch, analysisId, job, isTerminal])

  // Media URLs in `detail` are signed and expire; a page left open long
  // enough ends up with <img>s the server refuses. Refetching the detail
  // hands back freshly signed URLs (at most once per failed URL).
  const refetchDetail = useCallback(() => {
    dispatch(fetchAnalysis(analysisId))
  }, [dispatch, analysisId])
  const onMediaError = useRefetchOnMediaError(refetchDetail)

  // ── Report state: the server's signal first, its budget as the ceiling ──
  // `auto_generate_pdf` analyses flip to a terminal status slightly before
  // the server has finished writing the report, so `detail.report` is still
  // null for a window after the one-shot refetch above lands. Showing
  // "Generate PDF report" during that window would be a lie — it offers the
  // user a button for work already in flight, and pressing it forces a
  // duplicate render — so the hero shows a disabled "Preparing report…"
  // instead, and this loop keeps refetching until the report appears.
  //
  // Two things decide how long that lasts, in this order:
  //
  // 1. `detail.report_status` — the server saying outright what it is doing
  //    (lib/reportStatus.js). `failed` and `skipped` mean nothing is coming,
  //    so the manual fallback is owed IMMEDIATELY. That is the case a clock
  //    cannot see: a render that dies at 2s is indistinguishable from one
  //    still going, and waiting out the budget for it means twenty-eight
  //    seconds of spinner for work that is already over.
  // 2. The wall-clock budget — REPORT_BUDGET_SECONDS (30s), the server's own
  //    UC-07 render budget, mirrored in lib/reportBudget.js. It remains the
  //    ceiling on patience in every case: it is the whole story against a
  //    server too old to send `report_status`, and it still bounds a signal
  //    that has gone stale (a worker killed mid-render leaves `generating`
  //    on the row forever, and no field can un-say that by itself).
  //
  // lib/reportBudget.js also explains why the deadline is anchored on when
  // the run *finished on the server* rather than on when this tab opened.
  //
  // (The route entry point below keys this component by `analysisId`, so all
  // of this state starts fresh whenever the viewed analysis changes — no
  // manual reset needed here.)
  const [reportBudgetExhausted, setReportBudgetExhausted] = useState(false)

  const reportReady = !!detail?.report?.report_id
  const autoPdfSnapshot = !!detail?.settings_snapshot?.auto_generate_pdf
  // A primitive, deliberately: the poll below must not restart every time a
  // refetch hands back a new `detail` object carrying the same finish time.
  const reportFinishedAt = detail?.end_time || detail?.created_at || null

  // `null` for a server that does not send the field, or sends a word this
  // build does not know — both fall back to the budget-only reasoning below.
  const reportSignal = reportStatusOf(detail)

  // While the server is still working the results view shows a disabled
  // "Preparing report…" instead of the manual "Generate PDF report" button,
  // and keeps polling for the PDF. Read as: there is no report yet, the
  // server has not said it gave up, and either it says it is rendering or
  // this run asked for a PDF and the budget has not run out.
  const preparingReport =
    isTerminal &&
    !reportReady &&
    !serverHasNoReportComing(reportSignal) &&
    (serverIsGeneratingReport(reportSignal) || autoPdfSnapshot) &&
    !reportBudgetExhausted

  useEffect(() => {
    // Exactly the state the hero is showing: the poll exists to leave it.
    // Gating on the same expression is what stops the client burning ~10
    // requests over 30s against a server that has already said `failed`.
    if (!preparingReport) return undefined

    // The chain drives itself off its own timer rather than off `detail`
    // changing identity. That matters: a refetch that *fails* (a dropped
    // connection, a 429) leaves `detail` untouched, and a loop that waited
    // for it to change would silently die there — stranding the hero on
    // "Preparing report…" forever, with the manual fallback unreachable.
    let cancelled = false
    let attempt = 0
    let timer = null
    const deadline = Date.now() + reportBudgetRemainingMs(reportFinishedAt)

    // The server has had its full budget and produced nothing, so the manual
    // button is now the honest state. Flipped from a timer rather than
    // straight from the effect body on purpose: a synchronous setState there
    // triggers a cascading render (react-hooks/set-state-in-effect).
    const expire = () => {
      if (!cancelled) setReportBudgetExhausted(true)
    }

    const schedule = () => {
      if (cancelled) return
      const left = deadline - Date.now()
      if (left <= 0) {
        timer = setTimeout(expire, 0)
        return
      }
      timer = setTimeout(tick, Math.min(nextReportPollDelayMs(attempt++), left))
    }

    async function tick() {
      if (cancelled) return
      await dispatch(fetchAnalysis(analysisId))
      schedule()
    }

    schedule()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [preparingReport, reportFinishedAt, analysisId, dispatch])

  const startedAt = job?.started_at || detail?.start_time || detail?.created_at
  const elapsed = useElapsed(startedAt, isRunning)

  const handleGenerateReport = async () => {
    setGenerating(true)
    const result = await dispatch(generateReport(analysisId))
    setGenerating(false)
    if (!generateReport.fulfilled.match(result)) {
      dispatch(pushToast({ message: result.payload?.detail || 'Failed to generate report.', variant: 'error' }))
    }
  }

  const handleDownload = async () => {
    if (!detail?.report?.report_id) return
    try {
      await apiDownload(`/api/download-report/${detail.report.report_id}`, `${detail.media?.filename || 'report'}.pdf`)
    } catch {
      dispatch(pushToast({ message: 'Failed to download report.', variant: 'error' }))
    }
  }

  const handleRunAgain = async () => {
    if (!detail?.media?.media_id) return
    setRerunning(true)
    const result = await dispatch(startAnalysis({ media_id: detail.media.media_id, settings }))
    setRerunning(false)
    if (startAnalysis.fulfilled.match(result)) {
      navigate(`/analysis/${result.payload.analysis_id}`)
    } else {
      dispatch(pushToast({ message: result.payload?.detail || 'Failed to start analysis.', variant: 'error' }))
    }
  }

  const handleCancel = async () => {
    setCancelRequesting(true)
    const result = await dispatch(cancelAnalysis(analysisId))
    setCancelRequesting(false)
    setConfirmCancelOpen(false)
    if (cancelAnalysis.rejected.match(result) && result.payload?.code !== 'analysis_already_finished') {
      dispatch(pushToast({ message: result.payload?.detail || 'Failed to cancel the analysis.', variant: 'error' }))
    } else if (cancelAnalysis.rejected.match(result)) {
      dispatch(pushToast({ message: 'This analysis had already finished, so it could not be cancelled.', variant: 'info' }))
    }
  }

  /* ── Loading (nothing cached yet) ── */
  if (!detail && detailStatus === 'pending') {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-[220px] w-full" />
        <Skeleton className="h-[120px] w-full" />
      </div>
    )
  }

  /* ── Error (nothing cached yet) ── */
  if (!detail && detailStatus === 'rejected' && detailNotFound) {
    return (
      <EmptyState
        title="Analysis not found"
        description="This analysis may have been deleted."
        action={<Link className="btn btn-ghost" to="/history">Back to history</Link>}
      />
    )
  }

  if (!detail && detailStatus === 'rejected') {
    return <ErrorState message={LOAD_ERROR_MESSAGE} onRetry={() => dispatch(fetchAnalysis(analysisId))} />
  }

  if (!detail) {
    return <EmptyState title="Analysis not found" description="This analysis may have been deleted." />
  }

  const live = job ?? liveSnapshot
  const progress = live?.progress ?? detail.progress ?? 0
  const stage = stageLabel(live?.stage)
  const stepIndex = pipelineStepIndex(liveStatus, live?.stage)

  // `cancel_requested` with a still-running status is the server's "stopping"
  // state; the request being in flight counts too so the button can't be
  // double-fired.
  const cancelling = Boolean(job?.cancel_requested ?? detail.cancel_requested) || cancelRequesting

  /* ── Running / queued ── */
  if (isRunning) {
    return (
      <div className="flex flex-col gap-4">
        <div className="card p-6 flex flex-col items-center text-center">
          <div className="mb-4 w-full flex justify-center"><MediaPreview media={detail.media} /></div>
          <h2 className="text-[15px] font-semibold max-w-full truncate" title={detail.media?.filename}>{detail.media?.filename}</h2>
          <p className="text-[12.5px] text-text-2 mt-1">{cancelling
            ? 'Cancelling…'
            : liveStatus === 'queued' || liveStatus === 'pending' ? 'Waiting for a worker…' : `${stage}…`}</p>

          {connectionLost && (
            <div
              role="alert"
              className="mt-4 w-full max-w-[420px] rounded-[9px] border border-mod/30 bg-mod-bg px-3 py-2.5 text-[12px] text-mod flex items-center justify-between gap-3"
            >
              <span>
                Losing the connection to check on this analysis{pollError?.detail ? ` (${pollError.detail})` : ''}.
                It is still running on the server. Only the status check is affected.
              </span>
              <button
                type="button"
                className="btn btn-ghost shrink-0"
                onClick={() => dispatch(clearPollError(analysisId))}
              >
                Retry
              </button>
            </div>
          )}

          <div className="w-full max-w-[420px] mt-6">
            <div
              className="h-2.5 rounded-[99px] bg-[rgba(148,163,184,0.12)] overflow-hidden"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Analysis progress"
            >
              <i className="block h-full rounded-[99px] bg-[#fafafa] transition-[width] duration-300" style={{ width: `${progress}%` }} />
            </div>
            <div className="flex justify-between text-[12px] text-text-2 mt-2">
              <span className="mono">{progress}%</span>
              <span className="mono">{fmtSeconds(elapsed)} elapsed</span>
            </div>
          </div>

          <div className="mt-6 w-full flex justify-center">
            <PipelineSteps current={stepIndex} />
          </div>

          <button
            type="button"
            className="btn btn-ghost mt-6 max-md:min-h-[44px]"
            disabled={cancelling}
            onClick={() => setConfirmCancelOpen(true)}
          >
            {cancelling ? 'Cancelling…' : 'Cancel analysis'}
          </button>

          <p className="text-[11.5px] text-muted mt-4 max-w-[340px]">
            This runs in the background. You can leave this page and come back later.
          </p>
        </div>

        <ConfirmDialog
          open={confirmCancelOpen}
          title="Cancel this analysis?"
          description="Progress so far will be discarded."
          confirmLabel="Cancel analysis"
          cancelLabel="Keep running"
          destructive
          busy={cancelRequesting}
          busyLabel="Cancelling…"
          onConfirm={handleCancel}
          onCancel={() => setConfirmCancelOpen(false)}
        />
      </div>
    )
  }

  /* ── Cancelled (the user's own choice, so neutral rather than an error) ── */
  if (liveStatus === 'cancelled') {
    return (
      <div className="card p-6 flex flex-col items-center text-center">
        <div className="w-11 h-11 rounded-full bg-[rgba(148,163,184,0.12)] text-text-2 flex items-center justify-center mb-4">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <line x1="8" y1="12" x2="16" y2="12" />
          </svg>
        </div>
        <h2 className="text-[15px] font-semibold">Analysis cancelled</h2>
        <p className="text-[12.5px] text-text mt-1.5 max-w-full truncate" title={detail.media?.filename}>
          {detail.media?.filename || 'Unknown file'}
          <span className="text-text-2"> · {formatDateTime(job?.ended_at || job?.end_time || detail.end_time || detail.created_at)}</span>
        </p>
        <p className="text-[12.5px] text-text-2 mt-1.5 max-w-[420px]">Nothing was saved from this run. You can run it again at any time.</p>
        <button type="button" className="btn btn-pri mt-5" disabled={rerunning} onClick={handleRunAgain}>
          {rerunning && <Spinner size={14} />}
          {rerunning ? 'Starting…' : 'Run again'}
        </button>
      </div>
    )
  }

  /* ── Failed ── */
  if (liveStatus === 'failed') {
    const failure = describeFailure(job?.error_message || detail.error_message)
    return (
      <div className="card p-6 flex flex-col items-center text-center">
        <div className="w-11 h-11 rounded-full bg-high-bg text-high flex items-center justify-center mb-4">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <line x1="12" y1="8" x2="12" y2="13" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
        </div>
        <h2 className="text-[15px] font-semibold">{failure.summary}</h2>
        <p className="text-[12.5px] text-text mt-1.5 max-w-full truncate" title={detail.media?.filename}>
          {detail.media?.filename || 'Unknown file'}
          <span className="text-text-2"> · {formatDateTime(job?.end_time || detail.end_time || detail.created_at)}</span>
        </p>
        <p className="text-[12.5px] text-text-2 mt-1.5 max-w-[420px]">{failure.reason}</p>
        {failure.technical && (
          <details className="mt-3 max-w-[420px] w-full text-left">
            <summary className="text-[12px] text-text-2 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fafafa] rounded">
              Technical details
            </summary>
            <pre className="mt-2 p-3 rounded-[9px] bg-bg-2 border border-line-2 text-[11.5px] text-text-2 whitespace-pre-wrap break-words mono">{failure.technical}</pre>
          </details>
        )}
        <button type="button" className="btn btn-pri mt-5" disabled={rerunning} onClick={handleRunAgain}>
          {rerunning && <Spinner size={14} />}
          {rerunning ? 'Starting…' : 'Run again'}
        </button>
      </div>
    )
  }

  /* ── Done — results view ── */
  const vehicles = asArray(detail.vehicles).filter((v) => typeof v === 'object')
  const smokeCount = vehicles.filter((v) => v.smoke).length
  const { rows: detections, finding } = foldUnidentified(vehicles)
  const identifiedVehicles = asArray(detail.identified_vehicles).filter((v) => v && typeof v === 'object')
  const plateByIdentifiedId = new Map(identifiedVehicles.map((v) => [v.id, v.plate]))
  const showPlateColumn = identifiedVehicles.length > 0
  const reportStale = detail.report_stale === true && !!detail.report?.report_id
  const severityData = severityCountsToDistribution(detail.severity_counts)
  const severityTotal = severityData.reduce((sum, e) => sum + e.value, 0)
  const frames = asArray(detail.annotated_frames).filter((f) => typeof f === 'string')
  const findingPicture = finding ? pictureOfFrame(frames, finding.row.frame_number) : 0
  // Stills have no timeline: a "0.0s" timestamp would be meaningless.
  const isImage = detail.media?.media_type === 'image'
  const sampleRateText = fmtSampleRate(detail.settings_snapshot?.frame_sample_rate)
  // Media metadata is nullable everywhere (older rows, unreadable frame rate).
  const mediaWidth = positiveInt(detail.media?.width)
  const mediaHeight = positiveInt(detail.media?.height)
  const mediaResolution = mediaWidth && mediaHeight ? `${mediaWidth} × ${mediaHeight}` : null
  const mediaLength = isImage ? null : positiveNumber(detail.media?.duration_seconds)

  const filteredVehicles = severityFilter === 'all'
    ? detections
    // Filtered before folding: smoke without a vehicle is found by the severity of any of its frames.
    : foldUnidentified(vehicles.filter((v) => (v.smoke ? v.smoke.severity : 'none') === severityFilter)).rows
  const totalPages = Math.max(1, Math.ceil(filteredVehicles.length / tablePageSize))
  const safePage = Math.min(tablePage, totalPages)
  const pageStart = (safePage - 1) * tablePageSize
  const pagedVehicles = filteredVehicles.slice(pageStart, pageStart + tablePageSize)

  return (
    <div className="flex flex-col gap-4">
      {/* Hero */}
      <div className="card overflow-hidden">
        <div className="card-head flex-wrap gap-3">
          <div className="min-w-0 max-w-full">
            <h2 className="truncate text-[13.5px] font-semibold" title={detail.media?.filename}>{detail.media?.filename}</h2>
            <div className="sub">
              Analyzed {formatDateTime(detail.end_time || detail.created_at)}
              {mediaResolution && <span> · {mediaResolution}</span>}
            </div>
          </div>
          <div className="flex gap-2 shrink-0 whitespace-nowrap">
            {detail.report?.report_id ? (
              <button type="button" className="btn btn-pri" onClick={handleDownload}>
                Download PDF
              </button>
            ) : preparingReport ? (
              <button type="button" className="btn btn-pri" disabled aria-busy="true">
                <Spinner size={14} />
                <span role="status">Preparing report…</span>
              </button>
            ) : (
              <button type="button" className="btn btn-pri" disabled={generating} onClick={handleGenerateReport}>
                {generating && <Spinner size={14} />}
                {generating ? 'Generating…' : 'Generate PDF report'}
              </button>
            )}
          </div>
        </div>
        <div className="p-[18px]">
          <ResultMedia media={detail.media} seek={seek} onMediaError={onMediaError}>
            {detail.preview_url ? (
              <button
                type="button"
                className="block w-full p-0 border-none bg-transparent cursor-zoom-in"
                onClick={() => { setLightboxIndex(0); setLightboxOpen(true) }}
                disabled={!frames.length}
                aria-label="Open annotated frame viewer"
              >
                <img
                  src={mediaUrl(detail.preview_url)}
                  onError={() => onMediaError(detail.preview_url)}
                  alt={`Annotated preview of ${detail.media?.filename}`}
                  className="w-full max-h-[420px] object-contain rounded-[10px] border border-line-2 bg-bg-2"
                />
              </button>
            ) : (
              <div className="thumb w-full h-[220px]" style={{ width: '100%', height: 220 }} />
            )}
          </ResultMedia>
        </div>
      </div>

      {backupNoticeText(detail.smoke_detector) && (
        <div
          role="status"
          data-testid="backup-detector-notice"
          className="rounded-[11px] border border-mod/40 bg-mod-bg px-[18px] py-3 text-[13px]"
        >
          <p>{backupNoticeText(detail.smoke_detector)}</p>
        </div>
      )}

      {reportStale && (
        <div
          role="status"
          aria-label="Report out of date"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[11px] border border-mod/40 bg-mod-bg px-[18px] py-3 text-[13px]"
        >
          <p>A plate was corrected after this report was generated, so the PDF is out of date.</p>
          <button type="button" className="btn btn-pri" disabled={generating} onClick={handleGenerateReport}>
            {generating && <Spinner size={14} />}
            {generating ? 'Generating…' : 'Regenerate report'}
          </button>
        </div>
      )}

      {/* Stat row */}
      <div className={`grid grid-cols-2 sm:grid-cols-3 gap-4 ${isImage ? 'xl:grid-cols-4' : mediaLength !== null ? 'xl:grid-cols-7' : 'xl:grid-cols-6'}`}>
        <div className="card py-4 px-[18px]">
          <div className="flex items-center gap-1.5 text-[12px] text-text-2">
            <span>{VEHICLE_DETECTIONS_LABEL}</span>
            <InfoTooltip label={`What does "${VEHICLE_DETECTIONS_LABEL}" mean?`}>
              {VEHICLE_DETECTIONS_TOOLTIP_TEXT}
            </InfoTooltip>
          </div>
          <div className="mono text-[20px] font-[650] tracking-[-0.02em] mt-1.5">{finiteOr(detail.total_vehicles, 0)}</div>
          <div className="text-[10.5px] text-muted mt-1">
            {isImage
              ? 'Still image'
              : `${pluralFrames(finiteOr(detail.frames_processed, null))}${sampleRateText ? ` · ${sampleRateText}` : ''}`}
          </div>
        </div>
        {[
          ['Smoke regions', finiteOr(detail.total_smoke, smokeCount)],
          ['Avg. confidence', formatConfidence(detail.avg_confidence)],
          ...(isImage
            ? []
            : [
                ['Frames processed', finiteOr(detail.frames_processed, '—')],
                ...(mediaLength !== null ? [['Video length', fmtSeconds(mediaLength)]] : []),
                ['Processing time', fmtFixed(detail.duration_seconds, 1, 's')],
              ]),
        ].map(([label, value]) => (
          <div key={label} className="card py-4 px-[18px]">
            <div className="text-[12px] text-text-2">{label}</div>
            <div className="mono text-[20px] font-[650] tracking-[-0.02em] mt-1.5">{value}</div>
          </div>
        ))}
        <div className="card py-4 px-[18px]">
          <div className="text-[12px] text-text-2">Overall severity</div>
          <div className="mt-1.5">
            <SeverityBadge severity={detail.overall_severity} />
          </div>
        </div>
      </div>

      {finding && (
        <UnidentifiedSmoke
          finding={finding}
          picture={frames[findingPicture] || detail.preview_url}
          isImage={isImage}
          onOpen={() => { setLightboxIndex(findingPicture); setLightboxOpen(true) }}
          onImageError={onMediaError}
        />
      )}

      <IdentifiedVehicles analysisId={analysisId} vehicles={identifiedVehicles} detections={vehicles} plateRun={detail.plate_run} />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-4 items-start">
        {/* Detections table */}
        <div className="card overflow-hidden">
          <div className="card-head">
            <h2 className="text-[13.5px] font-semibold">Detections</h2>
            <div className="flex items-center gap-3 flex-wrap justify-end">
              {detections.length > 0 && (
                <>
                  <label htmlFor="detections-severity-filter" className="sr-only">Filter detections by severity</label>
                  <select
                    id="detections-severity-filter"
                    className="bg-bg-2 border border-line-2 rounded-[7px] text-[12px] text-text py-1 px-2 min-h-[32px] max-md:min-h-[44px] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#fafafa]"
                    value={severityFilter}
                    onChange={(e) => { setSeverityFilter(e.target.value); setTablePage(1) }}
                  >
                    <option value="all">All severities</option>
                    <option value="low">Low</option>
                    <option value="moderate">Moderate</option>
                    <option value="high">High</option>
                    <option value="none">None</option>
                  </select>
                </>
              )}
              <span className="sub" aria-live="polite">
                {filteredVehicles.length === 0
                  ? `0 of ${detections.length}`
                  : `Showing ${pageStart + 1}–${pageStart + pagedVehicles.length} of ${filteredVehicles.length}`}
              </span>
            </div>
          </div>
          <div className="overflow-x-auto scroll-x-affordance" tabIndex={0} role="region" aria-label="Detections table, scrollable">
            {detections.length === 0 ? (
              <EmptyState title="No vehicle detections" description="This analysis did not record any vehicle detections in the media." />
            ) : (
              <table>
                <tbody>
                  <tr>
                    <th>Vehicle</th>
                    {showPlateColumn && <th>Plate</th>}
                    <th>Frame</th>
                    {!isImage && <th>Timestamp</th>}
                    <th>Confidence</th>
                    <th>Severity</th>
                    <th>Severity score</th>
                  </tr>
                  {pagedVehicles.map((v, i) => (
                    <tr key={v.vehicle_id ?? `${v.frame_number}-${pageStart + i}`}>
                      <td>{vehicleTypeLabel(v)}</td>
                      {showPlateColumn && <td>
                        <PlateCell plate={plateByIdentifiedId.get(v.identified_vehicle_id)} />
                      </td>}
                      <td className="mono">{v.frame_number}</td>
                      {!isImage && (
                        <td className="mono">
                          {detail.media?.url && Number.isFinite(v.timestamp_seconds) ? (
                            <button
                              type="button"
                              className="mono bg-transparent border-none p-0 min-h-[24px] max-md:min-h-[44px] text-text underline underline-offset-2 cursor-pointer"
                              aria-label={`Play the original video from ${fmtFixed(v.timestamp_seconds, 1, 's')}`}
                              onClick={() => setSeek({ time: v.timestamp_seconds })}
                            >
                              {fmtFixed(v.timestamp_seconds, 1, 's')}
                            </button>
                          ) : (
                            fmtFixed(v.timestamp_seconds, 1, 's')
                          )}
                        </td>
                      )}
                      <td className="mono">{formatConfidence(v.confidence)}</td>
                      <td>{v.smoke ? <SeverityBadge severity={v.smoke.severity} /> : '—'}</td>
                      <td className="mono">{fmtFixed(v.smoke?.intensity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {filteredVehicles.length > 0 && (
            <Pagination
              page={safePage}
              pages={totalPages}
              onPageChange={setTablePage}
              pageSize={tablePageSize}
              onPageSizeChange={(n) => { setTablePageSize(n); setTablePage(1) }}
              pageSizeOptions={[25, 50, 100]}
            />
          )}
          {filteredVehicles.length === 0 && detections.length > 0 && (
            <p className="px-[18px] py-6 text-[12.5px] text-muted text-center">No detections match this filter.</p>
          )}
        </div>

        <div className={`xl:sticky xl:top-4 ${severityTotal > 0 ? 'h-[380px]' : 'h-[170px]'}`}>
        <SeverityDistribution
          data={severityData}
          total={severityTotal}
          title="Severity breakdown"
          subtitle="Smoke regions in this analysis"
          unitLabel="smoke regions"
          emptyLabel={detail.status === 'done' ? 'No smoke detected' : 'No detections yet.'}
        />
        </div>
      </div>

      {lightboxOpen && (
        <FrameLightbox
          frames={frames}
          index={lightboxIndex}
          setIndex={setLightboxIndex}
          onClose={() => setLightboxOpen(false)}
          onImageError={onMediaError}
        />
      )}
    </div>
  )
}

/* ───────────────────────── Route entry point ───────────────────────── */
export default function AnalysisPage() {
  const { analysisId } = useParams()
  const detailStatus = useSelector((s) => (analysisId ? s.analysis.polling[analysisId]?.status || s.analysis.detail.byId[analysisId]?.status : null))
  const filename = useSelector((s) => (analysisId ? s.analysis.detail.byId[analysisId]?.media?.filename : null))

  if (!analysisId) return <AnalysisIndexView />

  const subtitle = detailStatus === 'done'
    ? 'Detection results for this analysis.'
    : detailStatus === 'failed'
      ? 'This analysis did not finish.'
      : detailStatus === 'cancelled'
        ? 'This analysis was cancelled.'
        : 'Live progress for this analysis.'

  return (
    <div className="flex flex-col">
      <div className="page-head flex-wrap gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1>Analysis</h1>
          <p className="truncate" title={filename || undefined}>{filename || subtitle}</p>
        </div>
        <Link className="link whitespace-nowrap" to="/analysis">← All analyses</Link>
      </div>
      {/* `key` forces a full remount per analysis, so per-analysis local
          state (lightbox, report-polling attempts, etc.) always starts
          fresh — React Router does not remount on a param-only change. */}
      <AnalysisDetailView key={analysisId} analysisId={analysisId} />
    </div>
  )
}
