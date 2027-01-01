// One continuous camera path. The story position `q` runs from 0 to 6: step i
// is pinned on screen from q = i to i + 0.5 and hands over to the next step
// from i + 0.5 to i + 1. Each row is a point on the curve:
//   q, azimuth, elevation, distance, target x/y/z, screen shift x/y
// Azimuth 0 looks at the truck's side with its nose to the right.
const WIDE = [
  [0.5, -0.62, 0.10, 9.6, -1.5, 1.15, 0.1, 0.17, -0.13],
  [1.0, 0.62, 0.17, 8.9, 0.1, 0.95, 0, -0.19, -0.02],
  [1.5, 0.84, 0.21, 8.5, 0.1, 0.95, 0, -0.19, -0.02],
  [2.0, -0.28, 0.17, 9.2, -2.9, 1.05, 0.3, 0.16, -0.05],
  [2.5, -0.46, 0.15, 8.9, -3.0, 1.05, 0.3, 0.16, -0.05],
  [3.0, -0.98, 0.16, 8.1, -3.2, 1.05, 0.4, 0.2, -0.04],
  [3.5, -1.16, 0.20, 8.0, -3.2, 1.05, 0.4, 0.2, -0.04],
  [4.0, -1.98, 0.13, 3.7, -2.76, 0.86, -0.02, 0.17, -0.02],
  [4.5, -1.88, 0.10, 2.9, -2.76, 0.84, -0.02, 0.17, -0.02],
  [5.0, -1.64, 0.20, 10.5, -1.2, 1.5, 0, 0, 0.05],
  [5.5, -1.52, 0.27, 15, -1.0, 2.2, 0, 0, 0.05],
  [6.0, -1.18, 0.11, 10.5, -1.4, 1.35, 0, 0.16, -0.12],
  [6.5, -1.0, 0.10, 10, -1.4, 1.35, 0, 0.16, -0.12],
]

const TALL = [
  [0.5, -0.66, 0.13, 14.2, -1.7, 1.1, 0.1, 0.0, -0.17],
  [1.0, 0.66, 0.2, 15.2, 0, 0.95, 0, 0, 0.16],
  [1.5, 0.88, 0.24, 14.6, 0, 0.95, 0, 0, 0.16],
  [2.0, -0.42, 0.2, 17, -2.6, 1.05, 0.3, 0, 0.16],
  [2.5, -0.58, 0.18, 16.4, -2.6, 1.05, 0.3, 0, 0.16],
  [3.0, -0.98, 0.2, 14.4, -2.9, 1.05, 0.4, 0, 0.16],
  [3.5, -1.14, 0.24, 14, -2.9, 1.05, 0.4, 0, 0.16],
  [4.0, -1.98, 0.13, 6.4, -2.76, 0.86, 0, 0, 0.15],
  [4.5, -1.86, 0.10, 5.0, -2.76, 0.84, 0, 0, 0.15],
  [5.0, -1.64, 0.20, 15, -1.2, 1.4, 0, 0, 0.1],
  [5.5, -1.52, 0.27, 20, -1.0, 2, 0, 0, 0.1],
  [6.0, -1.18, 0.13, 15, -1.6, 1.3, 0, 0, -0.2],
  [6.5, -1.0, 0.12, 14.5, -1.6, 1.3, 0, 0, -0.2],
]

// Cubic Hermite with averaged slopes, flattened where a value turns, so the
// path is smooth through every key and never overshoots.
function sample(rows, q, column) {
  const last = rows.length - 1
  if (q <= rows[0][0]) return rows[0][column]
  if (q >= rows[last][0]) return rows[last][column]
  let i = 0
  while (q > rows[i + 1][0]) i += 1
  const slope = (k) => {
    if (k <= 0 || k >= last) return 0
    const a = (rows[k][column] - rows[k - 1][column]) / (rows[k][0] - rows[k - 1][0])
    const b = (rows[k + 1][column] - rows[k][column]) / (rows[k + 1][0] - rows[k][0])
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  }
  const h = rows[i + 1][0] - rows[i][0]
  const t = (q - rows[i][0]) / h
  const t2 = t * t
  const t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * rows[i][column] + (t3 - 2 * t2 + t) * h * slope(i)
    + (3 * t2 - 2 * t3) * rows[i + 1][column] + (t3 - t2) * h * slope(i + 1)
}

export function poseAt(q, { wide, aspect }, out = {}) {
  const rows = wide ? WIDE : TALL
  const value = (c) => sample(rows, q, c)
  out.az = value(1)
  out.el = value(2)
  // Narrower windows step back so the truck still fits beside the text.
  const fit = wide ? Math.max(1, 1.62 / aspect) : Math.min(1.12, Math.max(0.66, 0.462 / aspect))
  out.dist = value(3) * fit
  out.x = value(4)
  out.y = value(5)
  out.z = value(6)
  out.shiftX = value(7)
  out.shiftY = value(8)
  return out
}
