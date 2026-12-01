import { describe, it, expect } from 'vitest'
import {
  normalizeFormat, formatTokenError, numberFieldError, validateSettings,
  SUPPORTED_IMAGE_FORMATS,
} from '../settingsRules'

const ok = {
  allowed_image_formats: ['jpg', 'png'], allowed_video_formats: ['mp4'],
  max_upload_mb: 512, max_video_seconds: 300, frame_sample_rate: 5,
  confidence_threshold: 0.35, smoke_mask_threshold: 0.5,
  severity_low_max: 0.33, severity_moderate_max: 0.66,
  plate_confidence_threshold: 0.6,
}

describe('settingsRules', () => {
  it('normalizes format tokens', () => {
    expect(normalizeFormat('  .PNG ')).toBe('png')
    expect(normalizeFormat('..Jpg')).toBe('jpg')
  })

  it('rejects malformed and unsupported tokens', () => {
    expect(formatTokenError('j p g', SUPPORTED_IMAGE_FORMATS)).toMatch(/not a valid/)
    expect(formatTokenError('a/b', SUPPORTED_IMAGE_FORMATS)).toMatch(/not a valid/)
    expect(formatTokenError('toolongtoken', SUPPORTED_IMAGE_FORMATS)).toMatch(/not a valid/)
    expect(formatTokenError('xyz', SUPPORTED_IMAGE_FORMATS)).toMatch(/not supported/)
    expect(formatTokenError('webp', SUPPORTED_IMAGE_FORMATS)).toBe('')
  })

  it('checks number bounds, emptiness and integrality', () => {
    expect(numberFieldError('max_upload_mb', '')).toBe('Enter a value.')
    expect(numberFieldError('max_upload_mb', -5)).toMatch(/between 1 and 4096/)
    expect(numberFieldError('max_upload_mb', 5000)).toMatch(/between/)
    expect(numberFieldError('frame_sample_rate', 2.5)).toMatch(/whole number/)
    expect(numberFieldError('confidence_threshold', 0)).toMatch(/0.05 and 0.95/)
    expect(numberFieldError('confidence_threshold', 1)).toMatch(/0.05 and 0.95/)
    expect(numberFieldError('confidence_threshold', 0.95)).toBe('')
  })

  it('requires low < moderate and at least one format', () => {
    expect(validateSettings(ok)).toEqual({})
    expect(validateSettings({ ...ok, severity_low_max: 0.9, severity_moderate_max: 0.1 }).severity_low_max)
      .toMatch(/less than/)
    expect(validateSettings({ ...ok, allowed_image_formats: [] }).allowed_image_formats)
      .toMatch(/At least one/)
  })

  it('only reports fields in `keys`', () => {
    const bad = { ...ok, max_upload_mb: -1, frame_sample_rate: 0 }
    expect(Object.keys(validateSettings(bad, ['frame_sample_rate']))).toEqual(['frame_sample_rate'])
    expect(validateSettings(bad, [])).toEqual({})
  })

  it('bounds the plate confidence threshold to 0.30–0.99', () => {
    expect(numberFieldError('plate_confidence_threshold', 0.29)).toMatch(/0.3 and 0.99/)
    expect(numberFieldError('plate_confidence_threshold', 1)).toMatch(/0.3 and 0.99/)
    expect(numberFieldError('plate_confidence_threshold', 0.3)).toBe('')
    expect(numberFieldError('plate_confidence_threshold', 0.99)).toBe('')
    expect(validateSettings({ ...ok, plate_confidence_threshold: 0.1 }).plate_confidence_threshold).toBeTruthy()
  })
})
