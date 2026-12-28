import { describe, it, expect } from 'vitest'
import { foldUnidentified, pictureOfFrame, strongestDetection, vehicleTypeLabel } from '../vehicles'

const row = (vehicle_type, frame_number, intensity = null) => ({
  vehicle_type, frame_number, timestamp_seconds: frame_number / 15, smoke: intensity === null ? null : { intensity },
})

describe('vehicleTypeLabel', () => {
  it('prefers the label of the server and falls back to the type', () => {
    expect(vehicleTypeLabel({ vehicle_type: 'unidentified', vehicle_type_label: 'Vehicle not identified' })).toBe('Vehicle not identified')
    expect(vehicleTypeLabel({ vehicle_type: 'truck' })).toBe('Truck')
    expect(vehicleTypeLabel({ vehicle_type: 'truck', vehicle_type_label: '' })).toBe('Truck')
    for (const broken of [undefined, null, {}, { vehicle_type: 7 }]) expect(vehicleTypeLabel(broken)).toBe('Vehicle')
  })
})

describe('strongestDetection', () => {
  it('takes the highest score, of equal ones the first, and one without smoke only if there is no other', () => {
    const rows = [row('car', 0), row('car', 5, 0.6), row('car', 10, 0.8), row('car', 15, 0.8)]
    expect(strongestDetection(rows)).toBe(rows[2])
    expect(strongestDetection(rows.slice(0, 1))).toBe(rows[0])
    expect(strongestDetection([])).toBeNull()
  })
})

describe('foldUnidentified', () => {
  it('leaves the strongest row of smoke without a vehicle and sums the rest up', () => {
    const rows = [row('unidentified', 15, 0.5), row('car', 30), row('unidentified', 30, 0.76), row('unidentified', 60, 0.7), row('bus', 75)]
    expect(foldUnidentified(rows)).toEqual({
      rows: [rows[1], rows[2], rows[4]],
      finding: { row: rows[2], frames: 3, from: 1, to: 4 },
    })
  })

  it('leaves everything as it is without any, and copes with missing times', () => {
    const rows = [row('car', 30, 0.5)]
    expect(foldUnidentified(rows)).toEqual({ rows, finding: null })
    const still = { ...row('unidentified', 0, 0.5), timestamp_seconds: null }
    expect(foldUnidentified([still]).finding).toEqual({ row: still, frames: 1, from: null, to: null })
  })
})

describe('pictureOfFrame', () => {
  it('finds the picture by the frame number in its name, else the main one', () => {
    const urls = ['/media/a1/frames/frame_000120.jpg?sig=12', '/media/a1/frames/frame_000012.jpg?sig=frame_000005.jpg', '/media/a1/frames/frame_000005.jpg']
    expect(pictureOfFrame(urls, 5)).toBe(2)
    expect(pictureOfFrame(urls, 120)).toBe(0)
    expect(pictureOfFrame(urls, 12)).toBe(1)
    expect(pictureOfFrame(urls, 7)).toBe(0)
    expect(pictureOfFrame([], 7)).toBe(0)
  })
})
