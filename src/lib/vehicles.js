// How the pages name a vehicle, and how they show smoke that could not be assigned to one.
import { finiteOr } from './safe'

// The `vehicle_type` of smoke that could not be assigned to a detected vehicle.
const UNIDENTIFIED = 'unidentified'

// The server's label ("Vehicle not identified"), or the type itself where an answer has no label.
export function vehicleTypeLabel(vehicle) {
  const name = vehicle?.vehicle_type_label || vehicle?.vehicle_type
  return typeof name === 'string' && name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Vehicle'
}

// The detection with the highest severity score; of equal ones the first.
export function strongestDetection(rows) {
  const score = (row) => finiteOr(row.smoke?.intensity, -1)
  return rows.reduce((best, row) => (best && score(best) >= score(row) ? best : row), null)
}

// Smoke without a vehicle has a row for every video frame it is on, but it is one finding.
// `rows`: the detections with only the strongest of those rows left, in its place.
// `finding`: that row, on how many frames there was one, and the first and last time; null if there is none.
export function foldUnidentified(detections) {
  const lone = detections.filter((row) => row.vehicle_type === UNIDENTIFIED)
  if (!lone.length) return { rows: detections, finding: null }
  const row = strongestDetection(lone)
  const times = lone.map((r) => r.timestamp_seconds).filter(Number.isFinite)
  return {
    rows: detections.filter((r) => r.vehicle_type !== UNIDENTIFIED || r === row),
    finding: { row, frames: lone.length, from: times.length ? Math.min(...times) : null, to: times.length ? Math.max(...times) : null },
  }
}

// Position of the marked-up picture of a video frame, which has the frame's number in its name
// (".../frame_000075.jpg?signature"). Without one it is 0, the main picture.
export function pictureOfFrame(urls, frameNumber) {
  const position = urls.findIndex((url) => Number(/frame_(\d+)\.\w+(?:\?|$)/.exec(url)?.[1]) === frameNumber)
  return Math.max(0, position)
}
