// Nothing one user loaded may be shown to the next. Whenever the signed-in
// user changes (logout, forced session end, another account) every other slice
// goes back to empty, and answers to requests started before the change are
// thrown away.
import { authCleared } from '../features/auth/authSlice'
import { cancelAllUploads } from '../features/upload/uploadSlice'

const userId = (auth) => auth?.user?.user_id ?? auth?.user?.email ?? null

// These thunks are what change the session, so their results must land.
const SESSION_THUNKS = /^auth\/(register|login|logout|bootstrap)\//

export function sessionReducer(reducer) {
  return (state, action) => {
    const next = reducer(state, action)
    if (!state || userId(state.auth) === userId(next.auth)) return next
    const fresh = reducer(undefined, { type: '@@session/reset' })
    return {
      ...fresh,
      auth: next.auth,
      // The sidebar width belongs to the device, not the user.
      ui: { ...fresh.ui, sidebarCollapsed: next.ui.sidebarCollapsed },
    }
  }
}

export function sessionMiddleware({ getState }) {
  let session = 0
  const startedIn = new Map() // thunk requestId -> session it began in
  return (next) => (action) => {
    const { requestId, requestStatus } = action.meta ?? {}
    if (requestId && !SESSION_THUNKS.test(action.type)) {
      if (requestStatus === 'pending') {
        startedIn.set(requestId, session)
      } else {
        const began = startedIn.get(requestId)
        startedIn.delete(requestId)
        if (began !== undefined && began !== session) return action
      }
    }

    const before = getState()
    const result = next(action)
    if (userId(before.auth) !== userId(getState().auth)) {
      session += 1
      cancelAllUploads()
      for (const item of before.upload?.items ?? []) {
        if (item.previewUrl) URL.revokeObjectURL?.(item.previewUrl)
      }
    }
    return result
  }
}

// Cross-tab sync through the shared localStorage entry: another tab signing
// out, or signing in as someone else, ends what this tab is showing.
// `key === null` means storage.clear().
export function handleStorageChange(store, { key, newValue }) {
  if (key !== null && key !== 'asg_auth') return
  let stored = null
  try {
    stored = JSON.parse(newValue)
  } catch {
    // unreadable: treat as signed out
  }
  const mine = userId(store.getState().auth)
  if (!newValue || (mine && stored?.user && userId(stored) !== mine)) {
    store.dispatch(authCleared())
  }
}
