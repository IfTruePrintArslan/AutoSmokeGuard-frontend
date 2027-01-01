// One continuous camera path. The story position `q` runs from 0 to 6: step i
// is pinned on screen from q = i to i + 0.5 and hands over to the next step
// from i + 0.5 to i + 1. Each row is a point on the curve:
//   q, azimuth, elevation, distance, target x/y/z, screen shift x/y
// Azimuth 0 looks at the truck's side with its nose to the right.
const WIDE = [
  [0.5, -0.66, 0.10, 11.2, -1.5, 1.1, 0.1, 0.13, -0.17],
  [1.0, 0.44, 0.24, 12.3, 0, 1.02, 0, -0.21, -0.03],
  [1.5, 0.66, 0.30, 12.1, 0, 1.02, 0, -0.215, -0.03],
  [2.0, -0.5, 0.15, 11.6, -2.6, 1.0, 0.3, 0.1, -0.19],
  [2.5, -0.7, 0.14, 11.2, -2.6, 1.0, 0.3, 0.1, -0.19],
  [3.0, -1.02, 0.16, 10.2, -2.8, 1.0, 0.4, 0.14, -0.15],
  [3.5, -1.2, 0.19, 10, -2.8, 1.0, 0.4, 0.14, -0.15],
  [4.0, -1.98, 0.13, 5.0, -2.76, 1.04, -0.02, 0.2, -0.02],
  [4.5, -1.86, 0.10, 3.9, -2.76, 1.02, -0.02, 0.2, -0.02],
  [5.0, -1.64, 0.20, 13, -1.2, 1.5, 0, 0, -0.22],
  [5.5, -1.52, 0.25, 17, -1.0, 1.8, 0, 0, -0.24],
  [6.0, -1.18, 0.11, 10.5, -1.4, 1.35, 0, 0.2, -0.12],
  [6.5, -1.0, 0.10, 10, -1.4, 1.35, 0, 0.2, -0.12],
]

const TALL = [
  [0.5, -0.8, 0.13, 20, -1.5, 1.1, 0.1, 0, -0.2],
  [1.0, 0.56, 0.26, 24.5, 0.1, 1.0, 0, 0, 0.17],
  [1.5, 0.76, 0.31, 23.5, 0.15, 1.0, 0, 0, 0.17],
  [2.0, -0.86, 0.19, 30, -2.5, 1.0, 0.3, 0, 0.16],
  [2.5, -1.0, 0.18, 28, -2.6, 1.0, 0.3, 0, 0.16],
  [3.0, -1.1, 0.19, 20.5, -2.3, 1.0, 0.4, 0, 0.16],
  [3.5, -1.22, 0.22, 19.5, -2.3, 1.0, 0.4, 0, 0.16],
  [4.0, -1.98, 0.13, 9.4, -2.76, 1.08, 0, 0, 0.15],
  [4.5, -1.86, 0.10, 7.8, -2.76, 1.06, 0, 0, 0.15],
  [5.0, -1.64, 0.20, 18, -1.2, 1.4, 0, 0, -0.24],
  [5.5, -1.52, 0.25, 22, -1.0, 1.8, 0, 0, -0.27],
  [6.0, -1.18, 0.13, 19, -1.6, 1.3, 0, 0, -0.2],
  [6.5, -1.0, 0.12, 18.5, -1.6, 1.3, 0, 0, -0.2],
]

// The making of a synthetic picture, seen in the frame on the right. `q` runs
// from 0 to 3.5 here. The photo is taken from one spot, so every step that
// shows it has the same pose; only the smoke on its own is walked around.
const PHOTO = [-0.8, 0.14, 17.4, -2.95, 1.2, 0.25, 0.18, -0.03]
const MAKING = [
  [0, ...PHOTO],
  [0.5, ...PHOTO],
  [1.0, -0.5, 0.27, 16.6, -5.1, 1.45, 0.35, 0.18, -0.01],
  [1.5, -0.3, 0.3, 16.2, -5.1, 1.45, 0.35, 0.18, -0.01],
  [2.0, ...PHOTO],
  [3.5, ...PHOTO],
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

export function poseAt(q, { wide, aspect, making = false }, out = {}) {
  let rows = wide ? WIDE : TALL
  if (making) rows = MAKING
  const value = (c) => sample(rows, q, c)
  out.az = value(1)
  out.el = value(2)
  // Narrower windows step back so the truck still fits beside the text.
  const fit = wide ? Math.max(1, 1.62 / aspect) : Math.min(1.12, Math.max(0.7, 0.462 / aspect))
  out.dist = value(3) * fit
  out.x = value(4)
  out.y = value(5)
  out.z = value(6)
  out.shiftX = value(7)
  out.shiftY = value(8)
  return out
}
