import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from '../store'
import { handleStorageChange } from '../session'
import { login, logout, authCleared, bootstrap } from '../../features/auth/authSlice'
import { fetchStats } from '../../features/dashboard/dashboardSlice'
import { fetchHistory, setFilter } from '../../features/history/historySlice'
import { fetchAnalysis, setSetting } from '../../features/analysis/analysisSlice'
import { addFiles, uploadFile } from '../../features/upload/uploadSlice'
import { fetchSettings } from '../../features/settings/settingsSlice'
import { pushToast, toggleSidebarCollapse } from '../../features/ui/uiSlice'
import { readAuth, writeAuth } from '../../lib/tokens'
import * as api from '../../lib/api'

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return { ...actual, apiGet: vi.fn(), apiPost: vi.fn(), apiUpload: vi.fn() }
})

const A = { user_id: 'a', email: 'a@test.local' }
const B = { user_id: 'b', email: 'b@test.local' }

async function signIn(store, user) {
  const tokens = { user, access: `access-${user.user_id}`, refresh: `refresh-${user.user_id}` }
  api.apiPost.mockResolvedValueOnce(tokens)
  await store.dispatch(login({ email: user.email, password: 'p' }))
}

async function signOut(store) {
  api.apiPost.mockResolvedValueOnce(null)
  await store.dispatch(logout())
}

const userData = ({ analysis, dashboard, history, settings, upload, ui }) => ({
  analysis, dashboard, history, settings, upload, toasts: ui.toasts,
})

async function fillWithData(store) {
  api.apiGet.mockImplementation(async (path) => {
    if (path.startsWith('/api/dashboard')) return { recent_analyses: [{ media: { filename: 'a-secret.mp4' } }] }
    if (path.startsWith('/api/history')) return { results: [{ analysis_id: 'x' }], count: 1 }
    if (path.startsWith('/api/analysis/')) return { analysis_id: 'x', status: 'done' }
    return { max_upload_mb: 1 }
  })
  await Promise.all([fetchStats(30), fetchHistory({}), fetchAnalysis('x'), fetchSettings()].map((t) => store.dispatch(t)))
  store.dispatch(setFilter({ key: 'search', value: 'secret' }))
  store.dispatch(setSetting({ key: 'sensitivity', value: 90 }))
  store.dispatch(addFiles([{ id: 'u1', name: 'a-secret.mp4', status: 'uploaded' }]))
  store.dispatch(pushToast({ message: 'about a-secret.mp4' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

describe('user data does not outlive the session', () => {
  it.each([
    ['logout', (store) => signOut(store)],
    ['a forced session end', (store) => store.dispatch(authCleared())],
    ['a different user signing in', (store) => signIn(store, B)],
  ])('is cleared on %s', async (_, end) => {
    const store = makeStore()
    const empty = userData(store.getState())
    store.dispatch(toggleSidebarCollapse())
    await signIn(store, A)
    await fillWithData(store)
    expect(userData(store.getState())).not.toEqual(empty)

    await end(store)

    expect(userData(store.getState())).toEqual(empty)
    // A device preference, not user data.
    expect(store.getState().ui.sidebarCollapsed).toBe(true)
  })

  it('ignores requests that were in flight when the session ended', async () => {
    const store = makeStore()
    const empty = userData(store.getState())
    await signIn(store, A)
    const finish = []
    api.apiGet.mockImplementation((path) => new Promise((resolve, reject) => finish.push({ path, resolve, reject })))
    const pending = [fetchStats(30), fetchHistory({}), fetchAnalysis('x'), fetchSettings()].map((t) => store.dispatch(t))

    await signOut(store)
    await signIn(store, B)
    finish[0].resolve({ recent_analyses: [{ media: { filename: 'a-secret.mp4' } }] })
    finish[1].resolve({ results: [{ analysis_id: 'x' }] })
    finish[2].resolve({ analysis_id: 'x', status: 'done' })
    finish[3].reject(new api.ApiError({ status: 500, detail: 'for A' }))
    await Promise.all(pending)

    expect(userData(store.getState())).toEqual(empty)
    expect(store.getState().auth.user).toEqual(B)
  })

  it('aborts uploads still running', async () => {
    const store = makeStore()
    await signIn(store, A)
    let signal
    api.apiUpload.mockImplementation((path, file, fields, options) => {
      signal = options.signal
      return new Promise(() => {})
    })
    store.dispatch(uploadFile({ file: new File(['x'], 'a.mp4'), clientId: 'u1' }))
    await signOut(store)
    expect(signal.aborted).toBe(true)
  })

  it('does not let a late profile check bring the previous user back', async () => {
    writeAuth({ user: A, access: 'access-a', refresh: 'refresh-a' })
    const store = makeStore()
    let answer
    api.apiGet.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    const pending = store.dispatch(bootstrap())
    await signIn(store, B)
    answer(A)
    await pending
    expect(store.getState().auth.user).toEqual(B)
    expect(readAuth().user).toEqual(B)
  })

  it('signs this tab out when another tab signs in as someone else', async () => {
    const store = makeStore()
    await signIn(store, A)
    await fillWithData(store)

    handleStorageChange(store, { key: 'asg_auth', newValue: JSON.stringify({ user: A }) })
    expect(store.getState().auth.user).toEqual(A)

    handleStorageChange(store, { key: 'asg_auth', newValue: JSON.stringify({ user: B }) })
    expect(store.getState().auth.user).toBeNull()
    expect(store.getState().dashboard.data).toBeNull()
  })
})
