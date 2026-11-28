import { createSlice, createAsyncThunk } from '@reduxjs/toolkit'
import { apiGet, apiPatch, ApiError } from '../../lib/api'

const initialState = {
  data: null, // SettingsObj
  status: 'idle',
  error: null,
  fieldErrors: {},
  saveStatus: 'idle',
  // Server's current SettingsObj after a 409 settings_conflict, else null.
  conflict: null,
}

function extractRejection(err) {
  if (err instanceof ApiError) {
    return {
      detail: err.detail,
      code: err.code,
      errors: err.fieldErrors,
      current: err.code === 'settings_conflict' ? err.body?.current ?? null : null,
    }
  }
  return { detail: err?.message || 'Something went wrong.', code: null, errors: {} }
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
        state.status = 'fulfilled'
        state.data = action.payload
      })
      .addCase(fetchSettings.rejected, (state, action) => {
        state.status = 'rejected'
        state.error = action.payload?.detail || 'Failed to load settings.'
      })
      .addCase(saveSettings.pending, (state) => {
        state.saveStatus = 'pending'
        state.error = null
        state.fieldErrors = {}
        state.conflict = null
      })
      .addCase(saveSettings.fulfilled, (state, action) => {
        state.saveStatus = 'fulfilled'
        state.data = action.payload
      })
      .addCase(saveSettings.rejected, (state, action) => {
        state.saveStatus = 'rejected'
        if (action.payload?.code === 'settings_conflict' && action.payload.current) {
          state.conflict = action.payload.current
          state.error = null
          state.fieldErrors = {}
          return
        }
        state.error = action.payload?.detail || 'Failed to save settings.'
        state.fieldErrors = action.payload?.errors || {}
      })
  },
})

export const { clearFieldErrors, adoptConflict, dismissConflict } = settingsSlice.actions
export default settingsSlice.reducer
