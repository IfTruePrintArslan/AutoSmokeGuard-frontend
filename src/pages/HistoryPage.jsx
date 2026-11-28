import { useCallback, useEffect, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '../components/ui/select'
import Skeleton from '../components/ui/Skeleton'
import EmptyState from '../components/ui/EmptyState'
import ErrorState from '../components/ui/ErrorState'
import Pagination from '../components/ui/Pagination'
import TableScroll from '../components/ui/TableScroll'
import useMediaQuery from '../hooks/useMediaQuery'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import SeverityBadge from '../components/ui/SeverityBadge'
import StatusBadge from '../components/ui/StatusBadge'
import InfoTooltip from '../components/ui/InfoTooltip'
import {
  fetchHistory,
  setFilter,
  hydrate,
  setPage,
  setPageSize,
  resetFilters,
  historyParamsKey,
} from '../features/history/historySlice'
import { deleteAnalysis } from '../features/analysis/analysisSlice'
import { pushToast } from '../features/ui/uiSlice'
import { isFinished } from '../lib/analysisStatus'
import { fmtFixed } from '../lib/safe'
import { apiDownload, mediaUrl } from '../lib/api'
import useRefetchOnMediaError from '../hooks/useRefetchOnMediaError'
import { VEHICLE_DETECTIONS_LABEL, VEHICLE_DETECTIONS_TOOLTIP_TEXT } from '../lib/copy'

const SEVERITY_OPTIONS = [
  { value: 'all', label: 'All severities' },
  { value: 'low', label: 'Low' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'high', label: 'High' },
  { value: 'none', label: 'None (no smoke)' },
]
const VEHICLE_OPTIONS = [
  { value: 'all', label: 'All vehicles' },
  { value: 'car', label: 'Car' },
  { value: 'motorcycle', label: 'Motorcycle' },
  { value: 'bus', label: 'Bus' },
  { value: 'truck', label: 'Truck' },
]
const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'queued', label: 'Queued' },
  { value: 'running', label: 'Running' },
  { value: 'done', label: 'Done' },
  { value: 'failed', label: 'Failed' },
]
const ORDERING_OPTIONS = [
  { value: '-created_at', label: 'Newest first' },
  { value: 'created_at', label: 'Oldest first' },
  { value: '-total_vehicles', label: 'Most detections' },
  { value: 'total_vehicles', label: 'Fewest detections' },
  { value: '-avg_confidence', label: 'Highest confidence' },
  { value: 'avg_confidence', label: 'Lowest confidence' },
]

const DEFAULT_PAGE_SIZE = 10
const DEFAULT_ORDERING = '-created_at'
const FIELD_LABELS = {
  severity: 'Severity',
  vehicle_type: 'Vehicle type',
  status: 'Status',
  date_from: 'From',
  date_to: 'To',
  search: 'Search',
  ordering: 'Order by',
  page: 'Page',
  page_size: 'Page size',
}

// URL <-> state. Defaults are never written to the URL.
function parseUrlState(searchParams) {
  const filters = {}
  FILTER_KEYS_LIST.forEach((key) => {
    const v = searchParams.get(key)
    if (v) filters[key] = v
  })
  const page = parseInt(searchParams.get('page'), 10)
  const pageSize = parseInt(searchParams.get('page_size'), 10)
  return {
    filters,
    page: page > 0 ? page : 1,
    pageSize: pageSize > 0 ? pageSize : DEFAULT_PAGE_SIZE,
  }
}

function toUrlString({ filters, page, pageSize }) {
  const next = new URLSearchParams()
  if (page > 1) next.set('page', String(page))
  if (pageSize !== DEFAULT_PAGE_SIZE) next.set('page_size', String(pageSize))
  FILTER_KEYS_LIST.forEach((key) => {
    const v = filters[key]
    if (!v) return
    if (key === 'ordering' && v === DEFAULT_ORDERING) return
    next.set(key, v)
  })
  return next.toString()
}

const FILTER_KEYS = ['severity', 'vehicle_type', 'status', 'date_from', 'date_to', 'search', 'ordering']

