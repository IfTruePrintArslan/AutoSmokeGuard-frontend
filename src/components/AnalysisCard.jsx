import { Link } from 'react-router-dom'
import StatusBadge from './ui/StatusBadge'
import SeverityBadge from './ui/SeverityBadge'
import { isFinished } from '../lib/analysisStatus'
import { mediaUrl } from '../lib/api'
import { formatDateTime, formatConfidence } from '../lib/format'
import { VEHICLE_DETECTIONS_LABEL } from '../lib/copy'
import PlateChip from './analysis/PlateChip'

// One analysis as a stacked card, for phone widths where a table would
// overflow. Shared by History and the Dashboard's Recent analyses so the two
// read the same. `actions` is the bottom button row (each page decides which
// actions it offers); `onClick` makes the card itself clickable.
export default function AnalysisCard({ row, onClick, onThumbError, actions, showOwner = false }) {
  const finished = isFinished(row)
  const showSmoke = row.total_smoke !== undefined
  return (
    <li
      data-clickable={onClick ? '' : undefined}
      className={`rounded-[11px] border border-line-2 bg-bg-2 p-3.5 flex flex-col gap-3${onClick ? ' cursor-pointer' : ''}`}
      onClick={onClick}
    >
      <div className="flex items-center gap-3 min-w-0">
        {row.preview_url ? (
          <img
            src={mediaUrl(row.preview_url)}
            alt=""
            className="thumb object-cover shrink-0"
            onError={onThumbError ? () => onThumbError(row.preview_url) : undefined}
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
          {row.created_at && <div className="text-[11.5px] text-text-2">{formatDateTime(row.created_at)}</div>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={row.status} />
        {finished && row.overall_severity && <SeverityBadge severity={row.overall_severity} />}
      </div>
      {/* Running / queued rows show the same placeholder the tables do. */}
      <dl className={`grid ${showSmoke ? 'grid-cols-3' : 'grid-cols-2'} gap-2 text-[12px]`}>
        <div><dt className="text-muted text-[11px]">{VEHICLE_DETECTIONS_LABEL}</dt><dd className="mono">{finished ? (row.total_vehicles ?? '—') : '—'}</dd></div>
        {showSmoke && <div><dt className="text-muted text-[11px]">Smoke</dt><dd className="mono">{finished ? (row.total_smoke ?? '—') : '—'}</dd></div>}
        <div><dt className="text-muted text-[11px]">Confidence</dt><dd className="mono">{finished ? formatConfidence(row.avg_confidence) : '—'}</dd></div>
      </dl>
      {showOwner && row.owner ? <div className="text-[12px] text-text-2">Owner: {row.owner}</div> : null}
      {Array.isArray(row.plates) && row.plates.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1.5" aria-label="Number plates">
          {row.plates.map((p) => (
            <li key={p.display} className="inline-flex items-center gap-1.5">
              <span className="mono text-[12.5px]">{p.display}</span>
              <PlateChip plate={p} />
            </li>
          ))}
        </ul>
      )}
      {actions && <div className="flex gap-2">{actions}</div>}
    </li>
  )
}
