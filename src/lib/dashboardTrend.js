// Pure helpers for the dashboard's "Detections over time" chart.
//
// `detections_over_time` is zero-filled across the whole requested window
// (see API_CONTRACT.md, "Dashboard") — every day in range gets an entry even
// when nothing happened that day. For a brand-new account (or one whose
// entire history happened to land on a single day) that means the series is
// mostly zeros with one lone non-zero point, which a smoothed line/area
// chart renders as a flat line with a single hairline spike at the edge —
// visually indistinguishable from a broken chart. These helpers detect that
// degenerate shape so the page can render something honest instead.

// Fewer than this many distinct days with real activity is "not enough
// history yet" — too sparse for a trend line to mean anything.
export const MIN_TREND_DAYS = 3

/**
 * @param {Array<{date?:string,label?:string,detections?:number,high?:number}>} series
 */
export function summarizeDetectionSeries(series) {
  const safeSeries = Array.isArray(series) ? series : []
  const activeDays = safeSeries.filter((d) => (d?.detections ?? 0) > 0)
  const totalDetections = activeDays.reduce((sum, d) => sum + (d.detections ?? 0), 0)

  return {
    series: safeSeries,
    activeDays,
    totalDetections,
    // No entries at all, or every entry is zero — nothing to plot as a trend.
    isEmpty: activeDays.length === 0,
    // Some real activity exists, but it's concentrated in too few days to
    // read as a trend — the "looks broken" case this module exists for.
    isSparse: activeDays.length > 0 && activeDays.length < MIN_TREND_DAYS,
  }
}

/**
 * For a sparse series, the slice worth plotting: from `pad` days before the
 * first active day to `pad` days after the last, widened to at least
 * `minDays` entries when the series allows. Plotting the whole zero-filled
 * window would squeeze the only bars down to hairlines (30 slots).
 */
export function sparseWindow(series, { pad = 3, minDays = 7 } = {}) {
  const list = Array.isArray(series) ? series : []
  const first = list.findIndex((d) => (d?.detections ?? 0) > 0)
  if (first === -1) return list
  let last = first
  list.forEach((d, i) => {
    if ((d?.detections ?? 0) > 0) last = i
  })
  let start = Math.max(0, first - pad)
  let end = Math.min(list.length - 1, last + pad)
  // Widen toward whichever side still has room until the minimum is met.
  while (end - start + 1 < minDays && (start > 0 || end < list.length - 1)) {
    if (start > 0) start -= 1
    if (end - start + 1 < minDays && end < list.length - 1) end += 1
  }
  return list.slice(start, end + 1)
}

// "Nice" Y axis for a count chart: a round step (1, 2, 5 times a power of
// ten), ticks from 0 up, and a top that is a whole number of steps at or
// above `max` (163,013 -> 0, 50,000, 100,000, 150,000, 200,000).
export function niceAxis(max, targetTicks = 5) {
  const top = Number.isFinite(max) && max > 0 ? max : 1
  const rawStep = top / Math.max(1, targetTicks - 1)
  const pow = 10 ** Math.floor(Math.log10(rawStep))
  const frac = rawStep / pow
  const step = Math.max(1, (frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10) * pow)
  const niceMax = Math.ceil(top / step) * step
  const ticks = []
  for (let v = 0; v <= niceMax + step / 2; v += step) ticks.push(v)
  return { ticks, max: niceMax, step }
}
