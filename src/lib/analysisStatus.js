// Metrics are only meaningful for finished runs; failed/in-flight rows carry
// placeholder zeros that would read as real results. Rows without a status
// (older payloads) are treated as finished.
export const isFinished = (row) => !row.status || row.status === 'done'

// Backend `stage` values (analysis/worker.py and mlcore/pipeline.py) -> plain
// labels. One map, used by the list, the detail page and the dashboard.
const STAGE_LABELS = {
  queued: 'Waiting for a worker',
  starting: 'Starting',
  loading: 'Loading model',
  detecting: 'Detecting vehicles',
  segmenting: 'Segmenting smoke',
  aggregating: 'Scoring severity',
  'reading plates': 'Reading number plates',
  'writing artifacts': 'Generating report',
  done: 'Done',
  failed: 'Failed',
  cancelling: 'Cancelling',
  cancelled: 'Cancelled',
}

export function stageLabel(stage, fallback = 'Processing') {
  if (!stage) return fallback
  const key = String(stage).trim().toLowerCase()
  return STAGE_LABELS[key] || fallback
}

// Pipeline steps shown on the running view, mapped from the real stages.
export const PIPELINE_STEPS = [
  'Queued',
  'Detecting vehicles',
  'Segmenting smoke',
  'Scoring severity',
  'Generating report',
]

const STAGE_STEP = {
  queued: 0,
  starting: 1,
  loading: 1,
  detecting: 1,
  segmenting: 2,
  aggregating: 3,
  'reading plates': 3,
  'writing artifacts': 4,
}

// Index of the step currently in progress (earlier steps are done).
export function pipelineStepIndex(status, stage) {
  if (status === 'queued' || status === 'pending') return 0
  const key = String(stage || '').trim().toLowerCase()
  return key in STAGE_STEP ? STAGE_STEP[key] : 1
}

const FAILURE_REASONS = [
  [/memory|\boom\b|cuda/i, 'The server ran out of memory. Try a shorter clip or a smaller image.'],
  [/restart|interrupt/i, 'The analysis was interrupted when the server restarted. Run it again.'],
  [/decode|open|corrupt|unreadable|re-upload|no longer available|could not be read/i, 'The file could not be read. It may be damaged. Try uploading it again.'],
]

// Never show a raw backend/exception message as the headline. Returns a
// friendly summary, an optional reason when the message is recognisable, and
// the raw text for a "Technical details" disclosure.
export function describeFailure(raw) {
  const technical = typeof raw === 'string' ? raw.trim() : ''
  const hit = technical ? FAILURE_REASONS.find(([re]) => re.test(technical)) : null
  return {
    summary: "The analysis couldn't finish.",
    reason: hit ? hit[1] : 'Run it again, or contact an admin if it keeps failing.',
    technical,
  }
}

export const LOAD_ERROR_MESSAGE =
  "We couldn't load this analysis. Check your connection and try again."
