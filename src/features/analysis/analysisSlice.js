import { createSlice, createAsyncThunk, createSelector } from '@reduxjs/toolkit'
import { apiGet, apiPost, apiPatch, apiDelete, ApiError } from '../../lib/api'

// Status vocabulary: 'pending' | 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
// (API_CONTRACT.md). Only the last three are terminal. Exported so every
// consumer shares one definition instead of re-declaring the set per file.
export const TERMINAL_STATUSES = Object.freeze(['done', 'failed', 'cancelled'])
const TERMINAL = new Set(TERMINAL_STATUSES)

export function isTerminalStatus(status) {
  return TERMINAL.has(status)
}

// How many *consecutive* transport failures a job may accumulate before the
// UI is allowed to tell the user anything is wrong. A single dropped poll is
// a Wi-Fi hiccup, a 429 from the `user` throttle or a 502 mid-deploy — none
// of those say anything about the analysis itself.
export const POLL_FAILURE_THRESHOLD = 3

const initialState = {
  // `frameSampling` / `sensitivity` / `autoPdf` are USER OVERRIDES: `null`
  // means "untouched — follow the admin's system settings", and the field is
  // then omitted from POST /api/analyze so the server applies its own values.
  // (No `model`: there is no model picker; the server uses its default.)
  settings: {
    frameSampling: null,
    sensitivity: null,
    autoPdf: null,
  },
  // Most recently started/polled StatusObj — drives the "just started" UX
  // right after Upload -> Start analysis without waiting on a fetch round-trip.
  current: null,
  // Full AnalysisDetail objects, keyed by analysis_id.
  // `notFound` is true only when the last detail fetch was a 404 (unknown,
  // deleted, or not-owned analysis), so the page can say so instead of showing
  // a generic error with a Retry button.
  detail: { byId: {}, status: 'idle', error: null, notFound: false },
  // Live StatusObj snapshots keyed by job_id — powers the dashboard
  // processing queue and the /analysis index's "in progress" list.
  //
  // Entries are pruned when the job reaches a terminal state, when its full
  // detail lands terminal, and when it is deleted, so a finished or removed
  // job can never keep a "N running" badge alive for the rest of the session.
  polling: {},
  // Transport-level poll failures, keyed by job_id:
  //   { consecutive: number, detail: string, code: string|null }
  // Deliberately SEPARATE from `polling`: a request that failed to reach the
  // server says nothing about the pipeline, so it must never be written into
  // the job's `status` where it would be indistinguishable from a real
  // `status: 'failed'` and would tear down polling forever.
  pollErrors: {},
}

function extractRejection(err) {
  if (err instanceof ApiError) {
    return {
      status: err.status,
      detail: err.detail,
      code: err.code,
      errors: err.fieldErrors,
      // 409 analysis_in_progress names the run already in flight.
      analysis_id: err.body?.analysis_id ?? null,
      // 409 analysis_already_finished names the status the run ended in.
      run_status: err.body?.status ?? null,
    }
  }
  return { status: 0, detail: err?.message || 'Something went wrong.', code: null, errors: {} }
}

// Drops every terminal job from `polling` (and its error bookkeeping).
// `exceptId` keeps the job that was *just* polled, so a detail view still
// observes its own queued -> done transition before the entry disappears.
function pruneTerminal(state, exceptId) {
  for (const id of Object.keys(state.polling)) {
    if (id === exceptId) continue
    if (isTerminalStatus(state.polling[id]?.status)) {
      delete state.polling[id]
      delete state.pollErrors[id]
    }
  }
}

function forgetJob(state, id) {
  if (id === undefined || id === null) return
  delete state.polling[id]
  delete state.pollErrors[id]
}

// UI `frameSampling` value ('every<N>') -> API `frame_sample_rate` (analyze
// every Nth frame).
export function frameSamplingToRate(value) {
  const m = /^every(\d+)$/.exec(value ?? '')
  return m ? Number(m[1]) : null
}
export const rateToFrameSampling = (rate) => `every${rate}`

// Slider position <-> server `smoke_mask_threshold` (0.25 + s/100 * 0.50, the
// same line services.py applies to an overridden `sensitivity`).
export function maskThresholdToSensitivity(mask) {
  const n = Number(mask)
  if (!Number.isFinite(n)) return null
  return Math.min(100, Math.max(0, Math.round(((n - 0.25) / 0.5) * 100)))
}

