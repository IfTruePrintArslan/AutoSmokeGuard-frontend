import { describe, it, expect } from 'vitest'
import { formatCount, formatCompactCount, formatCountFit } from '../format'
import { friendlyLoadError } from '../loadError'

describe('formatCount', () => {
  it('adds thousands separators', () => {
    expect(formatCount(1234567)).toBe(new Intl.NumberFormat().format(1234567))
    expect(formatCount(1234567)).toMatch(/1\D234\D567/)
    expect(formatCount(98765)).toMatch(/98\D765/)
  })
  it('gives a dash for missing or malformed values', () => {
    expect(formatCount(undefined)).toBe('—')
    expect(formatCount(null)).toBe('—')
    expect(formatCount(NaN)).toBe('—')
    expect(formatCount('12')).toBe('—')
  })
  it('compacts big numbers only from the threshold', () => {
    expect(formatCompactCount(1200001)).toMatch(/1\.2/)
    expect(formatCountFit(99999)).toBe(formatCount(99999))
    expect(formatCountFit(1234000).length).toBeLessThanOrEqual(5)
  })
})

describe('friendlyLoadError', () => {
  it('maps network, 5xx and access errors', () => {
    expect(friendlyLoadError(0)).toMatch(/Can't reach the server/)
    expect(friendlyLoadError(undefined)).toMatch(/Can't reach the server/)
    expect(friendlyLoadError(503)).toMatch(/on our side/)
    expect(friendlyLoadError(403)).toMatch(/access/)
    expect(friendlyLoadError(404, 'Nope')).toBe('Nope')
  })
})
