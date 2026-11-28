// Shared number and date formatting. Counts use the browser's default locale so
// separators match what the user expects (1,234,567 or 1.234.567).

const countFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
const compactFormat = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 })

/** The one placeholder for a missing value in tables and stat cards. */
export const EMPTY_VALUE = '—'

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

// Dates: absolute, in the viewer's time zone, one fixed shape everywhere
// ("Nov 28, 2026, 14:05"). The locale is pinned so every page agrees.
const dateTimeFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const dateFormat = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric' })

function formatWith(formatter, iso, fallback) {
  if (!iso) return fallback
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? fallback : formatter.format(d)
}

/** "2026-11-28T14:05:00Z" -> "Nov 28, 2026, 14:05" (local time). Missing/invalid gives `fallback`. */
export function formatDateTime(iso, fallback = '—') {
  return formatWith(dateTimeFormat, iso, fallback)
}

/** Same shape without the time: "Nov 28, 2026". */
export function formatDate(iso, fallback = '—') {
  return formatWith(dateFormat, iso, fallback)
}

/** Confidence scores always show 2 decimals ("0.94"). Non-numbers give the placeholder. */
export function formatConfidence(value) {
  return isNumber(value) ? value.toFixed(2) : '—'
}