// What the panel shows: the user's override, else the system default, else
// (system settings not loaded) the historical fallback.
export function resolveDisplaySettings(settings, system) {
  const sysSensitivity = maskThresholdToSensitivity(system?.smoke_mask_threshold)
  const sysRate = Number(system?.frame_sample_rate)
  return {
    sensitivity: settings.sensitivity ?? sysSensitivity ?? 68,
    frameSampling:
      settings.frameSampling ?? (Number.isFinite(sysRate) && sysRate > 0 ? rateToFrameSampling(sysRate) : 'every5'),
    autoPdf: settings.autoPdf ?? (typeof system?.auto_generate_pdf === 'boolean' ? system.auto_generate_pdf : true),
    defaults: { sensitivity: sysSensitivity, frameSampling: Number.isFinite(sysRate) && sysRate > 0 ? rateToFrameSampling(sysRate) : null, autoPdf: typeof system?.auto_generate_pdf === 'boolean' ? system.auto_generate_pdf : null },
  }
}

// Ends of the confidence band the slider drives. The API itself is unbounded
// at the boundary and the server clamps to [0.05, 0.95]; this narrower band
// is a product decision about what the slider is allowed to ask for, not a
// documented contract range.
export const CONFIDENCE_MIN = 0.15
export const CONFIDENCE_MAX = 0.75

// Pure mapper: UI settings -> the contract's POST /api/analyze `settings` shape.
//
// `sensitivity` is a STRICTNESS dial, matching the track's Low | Balanced |
// Strict labelling left-to-right: turning it up must make the run *harder*
// to trip, never easier. It therefore maps LINEARLY and ASCENDING onto
// `confidence_threshold`:
//   sensitivity=0   -> confidence_threshold=0.15 (loosest, most false positives)
//   sensitivity=100 -> confidence_threshold=0.75 (strictest, highest bar)
// The server derives `smoke_mask_threshold` from the raw `sensitivity` it is
// sent and must use the same direction (0 -> 0.25 .. 100 -> 0.75 ascending);
// the contract has no client-settable field for it, so it is not sent here.
export function toApiSettings(settings) {
  // Only fields the user actually changed (non-null) are sent; everything
  // else is left for the server to take from the admin's system settings.
  const out = {}
  if (settings.sensitivity != null) {
    const clampedSensitivity = Math.min(100, Math.max(0, settings.sensitivity))
    out.confidence_threshold = Number(
      (CONFIDENCE_MIN + (clampedSensitivity / 100) * (CONFIDENCE_MAX - CONFIDENCE_MIN)).toFixed(2)
    )
    out.sensitivity = clampedSensitivity
  }
  const rate = frameSamplingToRate(settings.frameSampling)
  if (rate != null) out.frame_sample_rate = rate
  if (settings.autoPdf != null) out.auto_generate_pdf = !!settings.autoPdf
  return out
}

export const startAnalysis = createAsyncThunk(
  'analysis/startAnalysis',
  async ({ media_id, settings }, { rejectWithValue }) => {
    try {
      const body = { media_id }
      if (settings) {
        const overrides = toApiSettings(settings)
        if (Object.keys(overrides).length > 0) body.settings = overrides
      }
      return await apiPost('/api/analyze', body)
    } catch (err) {
      return rejectWithValue(extractRejection(err))
    }
  }
)

// `job_id` and `analysis_id` are always equal (there is no separate Job
// table server-side — see API_CONTRACT.md, "Analysis" section) and either
// may be passed to GET /api/status/{...}. Callers dispatch this with an
// `analysis_id` in every case, including a cold page load with no job_id
// known from an in-SPA startAnalysis call, so the response's `stage` is
// always available.
export const pollStatus = createAsyncThunk(
  'analysis/pollStatus',
  async (job_id, { rejectWithValue }) => {
    try {
      return await apiGet(`/api/status/${job_id}`)
    } catch (err) {
      return rejectWithValue({ job_id, ...extractRejection(err) })
    }
  }
)

