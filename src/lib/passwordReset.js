import { apiPost, ApiError } from './api'

const INVALID_TOKEN_CODES = ['invalid_reset_token', 'invalid_token']

// True when a rejected reset payload ({ code, errors }) means the link itself
// is unusable (unknown, expired or already used), as opposed to a bad password.
export function isInvalidTokenPayload(payload) {
  return INVALID_TOKEN_CODES.includes(payload?.code) || !!payload?.errors?.token
}

// Pre-checks a reset token without consuming it.
// Resolves 'valid' | 'invalid' | 'unknown'. 'unknown' covers a network error,
// a 404 from a backend that predates the endpoint, a throttle or a 5xx: the
// caller should then fall back to showing the form and let the submit decide.
export async function validateResetToken(token) {
  try {
    await apiPost('/api/password-reset/validate', { token }, { auth: false })
    return 'valid'
  } catch (err) {
    if (err instanceof ApiError && err.status === 400) return 'invalid'
    return 'unknown'
  }
}