const FILTER_KEYS_LIST = FILTER_KEYS

function fmtDate(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' })
  } catch {
    return iso
  }
}

export default function HistoryPage() {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const stacked = useMediaQuery('(max-width: 639px)')
  const [searchParams, setSearchParams] = useSearchParams()
  const { items, count, page, pages, pageSize, filters, status, error, errorStatus, fieldErrors, clampedKey } = useSelector((s) => s.history)

  const [searchInput, setSearchInput] = useState(() => searchParams.get('search') || '')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [ready, setReady] = useState(false)
  const syncedOnceRef = useRef(false)
  // URLs this component wrote itself; their arrival is not an external navigation.
  const writtenUrlsRef = useRef(new Set())
  const urlString = searchParams.toString()
  const stateUrl = toUrlString({ filters, page, pageSize })

  // URL -> state. Runs on mount (deep link / reload) and whenever the URL
  // changes without the state having caused it (browser Back/Forward). All
  // params are applied in ONE action so page size can't reset the page. The
  // first fetch waits for this (`ready`) so no request is made with defaults.
  useEffect(() => {
    const own = writtenUrlsRef.current.has(urlString)
    writtenUrlsRef.current.clear()
    if (!own && urlString !== stateUrl) dispatch(hydrate(parseUrlState(searchParams)))
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlString])

  const isClamped = clampedKey !== null && clampedKey === historyParamsKey({ page, page_size: pageSize, ...filters })
  const dateRangeInvalid = !!(filters.date_from && filters.date_to && filters.date_from > filters.date_to)

  // State -> URL (push so Back undoes the last change; the first normalization
  // replaces) and fetch.
  useEffect(() => {
    if (!ready) return
    if (stateUrl !== urlString) {
      writtenUrlsRef.current.add(stateUrl)
      setSearchParams(new URLSearchParams(stateUrl), { replace: !syncedOnceRef.current || isClamped })
    }
    syncedOnceRef.current = true
    if (dateRangeInvalid) return
    // The out-of-range clamp already loaded exactly this page.
    if (isClamped) return
    dispatch(fetchHistory({ page, page_size: pageSize, ...filters }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, page, pageSize, filters])

  // Keep the search box in step with state changes that didn't come from it.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ready) setSearchInput(filters.search || '')
  }, [ready, filters.search])

  // Debounced (300ms) search box -> filters.search
  useEffect(() => {
    const id = setTimeout(() => {
      if (searchInput !== filters.search) dispatch(setFilter({ key: 'search', value: searchInput }))
    }, 300)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput])

  const handleSelectFilter = (key) => (value) => {
    dispatch(setFilter({ key, value: value === 'all' ? '' : value }))
  }

  const handleResetFilters = () => {
    dispatch(resetFilters())
    setSearchInput('')
  }

  const hasActiveFilters = FILTER_KEYS.some((k) => k !== 'ordering' && filters[k])
  const showFilters = hasActiveFilters || status !== 'fulfilled' || count > 0 || items.length > 0

  // Thumbnail URLs are signed and expire; a table left open long enough ends
  // up with <img>s the server refuses. Refetching the current page hands back
  // freshly signed URLs (at most once per failed URL).
  const refetchPage = useCallback(() => {
    // Same rule as the main fetch: an inverted date range sends nothing.
    if (dateRangeInvalid) return
    dispatch(fetchHistory({ page, page_size: pageSize, ...filters }))
  }, [dispatch, page, pageSize, filters, dateRangeInvalid])
  const onThumbError = useRefetchOnMediaError(refetchPage)

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const result = await dispatch(deleteAnalysis(deleteTarget.analysis_id))
    setDeleting(false)
    setDeleteTarget(null)
    if (deleteAnalysis.fulfilled.match(result)) {
      dispatch(pushToast({ message: 'Analysis deleted.', variant: 'success' }))
      dispatch(fetchHistory({ page, page_size: pageSize, ...filters }))
    } else {
      dispatch(pushToast({ message: result.payload?.detail || 'Failed to delete analysis.', variant: 'error' }))
    }
  }

  // Whole-row click opens the analysis; inner links and buttons keep their own
  // behaviour. Keyboard users get the real link in the Source cell.
  const handleRowClick = (e, row) => {
    if (e.defaultPrevented) return
    if (e.target.closest('a, button, input, [role="button"]')) return
    navigate(`/analysis/${row.analysis_id}`)
  }

  const handleDownload = async (row) => {
    if (!row.report?.report_id) return
    try {
      await apiDownload(`/api/download-report/${row.report.report_id}`, `${row.media?.filename || 'report'}.pdf`)
    } catch {
      dispatch(pushToast({ message: 'Failed to download report.', variant: 'error' }))
    }
  }

  return (
    <div className="flex flex-col">
      <div className="page-head">
        <div>
          <h1>History</h1>
          <p>Browse past analyses and detection records.</p>
        </div>
      </div>

      {/* Filter bar. Hidden when nothing exists yet: there is nothing to filter. */}
      {showFilters && (
      <>
      <div className="card p-[14px] mb-4 grid grid-cols-2 md:grid-cols-4 items-start gap-3">
        <div className="min-w-0 col-span-2">
          <label className="block text-[11px] font-semibold text-muted mb-1.5" htmlFor="history-search">Search</label>
          <input
            id="history-search"
            type="search"
            placeholder="Filename…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="h-10 w-full rounded-[9px] border border-line-2 bg-bg-2 px-3 text-[13px] text-text outline-none focus-visible:border-text-3 focus-visible:ring-2 focus-visible:ring-white/10"
          />
        </div>

        <div className="min-w-0">
          <label className="block text-[11px] font-semibold text-muted mb-1.5">Severity</label>
          <Select value={filters.severity || 'all'} onValueChange={handleSelectFilter('severity')}>
            <SelectTrigger aria-label="Filter by severity"><SelectValue /></SelectTrigger>
            <SelectContent>
              {SEVERITY_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0">
          <label className="block text-[11px] font-semibold text-muted mb-1.5">Vehicle type</label>
          <Select value={filters.vehicle_type || 'all'} onValueChange={handleSelectFilter('vehicle_type')}>
            <SelectTrigger aria-label="Filter by vehicle type"><SelectValue /></SelectTrigger>
            <SelectContent>
              {VEHICLE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0">
          <label className="block text-[11px] font-semibold text-muted mb-1.5">Status</label>
          <Select value={filters.status || 'all'} onValueChange={handleSelectFilter('status')}>
            <SelectTrigger aria-label="Filter by status"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0">
          <label className="block text-[11px] font-semibold text-muted mb-1.5">Order by</label>
          <Select value={filters.ordering} onValueChange={handleSelectFilter('ordering')}>
            <SelectTrigger aria-label="Order results"><SelectValue /></SelectTrigger>
            <SelectContent>
              {ORDERING_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0">
          <label className="block text-[11px] font-semibold text-muted mb-1.5" htmlFor="history-date-from">From</label>
          <input
            id="history-date-from"
            type="date"
            min="1900-01-01"
            max="9999-12-31"
            aria-invalid={(dateRangeInvalid || !!fieldErrors?.date_from) || undefined}
            aria-describedby={(dateRangeInvalid || fieldErrors) ? 'history-filter-error' : undefined}
            value={filters.date_from}
            onChange={(e) => dispatch(setFilter({ key: 'date_from', value: e.target.value }))}
            className="h-10 w-full min-w-0 rounded-[9px] border border-line-2 bg-bg-2 px-3 text-[13px] text-text outline-none [color-scheme:dark] focus-visible:border-text-3 focus-visible:ring-2 focus-visible:ring-white/10"
          />
        </div>
        <div className="min-w-0">
          <label className="block text-[11px] font-semibold text-muted mb-1.5" htmlFor="history-date-to">To</label>
          <input
            id="history-date-to"
            type="date"
            min="1900-01-01"
            max="9999-12-31"
            aria-invalid={(dateRangeInvalid || !!fieldErrors?.date_to) || undefined}
            aria-describedby={(dateRangeInvalid || fieldErrors) ? 'history-filter-error' : undefined}
            value={filters.date_to}
            onChange={(e) => dispatch(setFilter({ key: 'date_to', value: e.target.value }))}
            className="h-10 w-full min-w-0 rounded-[9px] border border-line-2 bg-bg-2 px-3 text-[13px] text-text outline-none [color-scheme:dark] focus-visible:border-text-3 focus-visible:ring-2 focus-visible:ring-white/10"
          />
        </div>

        {hasActiveFilters && count > 0 && (
          <div className="col-span-2 md:col-span-4 flex justify-end">
            <button type="button" className="btn btn-ghost h-11 sm:h-9" onClick={handleResetFilters}>
              Clear filters
            </button>
          </div>
        )}
      </div>
      </>
      )}

      {/* Results */}
      {dateRangeInvalid ? (
        <div id="history-filter-error" role="alert" className="card p-[18px] text-[13px] text-high">
          The "From" date must be on or before the "To" date.
        </div>
      ) : status === 'pending' && !items.length ? (
        <div className="card overflow-hidden">
          <div className="p-[18px] flex flex-col gap-3">
            {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-11 w-full" />)}
          </div>
        </div>
      ) : status === 'rejected' && !items.length ? (
        errorStatus === 400 ? (
          <div id="history-filter-error" role="alert" className="card p-[18px] text-[13px]">
            <p className="text-high font-[550]">{error}</p>
            {fieldErrors && (
              <ul className="mt-1.5 text-text-2">
                {Object.entries(fieldErrors).map(([field, msgs]) => (
                  <li key={field}>{FIELD_LABELS[field] || field}: {[].concat(msgs).join(' ')}</li>
                ))}
              </ul>
            )}
            <button type="button" className="btn btn-ghost mt-3" onClick={handleResetFilters}>Clear filters</button>
          </div>
        ) : (
        <ErrorState message={error} onRetry={() => dispatch(fetchHistory({ page, page_size: pageSize, ...filters }))} />
        )
      ) : count === 0 ? (
        hasActiveFilters ? (
          <EmptyState
            title="No analyses match these filters"
            description="Try different filters, or clear them to see every analysis."
            action={<button type="button" className="btn btn-ghost" onClick={handleResetFilters}>Clear filters</button>}
          />
        ) : (
          <EmptyState
            title="No analyses yet"
            description="Upload traffic footage or stills to run your first smoke detection analysis."
            action={<button type="button" className="btn btn-pri" onClick={() => navigate('/upload')}>Upload media</button>}
          />
        )
      ) : (
        <div className="card overflow-hidden">
          {stacked ? (
            <ul className="flex flex-col gap-3 p-3" aria-label="Analysis history">
              {items.map((row) => (
                <li
                  key={row.analysis_id}
                  data-clickable
                  className="rounded-[11px] border border-line-2 bg-bg-2 p-3.5 flex flex-col gap-3 cursor-pointer"
                  onClick={(e) => handleRowClick(e, row)}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {row.preview_url ? (
                      <img
                        src={mediaUrl(row.preview_url)}
                        alt=""
                        className="thumb object-cover shrink-0"
                        onError={() => onThumbError(row.preview_url)}
                      />
                    ) : (
                      <div className="thumb shrink-0" />
                    )}
                    <div className="min-w-0">
                      <Link
                        to={`/analysis/${row.analysis_id}`}
                        className="block text-[13px] font-[550] truncate hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-3 rounded-[3px]"
                      >
                        {row.media?.filename || 'Untitled'}
                      </Link>
                      <div className="text-[11.5px] text-text-2">{fmtDate(row.created_at)}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={row.status} />
                    {isFinished(row) && <SeverityBadge severity={row.overall_severity} />}
                  </div>
                  {isFinished(row) && (
                    <dl className="grid grid-cols-3 gap-2 text-[12px]">
                      <div><dt className="text-muted text-[11px]">{VEHICLE_DETECTIONS_LABEL}</dt><dd className="mono">{row.total_vehicles ?? '—'}</dd></div>
                      <div><dt className="text-muted text-[11px]">Smoke</dt><dd className="mono">{row.total_smoke ?? '—'}</dd></div>
                      <div><dt className="text-muted text-[11px]">Confidence</dt><dd className="mono">{fmtFixed(row.avg_confidence)}</dd></div>
                    </dl>
                  )}
                  <div className="flex gap-2">
                    <Link className="btn btn-ghost h-11 flex-1 justify-center" to={`/analysis/${row.analysis_id}`}>View</Link>
                    {row.report && (
                      <button type="button" className="btn btn-ghost h-11 flex-1 justify-center" onClick={() => handleDownload(row)}>PDF</button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost h-11 flex-1 justify-center"
                      style={{ color: 'var(--color-high)' }}
                      onClick={() => setDeleteTarget(row)}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
          <TableScroll label="Analysis history table">
            <table>
              <tbody>
                <tr>
                  <th>Source</th>
                  <th className="whitespace-nowrap">Date</th>
                  <th>
                    <span className="inline-flex items-center gap-1.5">
                      {VEHICLE_DETECTIONS_LABEL}
                      <InfoTooltip label={`What does "${VEHICLE_DETECTIONS_LABEL}" mean?`}>
                        {VEHICLE_DETECTIONS_TOOLTIP_TEXT}
                      </InfoTooltip>
                    </span>
                  </th>
                  <th>Smoke</th>
                  <th>Confidence</th>
                  <th>Status</th>
                  <th>Severity</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
                {items.map((row) => (
                  <tr
                    key={row.analysis_id}
                    data-clickable
                    className="cursor-pointer"
                    onClick={(e) => handleRowClick(e, row)}
                  >
                    <td>
                      <div className="flex items-center gap-3">
                        {row.preview_url ? (
                          <img
                            src={mediaUrl(row.preview_url)}
                            onError={() => onThumbError(row.preview_url)}
                            alt=""
                            className="thumb object-cover"
                          />
                        ) : (
                          <div className="thumb" />
                        )}
                        <div className="min-w-0">
                          <Link
                            to={`/analysis/${row.analysis_id}`}
                            title={row.media?.filename}
                            className="block text-[13px] font-[550] truncate max-w-[220px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-3 rounded-[3px]"
                          >
                            {row.media?.filename || 'Untitled'}
                          </Link>
                        </div>
                      </div>
                    </td>
                    <td className="text-text-2 whitespace-nowrap">{fmtDate(row.created_at)}</td>
                    <td className="mono">{isFinished(row) ? (row.total_vehicles ?? '—') : '—'}</td>
                    <td className="mono">{isFinished(row) ? (row.total_smoke ?? '—') : '—'}</td>
                    <td className="mono">{isFinished(row) ? fmtFixed(row.avg_confidence) : '—'}</td>
                    <td><StatusBadge status={row.status} /></td>
                    <td>{isFinished(row) ? <SeverityBadge severity={row.overall_severity} /> : '—'}</td>
                    <td>
                      <div className="flex items-center gap-3 whitespace-nowrap">
                        <Link className="link inline-flex items-center min-h-11 sm:min-h-0" to={`/analysis/${row.analysis_id}`}>View</Link>
                        {row.report && (
                          <button type="button" className="link inline-flex items-center min-h-11 sm:min-h-0" onClick={() => handleDownload(row)}>PDF</button>
                        )}
                        <button
                          type="button"
                          className="link text-high inline-flex items-center min-h-11 sm:min-h-0"
                          style={{ color: 'var(--color-high)' }}
                          onClick={() => setDeleteTarget(row)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          )}

          <Pagination
            page={page}
            pages={pages}
            pageSize={pageSize}
            onPageChange={(p) => dispatch(setPage(p))}
            onPageSizeChange={(ps) => dispatch(setPageSize(ps))}
          />
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete this analysis?"
        description={`This permanently deletes "${deleteTarget?.media?.filename}" and any generated report. This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
