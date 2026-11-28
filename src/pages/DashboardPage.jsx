import { useDispatch, useSelector } from 'react-redux'
import { Link, useNavigate } from 'react-router-dom'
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
} from 'recharts'
import DetectionsTooltip from '../components/DetectionsTooltip'
import SeverityDistribution from '../components/SeverityDistribution'
import UploadQueue from '../components/UploadQueue'
import SeverityBadge from '../components/ui/SeverityBadge'
import StatusBadge from '../components/ui/StatusBadge'
import { isFinished } from '../lib/analysisStatus'
import Skeleton from '../components/ui/Skeleton'
import ErrorState from '../components/ui/ErrorState'
import EmptyState from '../components/ui/EmptyState'
import InfoTooltip from '../components/ui/InfoTooltip'
import usePolling from '../hooks/usePolling'
import { fetchStats } from '../features/dashboard/dashboardSlice'
import { summarizeDetectionSeries, sparseWindow } from '../lib/dashboardTrend'
import { greetingLine } from '../lib/greeting'
import { VEHICLE_DETECTIONS_LABEL, VEHICLE_DETECTIONS_TOOLTIP_TEXT } from '../lib/copy'

const TERMINAL_STATUSES = new Set(['done', 'failed'])
const ACTIVE_POLL_MS = 5000
const IDLE_POLL_MS = 30000
const CHART_INITIAL_DIMENSION = { width: 600, height: 300 }

function toSpark(values) {
  return (Array.isArray(values) ? values : []).map((v) => ({ v }))
}

// |delta| below this rounds to "0.0%" at one decimal: render it as neutral.
const NEUTRAL_DELTA_PCT = 0.05