// Reconciles the tracked set with the server's own view of recent analyses,
// so jobs started in another tab / via the API / before a reload (which
// never passed through startAnalysis) still show as "in progress" and count
// towards the sidebar's "N running" badge. Uses its own request rather than
// the shared `history` slice so it never disturbs History's filters/paging.
export const SYNC_PAGE_SIZE = 50
export const syncActiveJobs = createAsyncThunk(
  'analysis/syncActiveJobs',
  async (_arg, { rejectWithValue }) => {
    try {
      const res = await apiGet(`/api/history?page=1&page_size=${SYNC_PAGE_SIZE}&ordering=-created_at`)
      return Array.isArray(res?.results) ? res.results : []
    } catch (err) {
      return rejectWithValue(extractRejection(err))
    }
  }
)

export const fetchAnalysis = createAsyncThunk(
  'analysis/fetchAnalysis',
  async (analysis_id, { rejectWithValue }) => {
    try {
      return await apiGet(`/api/analysis/${analysis_id}`)
    } catch (err) {
      return rejectWithValue(extractRejection(err))
    }
  }
)

export const generateReport = createAsyncThunk(
  'analysis/generateReport',
  async (analysis_id, { rejectWithValue }) => {
    try {
      const report = await apiPost(`/api/analysis/${analysis_id}/report`, {})
      return { analysis_id, report }
    } catch (err) {
      return rejectWithValue(extractRejection(err))
    }
  }
)

// An officer's correction of one vehicle's plate. An empty `plateText`
// reverts to the automatic reading. Resolves with the updated
// identified-vehicle object; a 400 rejects with `errors.plate_text`.
export const patchPlate = createAsyncThunk(
  'analysis/patchPlate',
  async ({ analysisId, id, plateText }, { rejectWithValue }) => {
    try {
      return await apiPatch(`/api/analysis/${analysisId}/identified-vehicles/${id}/plate`, { plate_text: plateText })
    } catch (err) {
      return rejectWithValue(extractRejection(err))
    }
  }
)

export const deleteAnalysis = createAsyncThunk(
  'analysis/deleteAnalysis',
  async (analysis_id, { rejectWithValue }) => {
    try {
      await apiDelete(`/api/analysis/${analysis_id}`)
      return analysis_id
    } catch (err) {
      return rejectWithValue(extractRejection(err))
    }
  }
)

// Asks the server to stop an unfinished run. The answer is a StatusObj (the
// next poll's answer), so the reducer stores it as-is. If the run finished
// first (409 analysis_already_finished) the caller gets the rejection and the
// thunk re-reads the real status so the view settles on done/failed.
export const cancelAnalysis = createAsyncThunk(
  'analysis/cancelAnalysis',
  async (analysis_id, { rejectWithValue, dispatch }) => {
    try {
      return await apiPost(`/api/analysis/${analysis_id}/cancel`, {})
    } catch (err) {
      const rejection = extractRejection(err)
      if (rejection.code === 'analysis_already_finished') {
        dispatch(pollStatus(analysis_id))
        dispatch(fetchAnalysis(analysis_id))
      }
      return rejectWithValue({ analysis_id, ...rejection })
    }
  }
)

