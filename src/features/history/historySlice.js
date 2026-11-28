import { createSlice, createAsyncThunk } from '@reduxjs/toolkit'
import { apiGet, ApiError } from '../../lib/api'

const initialState = {
  items: [],
  count: 0,
  page: 1,
  pages: 1,
  pageSize: 10,
  filters: {
    severity: '',
    vehicle_type: '',
    status: '',
    date_from: '',
    date_to: '',
    search: '',
    ordering: '-created_at',
  },
  status: 'idle',
  error: null,
  // HTTP status + per-field messages of the last failed fetch (400 validation
  // errors carry `errors: {field: [msg]}`), so the page can surface them.
  errorStatus: null,
  fieldErrors: null,
  // requestId of the newest in-flight fetch. Responses for any other request
  // are stale (a slower, older request landing late) and must be ignored.
  currentRequestId: null,
  // True when the last fetch asked for a page the server no longer has (DRF
  // answers `NotFound` for any page past the end). Deleting the only row on
  // the last page is the common way to get here. The page component is
  // expected to react by clamping to `pages` — see the note on the rejected
  // reducer below.
  pageOutOfRange: false,
}

function extractRejection(err) {
  if (err instanceof ApiError) return { status: err.status, detail: err.detail, code: err.code, errors: err.errors || null }
  return { status: 0, detail: err?.message || 'Something went wrong.', code: null }
}

// DRF's pagination raises `NotFound` for an out-of-range page; the project's
// exception handler renders that as 404 + `code: 'not_found'`.
function isPageOutOfRange(payload) {
  return payload?.status === 404 || payload?.code === 'not_found'
}

// Minutes EAST of UTC for the local calendar date `ymd` (YYYY-MM-DD), taken
// at local midnight of that date so DST transitions resolve per-date. This is
// a derived request parameter, never user state (and never goes in the URL).
export function tzOffsetForDate(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '')
  if (!m) return null
  const offset = -new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTimezoneOffset()
  return Number.isFinite(offset) ? offset : null
}

export const fetchHistory = createAsyncThunk(
  'history/fetchHistory',
  async (params = {}, { rejectWithValue }) => {
    try {
      const query = new URLSearchParams()
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') query.set(key, value)
      })
      // The backend interprets date_from/date_to as local calendar dates;
      // tell it which timezone (date_from's wins if both are set).
      const tz = tzOffsetForDate(params.date_from) ?? tzOffsetForDate(params.date_to)
      if (tz !== null) query.set('tz_offset', String(tz))
      const qs = query.toString()
      return await apiGet(`/api/history${qs ? `?${qs}` : ''}`)
    } catch (err) {
      return rejectWithValue(extractRejection(err))
    }
  }
)

const historySlice = createSlice({
  name: 'history',
  initialState,
  reducers: {
    setFilter(state, action) {
      const { key, value } = action.payload
      state.filters[key] = value
      state.page = 1
    },
    setFilters(state, action) {
      Object.assign(state.filters, action.payload)
      state.page = 1
    },
    resetFilters(state) {
      state.filters = initialState.filters
      state.page = 1
    },
    // Apply URL state (filters + page + pageSize) in one action so setting the
    // page size can never clobber the page.
    hydrate(state, action) {
      const { filters, page, pageSize } = action.payload
      state.filters = { ...initialState.filters, ...filters }
      state.page = page > 0 ? page : 1
      state.pageSize = pageSize > 0 ? pageSize : initialState.pageSize
    },
    setPage(state, action) {
      state.page = action.payload
    },
    setPageSize(state, action) {
      state.pageSize = action.payload
      state.page = 1
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchHistory.pending, (state, action) => {
        state.currentRequestId = action.meta.requestId
        state.status = 'pending'
        state.error = null
        state.errorStatus = null
        state.fieldErrors = null
        state.pageOutOfRange = false
      })
      .addCase(fetchHistory.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.currentRequestId) return
        state.status = 'fulfilled'
        state.items = action.payload.results
        state.count = action.payload.count
        state.page = action.payload.page
        state.pages = action.payload.pages
        state.pageSize = action.payload.page_size
        state.pageOutOfRange = false
      })
      .addCase(fetchHistory.rejected, (state, action) => {
        if (action.meta.requestId !== state.currentRequestId) return
        state.status = 'rejected'
        state.error = action.payload?.detail || 'Failed to load history.'
        state.errorStatus = action.payload?.status ?? null
        state.fieldErrors = action.payload?.errors || null
        if (!isPageOutOfRange(action.payload)) {
          // Don't keep presenting the previous (differently filtered) rows as
          // if they were the result of the current controls.
          state.items = []
          state.count = 0
          return
        }
        // The requested page is gone (the last row on it was just deleted).
        // Leaving `items` untouched would keep rendering rows the server has
        // confirmed do not exist — including the one the user just deleted,
        // whose View link now 404s. Drop them, and point `pages` at the
        // best-known last valid page so the component can clamp `page` to it
        // and refetch. `count` is left alone: it is the pre-delete total and
        // is the only basis the clamp has; `pageOutOfRange` is the signal.
        state.items = []
        state.pages = Math.max(1, state.page - 1)
        state.pageOutOfRange = true
      })
  },
})

export const { setFilter, setFilters, resetFilters, hydrate, setPage, setPageSize } = historySlice.actions

// The page the component should clamp to after an out-of-range fetch, or
// null when nothing needs clamping. Dispatch `setPage(...)` with it and the
// existing fetch effect re-runs against a page that exists.
export const selectHistoryFallbackPage = (state) =>
  state.history.pageOutOfRange && state.history.page > 1 ? state.history.pages : null

export default historySlice.reducer
