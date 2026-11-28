// Shared number formatting. Uses the browser's default locale so separators
// match what the user expects (1,234,567 or 1.234.567).

const countFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
const compactFormat = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 })

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

/** 1234567 -> "1,234,567". Non-numbers give the em dash placeholder. */
export function formatCount(value) {
  return isNumber(value) ? countFormat.format(value) : '—'
}

/** 1234567 -> "1.2M". Used where space is tight (donut centre). */
export function formatCompactCount(value) {
  return isNumber(value) ? compactFormat.format(value) : '—'
}

/**
 * Full count while it is short enough to fit, compact notation from
 * `compactFrom` upwards (default 100,000).
 */
export function formatCountFit(value, compactFrom = 100000) {
  if (!isNumber(value)) return '—'
  return Math.abs(value) >= compactFrom ? formatCompactCount(value) : formatCount(value)
}