const analysisSlice = createSlice({
  name: 'analysis',
  initialState,
  reducers: {
    setSetting(state, action) {
      const { key, value } = action.payload
      state.settings[key] = value
    },
    // Back to "follow the system defaults": drops every override.
    resetSettings(state) {
      state.settings.frameSampling = null
      state.settings.sensitivity = null
      state.settings.autoPdf = null
    },
    clearCurrent(state) {
      state.current = null
    },
    // Stop tracking one job entirely (payload: job_id).
    clearPolling(state, action) {
      forgetJob(state, action.payload)
      if (state.current?.job_id === action.payload) state.current = null
    },
    // Sweep every finished job out of the tracked set.
    prunePolling(state) {
      pruneTerminal(state)
    },
    // Dismiss the "connection problem" state for one job so its Retry button
    // resumes from a clean slate (payload: job_id).
    clearPollError(state, action) {
      delete state.pollErrors[action.payload]
    },
  },
  extraReducers: (builder) => {
    builder
      // startAnalysis
      .addCase(startAnalysis.fulfilled, (state, action) => {
        state.current = action.payload
        state.polling[action.payload.job_id] = action.payload
        delete state.pollErrors[action.payload.job_id]
      })

      // syncActiveJobs: promote server-side queued/running/pending rows into
      // `polling`; retire tracked entries the server says already finished.
      .addCase(syncActiveJobs.fulfilled, (state, action) => {
        for (const row of Array.isArray(action.payload) ? action.payload : []) {
          if (!row || typeof row !== 'object') continue
          const id = row?.analysis_id ?? row?.job_id
          if (!id) continue
          const filename = row.media?.filename
          const existing = state.polling[id]
          if (isTerminalStatus(row.status)) {
            if (existing && !isTerminalStatus(existing.status)) forgetJob(state, id)
            continue
          }
          if (existing) {
            if (filename && !existing.filename) existing.filename = filename
            continue
          }
          state.polling[id] = {
            job_id: id,
            analysis_id: id,
            status: row.status,
            progress: row.progress ?? 0,
            stage: row.stage || '',
            filename,
          }
        }
      })

      // pollStatus
      .addCase(pollStatus.fulfilled, (state, action) => {
        // StatusObj always carries job_id; fall back to the id that was
        // polled so a partial payload can never create a `polling[undefined]`
        // entry that no consumer can address.
        const job_id = action.payload?.job_id ?? action.payload?.analysis_id ?? action.meta.arg
        if (job_id === undefined || job_id === null) return
        // StatusObj has no filename; carry it over from the promoted entry.
        const prevFilename = state.polling[job_id]?.filename
        state.polling[job_id] =
          prevFilename && !action.payload.filename
            ? { ...action.payload, filename: prevFilename }
            : action.payload
        // A successful round-trip clears the transport-error bookkeeping:
        // the counter only ever means "consecutive failures".
        delete state.pollErrors[job_id]
        // Opportunistic GC of everything that already finished. The job just
        // polled is exempt so its own terminal transition stays observable
        // to the view that is watching it.
        pruneTerminal(state, String(job_id))
        if (state.current?.job_id === job_id) {
          state.current = action.payload
        }
      })
      // cancelAnalysis: the response is a StatusObj, same as a poll.
      .addCase(cancelAnalysis.fulfilled, (state, action) => {
        const job_id = action.payload?.job_id ?? action.payload?.analysis_id ?? action.meta.arg
        if (job_id === undefined || job_id === null) return
        const prevFilename = state.polling[job_id]?.filename
        state.polling[job_id] =
          prevFilename && !action.payload.filename
            ? { ...action.payload, filename: prevFilename }
            : action.payload
        delete state.pollErrors[job_id]
        pruneTerminal(state, String(job_id))
        if (state.current?.job_id === job_id) {
          state.current = action.payload
        }
      })
      .addCase(pollStatus.rejected, (state, action) => {
        const job_id = action.payload?.job_id ?? action.meta.arg
        if (job_id === undefined || job_id === null) return
        // A transport failure MUST NOT synthesise a terminal status — doing
        // so is indistinguishable from a real pipeline failure and would
        // permanently kill a healthy analysis on a single dropped request.
        // The last known good StatusObj in `polling` is left exactly as it
        // was; only the separate failure counter moves, and the UI is
        // expected to stay in a recoverable "connection problem" state once
        // it crosses POLL_FAILURE_THRESHOLD.
        const prev = state.pollErrors[job_id]
        state.pollErrors[job_id] = {
          consecutive: (prev?.consecutive || 0) + 1,
          detail: action.payload?.detail || 'Failed to fetch status.',
          code: action.payload?.code ?? null,
          status: action.payload?.status ?? 0,
        }
      })

      // fetchAnalysis
      .addCase(fetchAnalysis.pending, (state) => {
        state.detail.status = 'pending'
        state.detail.error = null
        state.detail.notFound = false
      })
      .addCase(fetchAnalysis.fulfilled, (state, action) => {
        // A body without an analysis id (null, array, wrong shape) is a
        // contract violation: surface a load error instead of storing junk.
        if (!action.payload || typeof action.payload !== 'object' || Array.isArray(action.payload) || !action.payload.analysis_id) {
          state.detail.status = 'rejected'
          state.detail.error = 'Unexpected response while loading this analysis.'
          state.detail.notFound = false
          return
        }
        state.detail.status = 'fulfilled'
        state.detail.byId[action.payload.analysis_id] = action.payload
        // The authoritative detail supersedes the live snapshot: once it
        // comes back terminal there is nothing left to poll, so the job stops
        // being tracked (this is what retires a `queued` entry left behind by
        // a startAnalysis whose job finished while nobody was watching).
        if (isTerminalStatus(action.payload.status)) {
          forgetJob(state, action.payload.analysis_id)
        }
      })
      .addCase(fetchAnalysis.rejected, (state, action) => {
        state.detail.status = 'rejected'
        state.detail.error = action.payload?.detail || 'Failed to load analysis.'
        state.detail.notFound = action.payload?.status === 404
      })

      // generateReport
      .addCase(generateReport.fulfilled, (state, action) => {
        const { analysis_id, report } = action.payload
        if (state.detail.byId[analysis_id]) {
          state.detail.byId[analysis_id].report = {
            report_id: report.report_id,
            generated_at: report.generated_at,
          }
          // A fresh render reflects every correction made so far.
          state.detail.byId[analysis_id].report_stale = false
        }
      })

      // patchPlate: swap in the updated vehicle. The server marks an existing
      // PDF stale on any correction; mirror that so the banner shows at once.
      .addCase(patchPlate.fulfilled, (state, action) => {
        const detail = state.detail.byId[action.meta.arg.analysisId]
        const updated = action.payload
        if (!detail || !updated || typeof updated !== 'object') return
        const list = Array.isArray(detail.identified_vehicles) ? detail.identified_vehicles : []
        const before = list.find((v) => v.id === updated.id)?.plate
        detail.identified_vehicles = list.map((v) => (v.id === updated.id ? updated : v))
        // Only an effective change makes the PDF stale.
        const p = updated.plate
        const changed = !before || before.text !== p?.text || before.year !== p?.year || before.source !== p?.source
        if (changed && detail.report?.report_id) detail.report_stale = true
      })

      // deleteAnalysis
      .addCase(deleteAnalysis.fulfilled, (state, action) => {
        delete state.detail.byId[action.payload]
        // job_id === analysis_id, so the deleted row can be dropped from the
        // tracked set by the same id — otherwise it keeps counting towards
        // the sidebar's "N running" badge forever.
        forgetJob(state, action.payload)
        if (state.current?.analysis_id === action.payload) state.current = null
      })
  },
})

