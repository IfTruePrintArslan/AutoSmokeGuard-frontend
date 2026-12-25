import { configureStore, combineReducers } from '@reduxjs/toolkit'
import uiReducer from '../features/ui/uiSlice'
import authReducer from '../features/auth/authSlice'
import analysisReducer from '../features/analysis/analysisSlice'
import uploadReducer from '../features/upload/uploadSlice'
import historyReducer from '../features/history/historySlice'
import dashboardReducer from '../features/dashboard/dashboardSlice'
import settingsReducer from '../features/settings/settingsSlice'
import { sessionReducer, sessionMiddleware } from './session'

export function makeStore() {
  return configureStore({
    reducer: sessionReducer(
      combineReducers({
        ui: uiReducer,
        auth: authReducer,
        analysis: analysisReducer,
        upload: uploadReducer,
        history: historyReducer,
        dashboard: dashboardReducer,
        settings: settingsReducer,
      })
    ),
    middleware: (getDefault) => getDefault().concat(sessionMiddleware),
  })
}

const store = makeStore()

export default store
