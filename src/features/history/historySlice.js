import { createSlice, createAsyncThunk } from '@reduxjs/toolkit'
import { apiGet, ApiError } from '../../lib/api'
import { asRows, finiteOr, isObject } from '../../lib/safe'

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
    plate: '',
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
  // Set when the last fetch asked for a page past the end and the thunk
  // clamped to the real last page itself. It is the params key of the data now
  // on screen, so the page doesn't refetch what the clamp already loaded.
  clampedKey: null,
}

function extractRejection(err) {
  if (err instanceof ApiError) return { status: err.status, detail: err.detail, code: err.code, errors: err.errors || null }
  return { status: 0, detail: err?.message || 'Something went wrong.', code: null }
}

// Stable identity of a history query (empty values dropped, keys sorted).
export function historyParamsKey(params) {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  entries.sort(([a], [b]) => (a < b ? -1 : 1))
  return JSON.stringify(entries.map(([k, v]) => [k, String(v)]))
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

function buildPath(params) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value)
  })
  // The backend interprets date_from/date_to as local calendar dates;
  // tell it which timezone (date_from's wins if both are set).
  const tz = tzOffsetForDate(params.date_from) ?? tzOffsetForDate(params.date_to)
  if (tz !== null) query.set('tz_offset', String(tz))
  const qs = query.toString()
  return `/api/history${qs ? `?${qs}` : ''}`
}

export const fetchHistory = createAsyncThunk(
  'history/fetchHistory',
  async (params = {}, { rejectWithValue }) => {
    try {
      return await apiGet(buildPath(params))
    } catch (err) {
      const rejection = extractRejection(err)
      if (!isPageOutOfRange(rejection) || !(Number(params.page) > 1)) return rejectWithValue(rejection)
      // The requested page is past the end (deep link, or the last row on it
      // was deleted). Learn the real size from page 1, then jump straight to
      // the last valid page: at most two extra requests, however far out.
      try {
        const first = await apiGet(buildPath({ ...params, page: 1 }))
        const size = first?.page_size || Number(params.page_size) || 10
        const last = Math.max(1, Math.ceil((first?.count || 0) / size))
        const data = last > 1 ? await apiGet(buildPath({ ...params, page: last })) : first
        return { ...data, clampedKey: historyParamsKey({ ...params, page: data.page }) }
      } catch (err2) {
        return rejectWithValue(extractRejection(err2))
      }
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
        state.clampedKey = null
      })
      .addCase(fetchHistory.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.currentRequestId) return
        state.status = 'fulfilled'
        // Tolerate a malformed body: non-array results, null rows and
        // non-numeric paging fields degrade to an empty page.
        const body = isObject(action.payload) ? action.payload : {}
        state.items = asRows(body.results).map((row) => ({
          ...row,
          avg_confidence: finiteOr(row.avg_confidence, null),
        }))
        state.count = finiteOr(body.count, state.items.length)
        state.page = finiteOr(body.page, 1)
        state.pages = finiteOr(body.pages, 1)
        state.pageSize = finiteOr(body.page_size, initialState.pageSize)
        state.clampedKey = body.clampedKey || null
      })
      .addCase(fetchHistory.rejected, (state, action) => {
        if (action.meta.requestId !== state.currentRequestId) return
        state.status = 'rejected'
        state.error = action.payload?.detail || 'Failed to load history.'
        state.errorStatus = action.payload?.status ?? null
        state.fieldErrors = action.payload?.errors || null
        // Don't keep presenting the previous (differently filtered) rows as
        // if they were the result of the current controls.
        state.items = []
        state.count = 0
      })
  },
})

export const { setFilter, setFilters, resetFilters, hydrate, setPage, setPageSize } = historySlice.actions

export default historySlice.reducer
