// DRF's rate limiting raises a `Throttled` exception with `code: "throttled"`
// and HTTP 429, and renders it as a raw, framework-flavoured string — e.g.
// "Request was throttled. Expected available in 43 seconds." That is
// internal wording, not something to show a user. Detected structurally
// (the code / status the API envelope carries), never by matching that
// string, so it keeps working if the wait-time phrasing ever changes.
const DEFAULT_THROTTLE_MESSAGE = 'Too many attempts. Please wait about a minute and try again.'

const SERVER_ERROR_MESSAGE = 'Something went wrong on our side. Please try again.'
const NETWORK_ERROR_MESSAGE = "Can't reach the server. Check your connection."

// Fixed, friendly copy for failures the user can do nothing specific about:
// the server broke (5xx) or could not be reached. Never echo the raw detail.
export function friendlyFailureMessage(payload) {
  if (payload?.code === 'network_error') return NETWORK_ERROR_MESSAGE
  if (typeof payload?.status === 'number' && payload.status >= 500) return SERVER_ERROR_MESSAGE
  return null
}

export function isThrottled(payload) {
  return payload?.code === 'throttled' || payload?.status === 429
}

// DRF's throttle detail carries the wait: "... Expected available in 3447 seconds."
// (the same number as the Retry-After header). Returns seconds or null.
export function throttleSeconds(payload) {
  const m = /available in (\d+) seconds?/i.exec(payload?.detail || '')
  return m ? Number(m[1]) : null
}

// "about a minute" / "about 55 minutes" / "about 2 hours" for a wait in seconds.
export function formatWait(seconds) {
  if (seconds <= 90) return 'about a minute'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `about ${minutes} minutes`
  const hours = Math.round(seconds / 3600)
  return hours <= 1 ? 'about an hour' : `about ${hours} hours`
}

// Friendly throttle message with an accurate wait (hourly limits are not "a minute").
export function throttleMessage(lead, payload) {
  const seconds = throttleSeconds(payload)
  const wait = seconds == null ? 'a little while' : formatWait(seconds)
  return `${lead} Please wait ${wait} and try again.`
}

// Splits a rejected-thunk payload ({ detail, code, status, errors }) into
// field-level errors that match a form's known field names and a leftover
// inline message for anything the form doesn't render a dedicated slot for.
export function splitServerErrors(payload, knownFields = [], throttleMessage = DEFAULT_THROTTLE_MESSAGE) {
  if (isThrottled(payload)) {
    return { fieldErrors: {}, inlineError: throttleMessage }
  }

  const friendly = friendlyFailureMessage(payload)
  if (friendly) {
    return { fieldErrors: {}, inlineError: friendly }
  }

  const errors = payload?.errors || {}
  const fieldErrors = {}
  const leftoverMessages = []

  for (const [field, message] of Object.entries(errors)) {
    if (knownFields.includes(field)) {
      fieldErrors[field] = message
    } else {
      leftoverMessages.push(message)
    }
  }

  let inlineError = ''
  if (leftoverMessages.length) {
    inlineError = leftoverMessages.join(' ')
  } else if (Object.keys(fieldErrors).length === 0) {
    inlineError = payload?.detail || 'Something went wrong.'
  }

  return { fieldErrors, inlineError }
}
