import { describe, it, expect } from 'vitest'
import { formatCount, formatCompactCount, formatCountFit, formatDateTime, formatDate, formatConfidence } from '../format'
import { friendlyFailureMessage } from '../formErrors'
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

describe('date and confidence formatting', () => {
  it('formats one absolute local shape', () => {
    const local = new Date(2026, 10, 28, 14, 5).toISOString()
    expect(formatDateTime(local)).toBe('Nov 28, 2026, 14:05')
    expect(formatDate(local)).toBe('Nov 28, 2026')
  })
  it('uses 24h time at midnight and the fallback for bad input', () => {
    expect(formatDateTime(new Date(2026, 0, 2, 0, 7).toISOString())).toBe('Jan 2, 2026, 00:07')
    expect(formatDateTime(null)).toBe('—')
    expect(formatDateTime('nope', '')).toBe('')
  })
  it('shows confidence with 2 decimals', () => {
    expect(formatConfidence(0.9)).toBe('0.90')
    expect(formatConfidence(undefined)).toBe('—')
  })
})

describe('one source for friendly error copy', () => {
  it('forms and load states share wording for network and 5xx', () => {
    expect(friendlyFailureMessage({ code: 'network_error' })).toBe(friendlyLoadError(0))
    expect(friendlyFailureMessage({ status: 502 })).toBe(friendlyLoadError(502))
  })
})
