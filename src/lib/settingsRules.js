// Client-side mirror of the backend's system-settings rules.
//
// Source of truth: backend `system_config/rules.py` (the Django admin, the
// PATCH /api/settings serializer and the analysis clamps all import from it).
// Keep the numbers below in sync with that module; the server stays
// authoritative and re-validates every save.

export const RULES = {
  max_upload_mb: { min: 1, max: 4096, integer: true, label: 'Max upload size' },
  max_video_seconds: { min: 1, max: 3600, integer: true, label: 'Max video duration' },
  frame_sample_rate: { min: 1, max: 60, integer: true, label: 'Frame sample rate' },
  // Analyses clamp confidence / mask thresholds to 0.05–0.95, so that is what
  // may be saved.
  confidence_threshold: { min: 0.05, max: 0.95, label: 'Confidence threshold' },
  smoke_mask_threshold: { min: 0.05, max: 0.95, label: 'Smoke mask threshold' },
  // Mirrors PLATE_CONFIDENCE_MIN / MAX in the backend rules module.
  plate_confidence_threshold: { min: 0.3, max: 0.99, label: 'Plate confidence threshold' },
  severity_low_max: { min: 0, max: 1, label: 'Severity: low max' },
  severity_moderate_max: { min: 0, max: 1, label: 'Severity: moderate max' },
}

// What the uploader can actually decode (backend common.validators).
export const SUPPORTED_IMAGE_FORMATS = ['jpg', 'jpeg', 'png', 'bmp', 'webp']
export const SUPPORTED_VIDEO_FORMATS = ['mp4', 'mov', 'avi', 'mkv', 'webm']

export const FORMAT_FIELDS = {
  allowed_image_formats: { whitelist: SUPPORTED_IMAGE_FORMATS, label: 'image' },
  allowed_video_formats: { whitelist: SUPPORTED_VIDEO_FORMATS, label: 'video' },
}

const FORMAT_TOKEN_RE = /^[a-z0-9]{2,5}$/

// "  .PNG " -> "png"
export function normalizeFormat(raw) {
  return String(raw ?? '').trim().replace(/^\.+/, '').toLowerCase()
}

// Returns an error string for a (normalized) format token, or '' when valid.
export function formatTokenError(token, whitelist) {
  if (!FORMAT_TOKEN_RE.test(token)) {
    return `"${token}" is not a valid format. Use letters and digits only (2 to 5 characters, no spaces, dots or slashes).`
  }
  if (whitelist && !whitelist.includes(token)) {
    return `"${token}" is not supported. Supported: ${whitelist.join(', ')}.`
  }
  return ''
}

export function numberFieldError(key, value) {
  const rule = RULES[key]
  if (!rule) return ''
  if (value === '' || value === null || value === undefined) return 'Enter a value.'
  const n = Number(value)
  if (!Number.isFinite(n)) return 'Enter a number.'
  if (rule.integer && !Number.isInteger(n)) return 'Must be a whole number.'
  if (n < rule.min || n > rule.max) return `Must be between ${rule.min} and ${rule.max}.`
  return ''
}

// Validate `form`, reporting only fields in `keys` (the ones the admin
// changed) so a legacy out-of-range value the admin never touched does not
// block saving something else. Returns { field: message }.
export function validateSettings(form, keys = null) {
  const errors = {}
  if (!form) return errors
  const want = (k) => keys === null || keys.includes(k)

  for (const key of Object.keys(RULES)) {
    if (!want(key)) continue
    const msg = numberFieldError(key, form[key])
    if (msg) errors[key] = msg
  }

  for (const [key, { whitelist }] of Object.entries(FORMAT_FIELDS)) {
    if (!want(key)) continue
    const list = form[key] || []
    if (list.length === 0) {
      errors[key] = 'At least one format is required.'
      continue
    }
    const bad = list.find((t) => formatTokenError(t, whitelist))
    if (bad) errors[key] = formatTokenError(bad, whitelist)
  }

  if (want('severity_low_max') || want('severity_moderate_max')) {
    const low = Number(form.severity_low_max)
    const mod = Number(form.severity_moderate_max)
    if (
      !errors.severity_low_max && !errors.severity_moderate_max &&
      Number.isFinite(low) && Number.isFinite(mod) && low >= mod
    ) {
      errors.severity_low_max = 'Low threshold must be less than the moderate threshold.'
    }
  }
  return errors
}
