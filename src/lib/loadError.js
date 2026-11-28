// Single source of truth for plain-language copy on failed requests, chosen
// by HTTP status. Status 0 (or missing) is a network failure; 5xx is a server
// fault; 401/403 means the session no longer has access. Forms
// (formErrors.friendlyFailureMessage) and "could not load" states
// (friendlyLoadError) both read from here so the wording never drifts.

export const NETWORK_ERROR_MESSAGE = "Can't reach the server. Check your connection and try again."
export const SERVER_ERROR_MESSAGE = 'Something went wrong on our side. Please try again in a moment.'
export const ACCESS_ERROR_MESSAGE = 'You no longer have access to this. Try signing in again.'

export function friendlyLoadError(status, fallback = 'Something went wrong. Please try again.') {
  const code = Number(status)
  if (!Number.isFinite(code) || code === 0) return NETWORK_ERROR_MESSAGE
  if (code >= 500) return SERVER_ERROR_MESSAGE
  if (code === 401 || code === 403) return ACCESS_ERROR_MESSAGE
  return fallback
}
