import SeverityBadge from '../ui/SeverityBadge'
import { mediaUrl } from '../../lib/api'
import { fmtFixed } from '../../lib/safe'
import { vehicleTypeLabel } from '../../lib/vehicles'

function seenOn({ row, frames, from, to }) {
  if (from === null) return `On ${frames} ${frames === 1 ? 'frame' : 'frames'}.`
  if (frames === 1) return `On 1 frame, at ${fmtFixed(from, 1, 's')}.`
  return `On ${frames} frames from ${fmtFixed(from, 1, 's')} to ${fmtFixed(to, 1, 's')}, strongest at ${fmtFixed(row.timestamp_seconds, 1, 's')}.`
}

// Smoke that could not be assigned to a detected vehicle: one entry with the picture of its strongest
// frame, on however many video frames it is.
export default function UnidentifiedSmoke({ finding, picture, isImage, onOpen, onImageError }) {
  const { row } = finding
  const label = vehicleTypeLabel(row)
  return (
    <div className="card overflow-hidden">
      <div className="card-head">
        <h2 className="text-[13.5px] font-semibold">Smoke without a vehicle</h2>
        <span className="sub">Could not be assigned to one of the detected vehicles and is not counted as one</span>
      </div>
      <div className="flex flex-wrap items-center gap-4 px-[18px] py-3.5">
        {picture && (
          <button
            type="button"
            className="block p-0 border-none bg-transparent cursor-zoom-in shrink-0"
            onClick={onOpen}
            aria-label="Open the picture of this smoke"
          >
            <img
              src={mediaUrl(picture)}
              alt={`${label}, marked-up frame`}
              className="h-[90px] w-[160px] object-contain rounded-[7px] border border-line-2 bg-bg-2"
              onError={() => onImageError?.(picture)}
            />
          </button>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[15px] font-semibold">{label}</span>
            <SeverityBadge severity={row.smoke?.severity} />
            <span className="mono text-[12.5px]">{fmtFixed(row.smoke?.intensity)}</span>
          </div>
          {!isImage && <p className="text-[12.5px] text-text-2 mt-1.5">{seenOn(finding)}</p>}
        </div>
      </div>
    </div>
  )
}
