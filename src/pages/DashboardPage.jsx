import { useDispatch, useSelector } from 'react-redux'
import { Link, useNavigate } from 'react-router-dom'
import { useCallback, useState } from 'react'
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  LineChart,
  Dot,
} from 'recharts'
import DetectionsTooltip from '../components/DetectionsTooltip'
import SeverityDistribution from '../components/SeverityDistribution'
import UploadQueue from '../components/UploadQueue'
import SeverityBadge from '../components/ui/SeverityBadge'
import StatusBadge from '../components/ui/StatusBadge'
import { isFinished, stageLabel } from '../lib/analysisStatus'
import { TERMINAL_STATUSES as SLICE_TERMINAL_STATUSES } from '../features/analysis/analysisSlice'
import Skeleton from '../components/ui/Skeleton'
import ErrorState from '../components/ui/ErrorState'
import EmptyState from '../components/ui/EmptyState'
import InfoTooltip from '../components/ui/InfoTooltip'
import usePolling from '../hooks/usePolling'
import useRefetchOnMediaError from '../hooks/useRefetchOnMediaError'
import { mediaUrl } from '../lib/api'
import { fetchStats } from '../features/dashboard/dashboardSlice'
import { summarizeDetectionSeries, sparseWindow } from '../lib/dashboardTrend'
import { greetingLine } from '../lib/greeting'
import { formatCount, formatConfidence } from '../lib/format'
import AnalysisCard from '../components/AnalysisCard'
import useMediaQuery from '../hooks/useMediaQuery'
import { niceAxis } from '../lib/dashboardTrend'
import { friendlyLoadError } from '../lib/loadError'
import { VEHICLE_DETECTIONS_LABEL, VEHICLE_DETECTIONS_TOOLTIP_TEXT } from '../lib/copy'

const TERMINAL_STATUSES = new Set(SLICE_TERMINAL_STATUSES)
const ACTIVE_POLL_MS = 5000
const IDLE_POLL_MS = 30000
const CHART_INITIAL_DIMENSION = { width: 600, height: 300 }

// Range choices for the dashboard (backend `days` query param, max 365).
const RANGES = [
  { days: 30, short: '30d', long: 'last 30 days' },
  { days: 90, short: '90d', long: 'last 90 days' },
  { days: 365, short: '1y', long: 'last 365 days' },
]
const DEFAULT_DAYS = 30

// Sparkline points. `zeroIsMissing` is for averages (confidence): a day with
// no analyses is stored as 0 by the API, which is "no data", not a real 0.
function toSpark(values, { zeroIsMissing = false } = {}) {
  return (Array.isArray(values) ? values : []).map((raw) => {
    const ok = typeof raw === 'number' && Number.isFinite(raw) && !(zeroIsMissing && raw === 0)
    return { v: ok ? raw : null }
  })
}

// A sparkline needs at least two real points to say anything. For counts a
// zero day is a real value but carries no shape, so only non-zero days count.
function realPointCount(spark) {
  return spark.filter((p) => p.v !== null && p.v !== 0).length
}

// |delta| below this rounds to "0.0%" at one decimal: render it as neutral.
const NEUTRAL_DELTA_PCT = 0.05

function DeltaBadge({ pct, invertGood = false, hasData = true }) {
  const base = 'text-[11px] font-semibold py-0.5 px-[7px] rounded-[99px]'
  // One neutral token for "nothing to compare": no previous period
  // (null/undefined), a malformed value, or nothing in either period.
  if (typeof pct !== 'number' || !Number.isFinite(pct) || (!hasData && Math.abs(pct) < NEUTRAL_DELTA_PCT)) {
    return <span className={`${base} text-muted`} title="No previous period to compare">—</span>
  }
  if (Math.abs(pct) < NEUTRAL_DELTA_PCT) {
    return <span className={`${base} text-muted`}>0%</span>
  }
  const isIncrease = pct > 0
  const isGood = invertGood ? !isIncrease : isIncrease
  return (
    <span className={`${base} ${isGood ? 'text-low bg-low-bg' : 'text-high bg-high-bg'}`}>
      {isIncrease ? '▲' : '▼'} {Math.abs(pct).toFixed(1)}%
    </span>
  )
}

const AXIS_TICK = { fill: '#8a8a8a', fontSize: 11 }

// Visible Y axis: a few whole-number ticks with thousands separators, wide
// enough for the largest label.
function countAxis(series) {
  const max = series.reduce((m, d) => Math.max(m, d?.detections ?? 0, d?.high ?? 0), 0)
  const { ticks, max: niceMax } = niceAxis(max)
  const width = Math.max(28, formatCount(niceMax).length * 7 + 12)
  return (
    <YAxis
      width={width}
      ticks={ticks}
      allowDecimals={false}
      domain={[0, niceMax]}
      tickFormatter={formatCount}
      tickLine={false}
      axisLine={false}
      tick={AXIS_TICK}
    />
  )
}

