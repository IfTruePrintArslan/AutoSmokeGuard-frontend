// Tiny guards for rendering API data that may violate the contract
// (wrong types, nulls, missing nested objects). They degrade to empty / "—"
// instead of throwing into the ErrorBoundary.

export function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

// An array of non-null entries; anything else becomes [].
export function asArray(v) {
  return Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined) : []
}

// Array of plain-object rows only (drops null / strings / numbers).
export function asRows(v) {
  return Array.isArray(v) ? v.filter(isObject) : []
}

export function finiteOr(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

// toFixed that never throws: non-finite / non-number -> '—'.
export function fmtFixed(v, digits = 2, suffix = '') {
  return typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(digits)}${suffix}` : '—'
}
