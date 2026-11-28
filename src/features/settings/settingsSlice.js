import { createSlice, createAsyncThunk } from '@reduxjs/toolkit'
import { apiGet, apiPatch, ApiError } from '../../lib/api'
import { RULES } from '../../lib/settingsRules'

export const SAVE_FAILED_MESSAGE = "Couldn't save settings. Please try again."

const initialState = {
  data: null, // SettingsObj
  status: 'idle',
  error: null,
  // Raw server text behind a friendly save-failure message (details disclosure).
  errorDetail: null,
  fieldErrors: {},
  saveStatus: 'idle',
  // Server's current SettingsObj after a 409 settings_conflict, else null.
  conflict: null,
}

// Coerce the parts of a SettingsObj the page iterates over, so a wrong-typed
// body (string instead of array, junk runtime block) can't throw at render.
function normalizeSettings(raw) {
  const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])
  const numbers = {}
  for (const [key, rule] of Object.entries(RULES)) {
    const n = typeof raw[key] === 'string' && raw[key].trim() !== '' ? Number(raw[key]) : raw[key]
    // Non-numeric values fall back to the lower bound so sliders/inputs
    // always receive a finite number.
    numbers[key] = typeof n === 'number' && Number.isFinite(n) ? n : rule.min
  }
  return {
    ...raw,
    ...numbers,
    allowed_image_formats: strings(raw.allowed_image_formats),
    allowed_video_formats: strings(raw.allowed_video_formats),
    runtime: raw.runtime && typeof raw.runtime === 'object' && !Array.isArray(raw.runtime) ? raw.runtime : null,
  }
}

function extractRejection(err) {
  if (err instanceof ApiError) {
    return {
      detail: err.detail,
      status: err.status,
      code: err.code,
      errors: err.fieldErrors,
      current: err.code === 'settings_conflict' ? err.body?.current ?? null : null,
    }
  }
  return { detail: err?.message || 'Something went wrong.', status: 0, code: null, errors: {} }
}

export const fetchSettings = createAsyncThunk(
  'settings/fetchSettings',
  async (_, { rejectWithValue }) => {
    try {
      return await apiGet('/api/settings')
    } catch (err) {
      return rejectWithValue(extractRejection(err))
    }
  }
)

export const saveSettings = createAsyncThunk(
  'settings/saveSettings',
  async (patch, { rejectWithValue }) => {
    try {
      return await apiPatch('/api/settings', patch)
    } catch (err) {
      return rejectWithValue(extractRejection(err))
    }
  }
)

const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    clearFieldErrors(state) {
      state.fieldErrors = {}
    },
    // "Reload latest": adopt the server's copy from a conflict as the data.
    adoptConflict(state) {
      if (state.conflict) state.data = state.conflict
      state.conflict = null
      state.saveStatus = 'idle'
      state.error = null
    },
    dismissConflict(state) {
      state.conflict = null
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchSettings.pending, (state) => {
        state.status = 'pending'
        state.error = null
      })
      .addCase(fetchSettings.fulfilled, (state, action) => {
        if (!action.payload || typeof action.payload !== 'object' || Array.isArray(action.payload)) {
          state.status = 'rejected'
          state.error = 'Unexpected response while loading settings.'
          return
        }
        state.status = 'fulfilled'
        state.data = normalizeSettings(action.payload)
      })
      .addCase(fetchSettings.rejected, (state, action) => {
        state.status = 'rejected'
        state.error = action.payload?.detail || 'Failed to load settings.'
      })
      .addCase(saveSettings.pending, (state) => {
        state.saveStatus = 'pending'
        state.error = null
        state.errorDetail = null
        state.fieldErrors = {}
        state.conflict = null
      })
      .addCase(saveSettings.fulfilled, (state, action) => {
        state.saveStatus = 'fulfilled'
        state.data = action.payload && typeof action.payload === 'object' && !Array.isArray(action.payload) ? normalizeSettings(action.payload) : state.data
      })
      .addCase(saveSettings.rejected, (state, action) => {
        state.saveStatus = 'rejected'
        if (action.payload?.code === 'settings_conflict' && action.payload.current) {
          state.conflict = typeof action.payload.current === 'object' ? normalizeSettings(action.payload.current) : null
          state.error = null
          state.fieldErrors = {}
          return
        }
        const fieldErrors = action.payload?.errors || {}
        const status = action.payload?.status
        const detail = action.payload?.detail
        state.fieldErrors = fieldErrors
        // Network failures (status 0 / missing) and 5xx get friendly wording;
        // the raw server text is kept only for a details disclosure.
        if (!status || status >= 500) {
          state.error = SAVE_FAILED_MESSAGE
          state.errorDetail = detail && detail !== SAVE_FAILED_MESSAGE ? detail : null
        } else {
          state.error = detail || SAVE_FAILED_MESSAGE
          state.errorDetail = null
        }
      })
  },
})

export const { clearFieldErrors, adoptConflict, dismissConflict } = settingsSlice.actions
export default settingsSlice.reducer
