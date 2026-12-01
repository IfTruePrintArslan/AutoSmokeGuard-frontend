// Chip wording for a number plate. Uncertain reads "Check", never "Read".
export function plateChipLabel(plate) {
  if (plate?.source === 'officer') return 'Corrected'
  switch (plate?.status) {
    case 'read': return 'Read'
    case 'uncertain': return 'Check'
    case 'unreadable': return 'Unreadable'
    default: return 'No plate found'
  }
}

// The API's `owner` is the user's display name: full name, else their email.
// The Owner column appears only when someone else's analyses are in the list.
export function ownerDisplayName(user) {
  return (user?.full_name || '').trim() || user?.email || ''
}
export function shouldShowOwner(rows, user) {
  const me = ownerDisplayName(user)
  return (Array.isArray(rows) ? rows : []).some((r) => r?.owner && r.owner !== me)
}
