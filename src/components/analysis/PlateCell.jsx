import PlateChip from './PlateChip'
import { isPlateChecked } from '../../lib/plates'

// A plate as plain text plus its status chip, stacked. A plate that was never
// checked renders a bare "—" (with a screen-reader explanation), no chip.
export default function PlateCell({ plate }) {
  if (!plate || !isPlateChecked(plate)) {
    return (
      <span>
        <span aria-hidden="true">—</span>
        <span className="sr-only">Plate not checked</span>
      </span>
    )
  }
  return (
    <span className="inline-flex flex-col items-start gap-1 whitespace-nowrap">
      <span className="mono">{plate.display || '—'}</span>
      <PlateChip plate={plate} />
    </span>
  )
}
