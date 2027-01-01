// Traces the visible smoke as one closed, slightly irregular line.
//
// The projected puffs are added up on a small grid; rays from the middle of the
// smoke then find where it gets too thin to see. The ray lengths are eased over
// time, so the line breathes with the plume instead of flickering. About 160
// puffs on a 56 x 36 grid: a fraction of a millisecond per frame.
const COLS = 56
const ROWS = 36
const RAYS = 88

export function createOutline() {
  const grid = new Float32Array(COLS * ROWS)
  const lengths = new Float32Array(RAYS)
  const next = new Float32Array(RAYS)
  const points = Array.from({ length: RAYS }, () => [0, 0])
  const middle = { x: 0, y: 0 }
  let warm = false

  /**
   * circles: [{x, y, r, a}] in pixels; ease: 0..1, how far to move this frame;
   * thin: how little smoke still counts (thicker smoke shows further out).
   */
  const trace = (circles, ease, thin = 0.3) => {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity
    for (const c of circles) {
      if (c.a < 0.02) continue
      x0 = Math.min(x0, c.x - c.r); x1 = Math.max(x1, c.x + c.r)
      y0 = Math.min(y0, c.y - c.r); y1 = Math.max(y1, c.y + c.r)
    }
    const w = x1 - x0
    const h = y1 - y0
    if (!(w > 1 && h > 1)) return null
    const sx = (COLS - 1) / w
    const sy = (ROWS - 1) / h
    grid.fill(0)
    for (const c of circles) {
      if (c.a < 0.02) continue
      const gx = (c.x - x0) * sx
      const gy = (c.y - y0) * sy
      const rx = Math.max(0.9, c.r * sx)
      const ry = Math.max(0.9, c.r * sy)
      const left = Math.max(0, Math.ceil(gx - rx))
      const right = Math.min(COLS - 1, Math.floor(gx + rx))
      const bottom = Math.min(ROWS - 1, Math.floor(gy + ry))
      for (let j = Math.max(0, Math.ceil(gy - ry)); j <= bottom; j += 1) {
        for (let i = left; i <= right; i += 1) {
          const d = ((i - gx) / rx) ** 2 + ((j - gy) / ry) ** 2
          if (d < 1) grid[i + j * COLS] += c.a * (1 - d) * (1 - d)
        }
      }
    }
    // Middle of the smoke; the root keeps the dense start from pulling it over.
    let sum = 0; let mx = 0; let my = 0
    for (let j = 0; j < ROWS; j += 1) {
      for (let i = 0; i < COLS; i += 1) {
        const v = Math.min(1, grid[i + j * COLS])
        sum += v; mx += v * i; my += v * j
      }
    }
    if (sum < 1) return null
    middle.x = x0 + mx / sum / sx
    middle.y = y0 + my / sum / sy
    const at = (x, y) => {
      const gx = (x - x0) * sx
      const gy = (y - y0) * sy
      const i = Math.floor(gx)
      const j = Math.floor(gy)
      if (i < 0 || j < 0 || i >= COLS - 1 || j >= ROWS - 1) return 0
      const u = gx - i
      const v = gy - j
      const k = i + j * COLS
      return (grid[k] * (1 - u) + grid[k + 1] * u) * (1 - v) + (grid[k + COLS] * (1 - u) + grid[k + COLS + 1] * u) * v
    }
    const scale = Math.hypot(w, h)
    const step = scale / 90
    for (let n = 0; n < RAYS; n += 1) {
      const a = (n / RAYS) * Math.PI * 2
      const cx = Math.cos(a)
      const cy = Math.sin(a)
      let reach = 0
      for (let d = step; d < scale; d += step) {
        if (at(middle.x + cx * d, middle.y + cy * d) > thin) reach = d
        else if (d - reach > step * 5) break
      }
      next[n] = reach / scale
    }
    const k = warm ? ease : 1
    warm = true
    for (let n = 0; n < RAYS; n += 1) {
      const soft = next[n] * 0.64 + (next[(n + 1) % RAYS] + next[(n + RAYS - 1) % RAYS]) * 0.18
      lengths[n] += (soft - lengths[n]) * k
      const a = (n / RAYS) * Math.PI * 2
      points[n][0] = middle.x + Math.cos(a) * lengths[n] * scale
      points[n][1] = middle.y + Math.sin(a) * lengths[n] * scale
    }
    return points
  }
  return { trace, reset: () => { warm = false } }
}

/** The upper edge of the outline at `x`, moved inside the outline if need be. */
export function topAt(points, x) {
  let min = Infinity
  let max = -Infinity
  for (const p of points) {
    min = Math.min(min, p[0])
    max = Math.max(max, p[0])
  }
  const inset = (max - min) * 0.12
  const at = Math.min(Math.max(x, min + inset), max - inset)
  let y = Infinity
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]
    if ((p[0] - at) * (q[0] - at) > 0 || p[0] === q[0]) return
    y = Math.min(y, p[1] + ((at - p[0]) / (q[0] - p[0])) * (q[1] - p[1]))
  })
  return [at, y]
}

/** A closed path through the midpoints, so the corners come out round. */
export function closedPath(points) {
  const f = (n) => n.toFixed(1)
  const last = points[points.length - 1]
  let d = `M${f((last[0] + points[0][0]) / 2)} ${f((last[1] + points[0][1]) / 2)}`
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i]
    const q = points[(i + 1) % points.length]
    d += `Q${f(p[0])} ${f(p[1])} ${f((p[0] + q[0]) / 2)} ${f((p[1] + q[1]) / 2)}`
  }
  return `${d}Z`
}