export const { setSetting, resetSettings, clearCurrent, clearPolling, prunePolling, clearPollError } =
  analysisSlice.actions

/* ───────────────────────── selectors ─────────────────────────
 * Every consumer of the tracked-job set must go through these: hand-rolling
 * `Object.values(state.analysis.polling).length` is what produced the phantom
 * "3 running" badge, and a memoised selector keeps the filter in one place
 * while giving useSelector a stable reference between unrelated updates.
 */
export const selectPolling = (state) => state.analysis.polling
export const selectPollErrors = (state) => state.analysis.pollErrors

export const selectActiveJobs = createSelector([selectPolling], (polling) =>
  Object.values(polling).filter((job) => !isTerminalStatus(job?.status))
)

export const selectActiveJobIds = createSelector([selectActiveJobs], (jobs) =>
  jobs.map((job) => job.job_id ?? job.analysis_id).filter(Boolean)
)

export const selectActiveJobCount = createSelector([selectActiveJobs], (jobs) => jobs.length)

export const selectJob = (job_id) => (state) =>
  job_id === undefined || job_id === null ? null : state.analysis.polling[job_id] || null

export const selectPollError = (job_id) => (state) =>
  job_id === undefined || job_id === null ? null : state.analysis.pollErrors[job_id] || null

// True only once the failures have piled up past the tolerance threshold —
// the signal a view should use to show a recoverable "connection problem"
// panel with a Retry, never a terminal "Analysis failed".
export const selectPollConnectionLost = (job_id) => (state) => {
  const err = selectPollError(job_id)(state)
  return !!err && err.consecutive >= POLL_FAILURE_THRESHOLD
}

export default analysisSlice.reducer