function DeltaBadge({ pct, invertGood = false }) {
  const base = 'text-[11px] font-semibold py-0.5 px-[7px] rounded-[99px]'
  // No previous period (null/undefined) or a malformed value: nothing to compare.
  if (typeof pct !== 'number' || !Number.isFinite(pct)) {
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

function KpiCard({ label, value, deltaPct, spark, strokeColor, invertGood }) {
  return (
    <div className="card py-4 px-[18px]">
      <div className="flex justify-between text-[12.5px] text-text-2">
        <span>{label}</span>
        <DeltaBadge pct={deltaPct} invertGood={invertGood} />
      </div>
      <div className="flex items-end justify-between mt-2.5">
        <div className="mono text-[27px] font-[650] tracking-[-0.03em]">{value}</div>
        <ResponsiveContainer width={92} height={34}>
          <LineChart accessibilityLayer={false} data={spark}>
            <Line type="monotone" dataKey="v" dot={false} strokeWidth={1.5} stroke={strokeColor} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const user = useSelector((s) => s.auth.user)
  // Empty string (not a placeholder word) when there's no usable name, so the
  // greeting helper can drop the name and its comma entirely.
  const firstName = user?.full_name?.trim().split(/\s+/)[0] || ''

  const { data, status, error } = useSelector((s) => s.dashboard)

  // Refreshes stats every 30 s for as long as the page is mounted and
  // visible (the hook pauses while the tab is hidden), dropping to 5 s only
  // while the last response still has active jobs. It never stops on an empty
  // queue, so a job started elsewhere (another tab, the API) shows up. Failed
  // polls (5xx/network) back off and retry inside the hook.
  usePolling(fetchStats, 30, {
    interval: (result) => {
      const queue = result?.payload?.processing_queue
      const active =
        Array.isArray(queue) && queue.some((item) => item && !TERMINAL_STATUSES.has(item.status))
      return active ? ACTIVE_POLL_MS : IDLE_POLL_MS
    },
  })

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
    return <ErrorState message={error} onRetry={() => dispatch(fetchStats(30))} />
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
  const fmtConfidence = (v) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(2) : '—')
  const isBrandNew = (safeTotals.analyses ?? 0) === 0 && recentList.length === 0
  const trend = summarizeDetectionSeries(detections_over_time)

  // Prefer the backend's flagged-analyses count; fall back to the slice sum
  // for older payloads that don't send severity_total.
  const slicesTotal = severityList.reduce((sum, e) => sum + (Number.isFinite(e.value) ? e.value : 0), 0)
  const severityTotal = Number.isFinite(data.severity_total) ? data.severity_total : slicesTotal
  const activeQueueCount = queueList.filter((i) => !TERMINAL_STATUSES.has(i.status)).length

  return (
    <div className="flex flex-col">
      {/* ── Page header ── */}
      <div className="page-head">
        <div>
          <h1>{greetingLine(new Date().getHours(), firstName)}</h1>
          <p>Here is what AutoSmokeGuard detected in your analyses over the last 30 days.</p>
        </div>
      </div>

      {isBrandNew ? (
        <EmptyState
          title="Welcome to AutoSmokeGuard"
          description="You haven't run any analyses yet. Upload traffic footage or stills to detect vehicle smoke emissions and see your stats here."
          action={<button type="button" className="btn btn-pri" onClick={() => navigate('/upload')}>Upload your first media</button>}
        />
      ) : (
        <>
          {/* ── KPI stat cards ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-4">
            <KpiCard
              label="Total analyses"
              value={safeTotals.analyses}
              deltaPct={safeTotals.analyses_delta_pct}
              spark={toSpark(sparklines?.analyses)}
              strokeColor="#fafafa"
            />
            <KpiCard
              label="High severity"
              value={safeTotals.high_severity}
              deltaPct={safeTotals.high_delta_pct}
              spark={toSpark(sparklines?.high)}
              strokeColor="#f87171"
              invertGood
            />
            <KpiCard
              label="Reports issued"
              value={safeTotals.reports}
              deltaPct={safeTotals.reports_delta_pct}
              spark={toSpark(sparklines?.reports)}
              strokeColor="#fafafa"
            />
            <KpiCard
              label="Avg. confidence"
              value={fmtConfidence(safeTotals.avg_confidence)}
              deltaPct={safeTotals.confidence_delta_pct}
              spark={toSpark(sparklines?.confidence)}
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
              </div>

              {trend.isSparse && (
                <div className="mx-[18px] mt-3.5 rounded-[9px] border border-line-2 bg-bg-2 px-3 py-2.5 text-[12px] text-text-2">
                  <span className="font-semibold text-text">Not enough history yet</span>
                  {' — '}
                  {trend.activeDays.length === 1 ? (
                    <>
                      all <span className="mono font-semibold text-text">{trend.totalDetections}</span> detection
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
                aria-label={`Vehicle detections per day over the last 30 days: ${trend.totalDetections} in total`}
                className={`w-[calc(100%-36px)] h-[300px] mx-[18px] ${trend.isSparse ? 'mt-2.5' : 'mt-3.5'}`}
              >
                {trend.isEmpty ? (
                  <div className="h-full flex items-center justify-center text-[12.5px] text-muted">No detections in this range.</div>
                ) : trend.isSparse ? (
                  // Bars, not a smoothed line — a sparse series (activity on
                  // only one or two days) rendered as a line/area reads as a
                  // flat-lined, broken chart with a single hairline spike.
                  // Discrete bars make the same real data look intentional.
                  <ResponsiveContainer width="100%" height="100%" minWidth={100} minHeight={100} initialDimension={CHART_INITIAL_DIMENSION}>
                    <BarChart accessibilityLayer={false} data={sparseWindow(detections_over_time)} margin={{ top: 4, right: 4, bottom: 0, left: 4 }} barGap={4}>
                      <CartesianGrid vertical={false} stroke="#232323" />
                      <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: '#2e2e2e' }} interval={0} tick={{ fill: '#8a8a8a', fontSize: 11 }} />
                      <YAxis hide />
                      <Tooltip content={<DetectionsTooltip />} cursor={{ fill: 'rgba(250,250,250,0.05)' }} />
                      <Bar dataKey="detections" fill="#fafafa" radius={[3, 3, 0, 0]} barSize={30} />
                      <Bar dataKey="high" fill="#f87171" radius={[3, 3, 0, 0]} barSize={30} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minWidth={100} minHeight={100} initialDimension={CHART_INITIAL_DIMENSION}>
                    <ComposedChart accessibilityLayer={false} data={detections_over_time} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                      <defs>
                        <linearGradient id="detGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#fafafa" stopOpacity={0.10} />
                          <stop offset="100%" stopColor="#fafafa" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} stroke="#232323" />
                      <XAxis dataKey="label" hide />
                      <YAxis hide />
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
            <div className="h-[320px] xl:h-full">
              <SeverityDistribution data={severityList} total={severityTotal} unitLabel="flagged analyses" subtitle="Last 30 days" className="h-full" />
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
              <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Recent analyses table">
                {recentList.length === 0 ? (
                  <div className="p-[18px] text-[12.5px] text-muted">No recent analyses.</div>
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
                              <div className="thumb"></div>
                              <div className="text-[13px] font-[550] truncate max-w-[160px]">{row.media?.filename}</div>
                            </div>
                          </td>
                          <td className="mono">{isFinished(row) ? (row.total_vehicles ?? 0) : '—'}</td>
                          <td className="mono">{isFinished(row) ? fmtConfidence(row.avg_confidence) : '—'}</td>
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
            <UploadQueue />

            {/* Processing queue */}
            <div className="card">
              <div className="card-head">
                <h2 className="text-[13.5px] font-semibold">Processing queue</h2>
                <span className="sev" style={{ background: 'var(--accent-glow)', color: 'var(--accent)' }}>
                  <i style={{ background: 'var(--accent)' }}></i>{activeQueueCount} active
                </span>
              </div>
              <div className="py-3.5 px-[18px] flex flex-col gap-4">
                {queueList.length === 0 ? (
                  <div className="text-[12.5px] text-muted py-4 text-center">Nothing processing right now.</div>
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
                        <div className="text-[11.5px] text-muted">{item.stage || (waiting ? 'Waiting for worker' : item.status)}</div>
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
