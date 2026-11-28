// Plain-language copy for "could not load" states, chosen by HTTP status.
// Status 0 (or missing) is a network failure; 5xx is a server fault.

export function friendlyLoadError(status, fallback = 'Something went wrong. Please try again.') {
  const code = Number(status)
  if (!Number.isFinite(code) || code === 0) return "Can't reach the server. Check your connection and try again."
  if (code >= 500) return 'Something went wrong on our side. Please try again in a moment.'
  if (code === 401 || code === 403) return 'You no longer have access to this. Try signing in again.'
  return fallback
}