// One active day: a marker on that day (a bar would be a fat slab for what
// is a single number). Zero days draw nothing but still answer hover.
function dayMarker(key, color, radius) {
  return function Marker(props) {
    const { cx, cy, payload, index } = props
    if (!(payload?.[key] > 0) || cx == null || cy == null) return <g key={index} />
    return <Dot key={index} cx={cx} cy={cy} r={radius} fill={color} stroke="#0a0a0a" strokeWidth={2} />
  }
}

function KpiCard({ label, value, deltaPct, spark, strokeColor, invertGood, hasData = true }) {
  const showSpark = realPointCount(spark) >= 2
  return (
    <div className="card py-4 px-[18px]">
      <div className="flex justify-between text-[12.5px] text-text-2">
        <span>{label}</span>
        <DeltaBadge pct={deltaPct} invertGood={invertGood} hasData={hasData} />
      </div>
      <div className="flex items-end justify-between gap-2 mt-2.5 min-h-[34px]">
        <div className="mono text-[27px] font-[650] tracking-[-0.03em] min-w-0 break-all leading-tight">{value}</div>
        {showSpark && (
          <ResponsiveContainer width={92} height={34} className="shrink-0">
            <LineChart accessibilityLayer={false} data={spark}>
              <Line type="monotone" dataKey="v" dot={false} strokeWidth={1.5} stroke={strokeColor} isAnimationActive={false} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const user = useSelector((s) => s.auth.user)
  const stacked = useMediaQuery('(max-width: 639px)')
  // Empty string (not a placeholder word) when there's no usable name, so the
  // greeting helper can drop the name and its comma entirely.
  const firstName = user?.full_name?.trim().split(/\s+/)[0] || ''

  const { data, status, error, errorStatus } = useSelector((s) => s.dashboard)
  const uploadCount = useSelector((s) => (Array.isArray(s.upload?.items) ? s.upload.items.length : 0))
  const [days, setDays] = useState(DEFAULT_DAYS)
  const range = RANGES.find((r) => r.days === days) || RANGES[0]

  // Refreshes stats every 30 s for as long as the page is mounted and
  // visible (the hook pauses while the tab is hidden), dropping to 5 s only
  // while the last response still has active jobs. It never stops on an empty
  // queue, so a job started elsewhere (another tab, the API) shows up. Failed
  // polls (5xx/network) back off and retry inside the hook.
  usePolling(fetchStats, days, {
    interval: (result) => {
      const queue = result?.payload?.processing_queue
      const active =
        Array.isArray(queue) && queue.some((item) => item && !TERMINAL_STATUSES.has(item.status))
      return active ? ACTIVE_POLL_MS : IDLE_POLL_MS
    },
  })

  // Thumbnail URLs are signed and expire; refetch to get fresh ones.
  const refetchStats = useCallback(() => dispatch(fetchStats(days)), [dispatch, days])
  const onThumbError = useRefetchOnMediaError(refetchStats)

  if (status === 'pending' && !data) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[92px]" />)}
        </div>
        <Skeleton className="h-[340px]" />
      </div>
    )
  }

  if (status === 'rejected' && !data) {
    return (
      <ErrorState
        title="Couldn't load the dashboard"
        message={friendlyLoadError(errorStatus)}
        details={error}
        onRetry={() => dispatch(fetchStats(days))}
      />
    )
  }

  if (!data) return null

  const { totals, sparklines: rawSparklines, detections_over_time: rawSeries, severity_distribution, recent_analyses, processing_queue } = data
  // Defensive against a malformed payload: wrong-typed collections degrade to
  // empty instead of throwing into the ErrorBoundary.
  const severityList = Array.isArray(severity_distribution) ? severity_distribution.filter(Boolean) : []
  const recentList = Array.isArray(recent_analyses) ? recent_analyses.filter(Boolean) : []
  const queueList = Array.isArray(processing_queue) ? processing_queue.filter(Boolean) : []
  const sparklines = rawSparklines && typeof rawSparklines === 'object' ? rawSparklines : {}
  const detections_over_time = Array.isArray(rawSeries) ? rawSeries.filter(Boolean) : []
  const safeTotals = totals && typeof totals === 'object' ? totals : {}
  const isBrandNew = (safeTotals.analyses ?? 0) === 0 && recentList.length === 0
  const trend = summarizeDetectionSeries(detections_over_time)

  // Prefer the backend's flagged-analyses count; fall back to the slice sum
  // for older payloads that don't send severity_total.
  const slicesTotal = severityList.reduce((sum, e) => sum + (Number.isFinite(e.value) ? e.value : 0), 0)
  const severityTotal = Number.isFinite(data.severity_total) ? data.severity_total : slicesTotal
  const hasUploads = uploadCount > 0
  const activeQueueCount = queueList.filter((i) => !TERMINAL_STATUSES.has(i.status)).length

  return (
    <div className="flex flex-col">
      {/* ── Page header ── */}
      <div className="page-head">
        <div>
          <h1>{greetingLine(new Date().getHours(), firstName)}</h1>
          <p>
            {isBrandNew
              ? 'Your results will appear here after your first analysis.'
              : `Here is what AutoSmokeGuard detected in your analyses over the ${range.long}.`}
          </p>
        </div>
      </div>

      {isBrandNew ? (
        <EmptyState
          title="Welcome to AutoSmokeGuard"
          description="You haven't run any analyses yet. Upload traffic media to detect vehicle smoke emissions and see your stats here."
          action={<button type="button" className="btn btn-pri" onClick={() => navigate('/upload')}>Upload your first media</button>}
        />
      ) : (
        <>
          {/* ── KPI stat cards ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-4">
            <KpiCard
              label="Total analyses"
              value={formatCount(safeTotals.analyses)}
              hasData={(safeTotals.analyses ?? 0) > 0}
              deltaPct={safeTotals.analyses_delta_pct}
              spark={toSpark(sparklines?.analyses)}
              strokeColor="#fafafa"
            />
            <KpiCard
              label="High severity"
              value={formatCount(safeTotals.high_severity)}
              hasData={(safeTotals.high_severity ?? 0) > 0}
              deltaPct={safeTotals.high_delta_pct}
              spark={toSpark(sparklines?.high)}
              strokeColor="#f87171"
              invertGood
            />
            <KpiCard
              label="Reports issued"
              value={formatCount(safeTotals.reports)}
              hasData={(safeTotals.reports ?? 0) > 0}
              deltaPct={safeTotals.reports_delta_pct}
              spark={toSpark(sparklines?.reports)}
              strokeColor="#fafafa"
            />
            <KpiCard
              label="Avg. confidence"
              value={formatConfidence(safeTotals.avg_confidence)}
              deltaPct={safeTotals.confidence_delta_pct}
              spark={toSpark(sparklines?.confidence, { zeroIsMissing: true })}
              hasData={typeof safeTotals.avg_confidence === 'number' && safeTotals.avg_confidence > 0}
              strokeColor="#a3a3a3"
            />
          </div>

          {/* ── Row 2: line chart + donut chart ── */}
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-4 mb-4 items-stretch">
            {/* Detections over time */}
            <div className="card flex flex-col">
              <div className="card-head">
                <div>
                  <h2 className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold">
                    <span>Detections over time</span>
                    <InfoTooltip label="What does this chart count?">
                      {VEHICLE_DETECTIONS_TOOLTIP_TEXT}
                    </InfoTooltip>
                  </h2>
                  <div className="sub">Vehicle detections per day</div>
                </div>
                <div role="group" aria-label="Date range" className="inline-flex rounded-[9px] border border-line-2 bg-bg-2 p-0.5">
                  {RANGES.map((r) => {
                    const active = r.days === days
                    return (
                      <button
                        key={r.days}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDays(r.days)}
                        className={`min-w-11 h-7 max-sm:h-11 max-sm:min-w-12 px-2.5 rounded-[7px] text-[12px] font-semibold cursor-pointer border-0 font-sans focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#fafafa] ${active ? 'bg-[#fafafa] text-[#0a0a0a]' : 'bg-transparent text-text-2 hover:text-text'}`}
                      >
                        {r.short}
                        {' '}
                        <span className="sr-only">({r.long})</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {trend.isSparse && (
                <div className="mx-[18px] mt-3.5 rounded-[9px] border border-line-2 bg-bg-2 px-3 py-2.5 text-[12px] text-text-2">
                  <span className="font-semibold text-text">Not enough history yet.</span>
                  {' '}
                  {trend.activeDays.length === 1 ? (
                    <>
                      All <span className="mono font-semibold text-text">{formatCount(trend.totalDetections)}</span> detection
                      {trend.totalDetections === 1 ? '' : 's'} so far happened on{' '}
                      <span className="font-semibold text-text">{trend.activeDays[0].label}</span>.
                    </>
                  ) : (
                    <>
                      only <span className="mono font-semibold text-text">{trend.activeDays.length}</span> days in this range have any activity so far.
                    </>
                  )}
                  {' '}The trend line will fill in as more days of history accumulate.
                </div>
              )}

              <div
                role="img"
                aria-label={`Vehicle detections per day over the ${range.long}: ${formatCount(trend.totalDetections)} in total`}
                className={`w-[calc(100%-36px)] h-[300px] mx-[18px] ${trend.isSparse ? 'mt-2.5' : 'mt-3.5'}`}
              >
                {trend.isEmpty ? (
                  <div className="h-full flex items-center justify-center text-[12.5px] text-muted">No detections in this range.</div>
                ) : trend.isSparse ? (
                  // Sparse series (activity on only one or two days): a
                  // smoothed line reads as a flat-lined, broken chart with a
                  // hairline spike. One day is drawn as a marker, two as
                  // slim bars.
                  <ResponsiveContainer width="100%" height="100%" minWidth={100} minHeight={100} initialDimension={CHART_INITIAL_DIMENSION}>
                    {trend.activeDays.length === 1 ? (
                      <ComposedChart accessibilityLayer={false} data={sparseWindow(detections_over_time)} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke="#232323" />
                        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: '#2e2e2e' }} interval={0} tick={AXIS_TICK} />
                        {countAxis(sparseWindow(detections_over_time))}
                        <Tooltip content={<DetectionsTooltip />} cursor={{ stroke: '#2e2e2e' }} />
                        <Line dataKey="detections" stroke="none" isAnimationActive={false} dot={dayMarker('detections', '#fafafa', 6)} activeDot={false} />
                        <Line dataKey="high" stroke="none" isAnimationActive={false} dot={dayMarker('high', '#f87171', 4)} activeDot={false} />
                      </ComposedChart>
                    ) : (
                      <BarChart accessibilityLayer={false} data={sparseWindow(detections_over_time)} margin={{ top: 8, right: 24, bottom: 0, left: 0 }} barGap={4}>
                        <CartesianGrid vertical={false} stroke="#232323" />
                        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: '#2e2e2e' }} interval={0} tick={AXIS_TICK} />
                        {countAxis(sparseWindow(detections_over_time))}
                        <Tooltip content={<DetectionsTooltip />} cursor={{ fill: 'rgba(250,250,250,0.05)' }} />
                        <Bar dataKey="detections" fill="#fafafa" radius={[3, 3, 0, 0]} barSize={18} />
                        <Bar dataKey="high" fill="#f87171" radius={[3, 3, 0, 0]} barSize={18} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minWidth={100} minHeight={100} initialDimension={CHART_INITIAL_DIMENSION}>
                    <ComposedChart accessibilityLayer={false} data={detections_over_time} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
                      <defs>
                        <linearGradient id="detGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#fafafa" stopOpacity={0.10} />
                          <stop offset="100%" stopColor="#fafafa" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} stroke="#232323" />
                      <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: '#2e2e2e' }} tick={AXIS_TICK} minTickGap={24} />
                      {countAxis(detections_over_time)}
                      <Tooltip content={<DetectionsTooltip />} cursor={{ stroke: '#2e2e2e' }} />
                      <Area
                        type="monotone"
                        dataKey="detections"
                        stroke="#fafafa"
                        strokeWidth={2}
                        fill="url(#detGradient)"
                        dot={false}
                        activeDot={{ r: 4, fill: '#fafafa', stroke: '#0a0a0a', strokeWidth: 2 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="high"
                        stroke="#f87171"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                        dot={false}
                        activeDot={{ r: 3, fill: '#f87171', stroke: '#0a0a0a', strokeWidth: 2 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                )}
              </div>
              <div className="flex gap-[18px] pt-2.5 pb-3.5 px-[18px] text-[12px] text-text-2">
                <span><i className="inline-block w-2 h-2 rounded-[2px] mr-[7px]" style={{ background: '#fafafa' }}></i>All detections</span>
                <span><i className="inline-block w-2 h-2 rounded-[2px] mr-[7px]" style={{ background: '#f87171' }}></i>High severity</span>
              </div>
            </div>

            {/* Severity distribution donut */}
            <div className="xl:h-full">
              <SeverityDistribution data={severityList} total={severityTotal} unitLabel="flagged analyses" subtitle={`Last ${days} days`} className="h-full" />
            </div>
          </div>

          {/* ── Row 3: recent analyses table + upload queue + processing queue ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 min-[1800px]:grid-cols-[minmax(0,1fr)_minmax(0,300px)_minmax(0,300px)] gap-4 items-stretch">
            {/* Recent analyses */}
            <div className="card md:col-span-2 min-[1800px]:col-span-1 overflow-hidden">
              <div className="card-head">
                <h2 className="text-[13.5px] font-semibold">Recent analyses</h2>
                <Link className="link" to="/history">View all →</Link>
              </div>
              <div
                className={stacked ? '' : 'relative overflow-x-auto'}
                {...(stacked ? {} : { tabIndex: 0, role: 'region', 'aria-label': 'Recent analyses table' })}
              >
                {recentList.length === 0 ? (
                  <div className="p-[18px] text-[12.5px] text-muted">No recent analyses.</div>
                ) : stacked ? (
                  <ul className="flex flex-col gap-3 p-3" aria-label="Recent analyses">
                    {recentList.map((row) => (
                      <AnalysisCard
                        onThumbError={onThumbError}
                        key={row.analysis_id}
                        row={row}
                        actions={<Link className="btn btn-ghost h-11 flex-1 justify-center" to={`/analysis/${row.analysis_id}`}>View</Link>}
                      />
                    ))}
                  </ul>
                ) : (
                  <table style={{ marginTop: '8px' }}>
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
                      {recentList.map((row) => (
                        <tr key={row.analysis_id}>
                          <td>
                            <div className="flex items-center gap-3">
                              {row.preview_url ? (
                                <img
                                  src={mediaUrl(row.preview_url)}
                                  onError={() => onThumbError(row.preview_url)}
                                  alt=""
                                  className="thumb object-cover shrink-0"
                                />
                              ) : (
                                <div className="thumb shrink-0" />
                              )}
                              <div className="text-[13px] font-[550] truncate max-w-[160px]">{row.media?.filename}</div>
                            </div>
                          </td>
                          <td className="mono">{isFinished(row) ? (row.total_vehicles ?? 0) : '—'}</td>
                          <td className="mono">{isFinished(row) ? formatConfidence(row.avg_confidence) : '—'}</td>
                          <td><StatusBadge status={row.status} /></td>
                          <td>{isFinished(row) && row.overall_severity ? <SeverityBadge severity={row.overall_severity} /> : '—'}</td>
                          <td><Link className="link" to={`/analysis/${row.analysis_id}`}>View</Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* Upload queue — shared, Redux-backed widget (same data as Upload page) */}
            {hasUploads && <UploadQueue />}

            {/* Processing queue */}
            <div className={`card ${hasUploads ? '' : 'md:col-span-2 min-[1800px]:col-span-1'}`}>
              <div className="card-head">
                <h2 className="text-[13.5px] font-semibold">Processing queue</h2>
                <span className="sev" style={{ background: 'var(--accent-glow)', color: 'var(--accent)' }}>
                  <i style={{ background: 'var(--accent)' }}></i>{activeQueueCount} active
                </span>
              </div>
              <div className={`px-[18px] flex flex-col gap-4 ${queueList.length === 0 ? 'pt-2 pb-4' : 'py-3.5'}`}>
                {queueList.length === 0 ? (
                  <div className="text-[12.5px] text-muted">
                    Nothing processing right now.{' '}
                    <Link className="link inline-flex items-center min-h-11 sm:min-h-0" to="/upload">Upload media</Link>
                  </div>
                ) : (
                  queueList.map((item) => {
                    const terminal = TERMINAL_STATUSES.has(item.status)
                    const waiting = item.status === 'queued' || item.status === 'pending'
                    return (
                      <Link
                        key={item.analysis_id}
                        to={`/analysis/${item.analysis_id}`}
                        className={`block no-underline text-inherit ${waiting || terminal ? 'opacity-55' : ''}`}
                      >
                        <div className="flex justify-between text-[13px]">
                          <b className="font-[550] truncate max-w-[160px]">{item.filename}</b>
                          {waiting ? (
                            <span style={{ color: 'var(--muted)', fontSize: '11.5px' }}>Queued</span>
                          ) : (
                            <span className="mono text-accent font-semibold text-[12px]">{item.progress ?? 0}%</span>
                          )}
                        </div>
                        <div className="h-1.5 rounded-[99px] bg-[rgba(148,163,184,0.12)] mt-2 mb-1.5 overflow-hidden">
                          <i className="block h-full rounded-[99px] bg-[#e5e5e5]" style={{ width: `${item.progress ?? 0}%` }}></i>
                        </div>
                        <div className="text-[11.5px] text-muted">{item.stage ? stageLabel(item.stage, item.stage) : (waiting ? 'Waiting for worker' : item.status)}</div>
                      </Link>
                    )
                  })
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
