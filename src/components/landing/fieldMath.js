// Geometry for a field of equal squares, one per item (no DOM).

/**
 * How many squares go in one line, and how many lines that takes. Wide fields
 * fill column by column, narrow ones row by row, so a small group at the start
 * is always a full-height (or full-width) edge and easy to find.
 */
export function fieldLayout(total, width, perRow, minCell = 3) {
  const cell = Math.max(minCell, Math.round(width / perRow))
  const columns = Math.max(1, Math.floor(width / cell))
  const upright = width >= 600
  const perLine = upright ? Math.ceil(total / columns) : columns
  const lines = Math.ceil(total / perLine)
  return {
    cell, upright, perLine, lines,
    width: (upright ? lines : perLine) * cell,
    height: (upright ? perLine : lines) * cell,
  }
}

/** The squares `from` up to `to` as at most three rectangles, in pixels. */
export function fieldRects(from, to, { cell, upright, perLine }) {
  const rects = []
  const add = (line, lines, at, squares) => {
    if (lines <= 0 || squares <= 0) return
    const along = { start: at * cell, size: squares * cell }
    const across = { start: line * cell, size: lines * cell }
    const [h, v] = upright ? [across, along] : [along, across]
    rects.push({ x: h.start, y: v.start, width: h.size, height: v.size })
  }
  const first = Math.floor(from / perLine)
  const last = Math.floor(to / perLine)
  const begin = from % perLine
  const end = to % perLine
  if (first === last) {
    add(first, 1, begin, end - begin)
    return rects
  }
  if (begin) add(first, 1, begin, perLine - begin)
  const whole = begin ? first + 1 : first
  add(whole, last - whole, 0, perLine)
  add(last, 1, 0, end)
  return rects
}
