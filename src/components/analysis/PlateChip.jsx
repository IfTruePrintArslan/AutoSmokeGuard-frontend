import { isPlateChecked, plateChipLabel } from '../../lib/plates'

// Status chip for one number plate. Always carries a text label (never colour
// alone), and "Check" (uncertain) differs from "Read" in wording AND style:
// an uncertain reading must never be mistaken for a confident one.
function chipStyle(plate) {
  if (plate?.source === 'officer') return { cls: 'border border-line-2 bg-surface-2 text-text', dot: 'bg-text' }
  switch (plate?.status) {
    case 'read': return { cls: 'sev-low', dot: '' }
    case 'uncertain': return { cls: 'sev-mod border border-dashed border-mod', dot: '' }
    default: return { cls: 'bg-[rgba(148,163,184,0.12)] text-text-2', dot: 'bg-muted' }
  }
}

export default function PlateChip({ plate }) {
  // Not checked: no chip. Callers show "—" (see PlateCell).
  if (!isPlateChecked(plate)) return null
  const { cls, dot } = chipStyle(plate)
  return (
    <span className={`sev ${cls}`}>
      <i className={dot} aria-hidden="true" />
      {plateChipLabel(plate)}
    </span>
  )
}
