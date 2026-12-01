// Whether anyone actually looked for a plate. `skipped` (the model default:
// no smoke, or plate reading off/unavailable) and any unknown status mean
// "not checked", which must never be presented as "no plate found".
export function isPlateChecked(plate) {
  if (plate?.source === 'officer') return true
  return ['read', 'uncertain', 'unreadable', 'not_found'].includes(plate?.status)
}

// Chip wording for a checked number plate. Uncertain reads "Check", never
// "Read". Returns '' when the plate was not checked (no chip is shown).
export function plateChipLabel(plate) {
  if (!isPlateChecked(plate)) return ''
  if (plate.source === 'officer') return 'Corrected'
  switch (plate.status) {
    case 'read': return 'Read'
    case 'uncertain': return 'Check'
    case 'unreadable': return 'Unreadable'
    default: return 'No plate found'
  }
}

// Same plate text regardless of spacing, dashes or case.
export const normalisePlate = (t) => String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

// The API's `owner` is the user's display name: full name, else their email.
// The Owner column appears only when someone else's analyses are in the list.
export function ownerDisplayName(user) {
  return (user?.full_name || '').trim() || user?.email || ''
}
export function shouldShowOwner(rows, user) {
  const me = ownerDisplayName(user)
  return (Array.isArray(rows) ? rows : []).some((r) => r?.owner && r.owner !== me)
}
