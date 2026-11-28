import { describe, it, expect } from 'vitest'
import { isThrottled, splitServerErrors, throttleMessage, formatWait } from '../formErrors'

describe('isThrottled', () => {
  it('is true for DRF\'s throttled code', () => {
    expect(isThrottled({ code: 'throttled', detail: 'Request was throttled. Expected available in 43 seconds.' })).toBe(true)
  })

  it('is true for a bare HTTP 429 status even without the code', () => {
    expect(isThrottled({ status: 429, detail: 'Request was throttled. Expected available in 12 seconds.' })).toBe(true)
  })

  it('is false for any other error', () => {
    expect(isThrottled({ code: 'invalid_credentials', status: 401, detail: 'Invalid credentials.' })).toBe(false)
    expect(isThrottled(null)).toBe(false)
    expect(isThrottled(undefined)).toBe(false)
  })
})

describe('splitServerErrors — throttled requests', () => {
  const rawThrottlePayload = {
    detail: 'Request was throttled. Expected available in 43 seconds.',
    code: 'throttled',
    errors: {},
  }

  it('never surfaces DRF\'s raw wording — detected structurally, not by string-matching', () => {
    const { inlineError, fieldErrors } = splitServerErrors(rawThrottlePayload, ['email', 'password'])

    expect(inlineError).not.toMatch(/Expected available in/i)
    expect(inlineError).not.toMatch(/throttled/i)
    expect(fieldErrors).toEqual({})
  })

  it('falls back to the shared default message when no override is given', () => {
    const { inlineError } = splitServerErrors(rawThrottlePayload, ['email', 'password'])
    expect(inlineError).toBe('Too many attempts. Please wait about a minute and try again.')
  })

  it('uses a caller-supplied contextual message (e.g. login) when given one', () => {
    const { inlineError } = splitServerErrors(
      rawThrottlePayload,
      ['email', 'password'],
      'Too many sign-in attempts. Please wait about a minute and try again.'
    )
    expect(inlineError).toBe('Too many sign-in attempts. Please wait about a minute and try again.')
  })

  it('still detects throttling purely from a 429 status, with no `code` present', () => {
    const { inlineError } = splitServerErrors(
      { detail: 'Request was throttled. Expected available in 5 seconds.', status: 429 },
      ['email']
    )
    expect(inlineError).toBe('Too many attempts. Please wait about a minute and try again.')
  })

  it('does not apply throttle handling to an ordinary rejection', () => {
    // `errors` here is already flattened to { field: message }, matching
    // what `ApiError.fieldErrors` (see lib/api.js) hands to this function
    // in real usage — not DRF's raw { field: [messages] } shape.
    const { inlineError, fieldErrors } = splitServerErrors(
      { detail: 'Invalid credentials.', code: 'invalid_credentials', errors: { password: 'Incorrect password.' } },
      ['email', 'password']
    )
    expect(fieldErrors.password).toBe('Incorrect password.')
    expect(inlineError).toBe('')
  })

  it('phrases an hourly throttle accurately from the detail seconds', () => {
    const payload = { status: 429, code: 'throttled', detail: 'Request was throttled. Expected available in 3300 seconds.' }
    expect(throttleMessage('Too many sign-up attempts.', payload)).toBe(
      'Too many sign-up attempts. Please wait about 55 minutes and try again.'
    )
    const { inlineError } = splitServerErrors(payload, [], throttleMessage('Too many sign-up attempts.', payload))
    expect(inlineError).toMatch(/about 55 minutes/)
  })

  it('formatWait covers seconds, minutes and hours; missing seconds falls back', () => {
    expect(formatWait(43)).toBe('about a minute')
    expect(formatWait(7200)).toBe('about 2 hours')
    expect(throttleMessage('Too many.', { status: 429, detail: 'Slow down' })).toBe(
      'Too many. Please wait a little while and try again.'
    )
  })
})

describe('splitServerErrors — friendly failures', () => {
  it('replaces a raw 5xx detail with fixed copy', () => {
    expect(splitServerErrors({ status: 500, detail: 'boom' }, ['email']).inlineError)
      .toBe('Something went wrong on our side. Please try again in a moment.')
  })
  it('replaces a network failure with fixed copy', () => {
    expect(splitServerErrors({ status: 0, code: 'network_error', detail: 'x' }, []).inlineError)
      .toBe("Can't reach the server. Check your connection and try again.")
  })
  it('keeps specific 4xx messages', () => {
    expect(splitServerErrors({ status: 401, detail: 'Invalid credentials.' }, []).inlineError)
      .toBe('Invalid credentials.')
  })
})
