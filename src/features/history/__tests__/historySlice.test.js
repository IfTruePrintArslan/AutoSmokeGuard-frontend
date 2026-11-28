import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { configureStore } from '@reduxjs/toolkit'
import reducer, {
  fetchHistory,
  setFilter,
  setFilters,
  resetFilters,
  setPage,
  setPageSize,
  hydrate,
  historyParamsKey,
} from '../historySlice'
import * as api from '../../../lib/api'

vi.mock('../../../lib/api', async () => {
  const actual = await vi.importActual('../../../lib/api')
  return {
    ...actual,
    apiGet: vi.fn(),
  }
})

function createTestStore() {
  return configureStore({ reducer: { history: reducer } })
}

describe('historySlice reducer', () => {
  it('has the expected initial state', () => {
    const state = reducer(undefined, { type: '@@INIT' })
    expect(state.items).toEqual([])
    expect(state.count).toBe(0)
    expect(state.page).toBe(1)
    expect(state.pageSize).toBe(10)
    expect(state.filters.ordering).toBe('-created_at')
    expect(state.status).toBe('idle')
  })

  it('setFilter updates a single filter and resets the page to 1', () => {
    let state = reducer(undefined, { type: '@@INIT' })
    state = reducer(state, setPage(3))
    state = reducer(state, setFilter({ key: 'severity', value: 'high' }))
    expect(state.filters.severity).toBe('high')
    expect(state.page).toBe(1)
  })

  it('setFilters merges multiple filters at once', () => {
    let state = reducer(undefined, { type: '@@INIT' })
    state = reducer(state, setFilters({ severity: 'low', vehicle_type: 'truck' }))
    expect(state.filters.severity).toBe('low')
    expect(state.filters.vehicle_type).toBe('truck')
  })

  it('resetFilters restores every filter to its default', () => {
    let state = reducer(undefined, { type: '@@INIT' })
    state = reducer(state, setFilters({ severity: 'high', search: 'clip' }))
    state = reducer(state, resetFilters())
    expect(state.filters.severity).toBe('')
    expect(state.filters.search).toBe('')
    expect(state.filters.ordering).toBe('-created_at')
  })

  it('setPageSize updates page size and resets to page 1', () => {
    let state = reducer(undefined, { type: '@@INIT' })
    state = reducer(state, setPage(5))
    state = reducer(state, setPageSize(25))
    expect(state.pageSize).toBe(25)
    expect(state.page).toBe(1)
  })
})

describe('historySlice thunks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fetchHistory: fulfilled stores the paginated results', async () => {
    api.apiGet.mockResolvedValueOnce({
      count: 2,
      page: 1,
      pages: 1,
      page_size: 10,
      results: [{ analysis_id: 'a1' }, { analysis_id: 'a2' }],
    })
    const store = createTestStore()

    await store.dispatch(fetchHistory({ page: 1, page_size: 10 }))

    const state = store.getState().history
    expect(state.status).toBe('fulfilled')
    expect(state.items).toHaveLength(2)
    expect(state.count).toBe(2)
    expect(api.apiGet).toHaveBeenCalledWith('/api/history?page=1&page_size=10')
  })

  it('fetchHistory: only includes non-empty params in the querystring', async () => {
    api.apiGet.mockResolvedValueOnce({ count: 0, page: 1, pages: 1, page_size: 10, results: [] })
    const store = createTestStore()

    await store.dispatch(fetchHistory({ page: 1, page_size: 10, severity: '', search: 'clip' }))

    expect(api.apiGet).toHaveBeenCalledWith('/api/history?page=1&page_size=10&search=clip')
  })

  describe('tz_offset for date filters', () => {
    afterEach(() => vi.restoreAllMocks())
    const empty = { count: 0, page: 1, pages: 1, page_size: 10, results: [] }

    it('sends tz_offset=300 (minutes east of UTC) for UTC+5 when a date is set', async () => {
      vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-300)
      api.apiGet.mockResolvedValueOnce(empty)
      await createTestStore().dispatch(fetchHistory({ page: 1, date_to: '2026-03-10' }))
      const [path] = api.apiGet.mock.calls[0]
      expect(new URLSearchParams(path.split('?')[1]).get('tz_offset')).toBe('300')
    })

    it('omits tz_offset when no date filter is set', async () => {
      vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-300)
      api.apiGet.mockResolvedValueOnce(empty)
      await createTestStore().dispatch(fetchHistory({ page: 1, date_from: '', date_to: '' }))
      expect(api.apiGet.mock.calls[0][0]).not.toContain('tz_offset')
    })

    it("uses date_from's offset when both dates are set and offsets differ (DST)", async () => {
      vi.spyOn(Date.prototype, 'getTimezoneOffset').mockImplementation(function () {
        return this.getMonth() < 6 ? 300 : 240 // US Eastern-like: EST winter, EDT summer
      })
      api.apiGet.mockResolvedValueOnce(empty)
      await createTestStore().dispatch(fetchHistory({ date_from: '2026-02-01', date_to: '2026-07-01' }))
      expect(new URLSearchParams(api.apiGet.mock.calls[0][0].split('?')[1]).get('tz_offset')).toBe('-300')
    })
  })

  it('fetchHistory: rejected surfaces the error detail', async () => {
    const err = new api.ApiError({ status: 500, code: 'server_error', detail: 'Boom.' })
    api.apiGet.mockRejectedValueOnce(err)
    const store = createTestStore()

    const result = await store.dispatch(fetchHistory({}))

    expect(fetchHistory.rejected.match(result)).toBe(true)
    expect(store.getState().history.status).toBe('rejected')
    expect(store.getState().history.error).toBe('Boom.')
  })
})

/* ───────── B-RB-1: an out-of-range page clamps once, not page by page ──── */
describe('historySlice out-of-range pages (B-RB-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const notFound = () => new api.ApiError({ status: 404, code: 'not_found', detail: 'Invalid page.' })
  const pageOf = (page, count, size) => ({
    count,
    page,
    pages: Math.max(1, Math.ceil(count / size)),
    page_size: size,
    results: Array.from({ length: Math.min(size, Math.max(0, count - (page - 1) * size)) }, (_, i) => ({
      analysis_id: `p${page}-${i}`,
    })),
  })
  // Fake backend: 404 past the end, otherwise the right page.
  function mockBackend(count) {
    api.apiGet.mockImplementation(async (path) => {
      const q = new URLSearchParams(path.split('?')[1])
      const page = Number(q.get('page') || 1)
      const size = Number(q.get('page_size') || 10)
      if (page > Math.max(1, Math.ceil(count / size))) throw notFound()
      return pageOf(page, count, size)
    })
  }

  it('page=40 with 32 rows lands on page 4 in at most 2 follow-up requests', async () => {
    const store = createTestStore()
    mockBackend(32)
    await store.dispatch(fetchHistory({ page: 40, page_size: 10 }))

    const state = store.getState().history
    expect(api.apiGet).toHaveBeenCalledTimes(3) // 404 + page 1 + page 4
    expect(state.page).toBe(4)
    expect(state.status).toBe('fulfilled')
    expect(state.items).toHaveLength(2)
    expect(state.clampedKey).toBe(historyParamsKey({ page: 4, page_size: 10 }))
  })

  it('an empty dataset settles on page 1 with no extra walk', async () => {
    const store = createTestStore()
    mockBackend(0)
    await store.dispatch(fetchHistory({ page: 7, page_size: 10 }))

    const state = store.getState().history
    expect(api.apiGet).toHaveBeenCalledTimes(2) // 404 + page 1
    expect(state.page).toBe(1)
    expect(state.count).toBe(0)
    expect(state.status).toBe('fulfilled')
  })

  it('page=9999&page_size=50 settles', async () => {
    const store = createTestStore()
    mockBackend(120)
    await store.dispatch(fetchHistory({ page: 9999, page_size: 50 }))

    expect(api.apiGet).toHaveBeenCalledTimes(3)
    expect(store.getState().history.page).toBe(3)
  })

  it('clears the clamp marker when the next fetch starts', async () => {
    const store = createTestStore()
    mockBackend(32)
    await store.dispatch(fetchHistory({ page: 40, page_size: 10 }))
    expect(store.getState().history.clampedKey).not.toBeNull()
    await store.dispatch(fetchHistory({ page: 1, page_size: 10 }))
    expect(store.getState().history.clampedKey).toBeNull()
  })

  it('surfaces an error if the clamp requests themselves fail', async () => {
    const store = createTestStore()
    api.apiGet
      .mockRejectedValueOnce(notFound())
      .mockRejectedValueOnce(new api.ApiError({ status: 500, detail: 'boom' }))
    await store.dispatch(fetchHistory({ page: 5, page_size: 10 }))
    expect(store.getState().history.status).toBe('rejected')
    expect(store.getState().history.errorStatus).toBe(500)
  })

  it('does not try to clamp a 404 on page 1', async () => {
    const store = createTestStore()
    api.apiGet.mockRejectedValueOnce(notFound())
    await store.dispatch(fetchHistory({ page: 1, page_size: 10 }))
    expect(api.apiGet).toHaveBeenCalledTimes(1)
    expect(store.getState().history.status).toBe('rejected')
  })

  it('drops stale rows (B-L4-3) for an ordinary transport failure', async () => {
    const store = createTestStore()
    api.apiGet.mockResolvedValueOnce(pageOf(1, 1, 10))
    await store.dispatch(fetchHistory({ page: 1, page_size: 10 }))
    api.apiGet.mockRejectedValueOnce(
      new api.ApiError({ status: 0, code: 'network_error', detail: 'Network error.' })
    )
    await store.dispatch(fetchHistory({ page: 1, page_size: 10 }))
    expect(store.getState().history.items).toHaveLength(0)
    expect(store.getState().history.status).toBe('rejected')
  })
})

describe('historySlice URL hydration and stale responses', () => {
  it('hydrate applies filters, page and page size atomically (B-L4-1)', () => {
    const state = reducer(
      undefined,
      hydrate({ filters: { severity: 'high' }, page: 2, pageSize: 25 })
    )
    expect(state.page).toBe(2)
    expect(state.pageSize).toBe(25)
    expect(state.filters.severity).toBe('high')
    expect(state.filters.ordering).toBe('-created_at')
  })

  it('ignores a stale response that lands after a newer request (B-L4-2)', async () => {
    const store = createTestStore()
    let resolveSlow
    api.apiGet.mockImplementationOnce(() => new Promise((r) => { resolveSlow = r }))
    const slow = store.dispatch(fetchHistory({ page: 1, page_size: 10 }))
    api.apiGet.mockResolvedValueOnce({
      count: 1, page: 1, pages: 1, page_size: 25, results: [{ analysis_id: 'fresh' }],
    })
    await store.dispatch(fetchHistory({ page: 1, page_size: 25, severity: 'high' }))
    resolveSlow({ count: 9, page: 1, pages: 1, page_size: 10, results: [{ analysis_id: 'stale' }] })
    await slow

    const state = store.getState().history
    expect(state.items.map((r) => r.analysis_id)).toEqual(['fresh'])
    expect(state.pageSize).toBe(25)
    expect(state.status).toBe('fulfilled')
  })

  it('records the status and field errors of a 400 (B-L4-3)', async () => {
    const store = createTestStore()
    api.apiGet.mockRejectedValueOnce(
      new api.ApiError({ status: 400, detail: 'Validation failed.', errors: { severity: ['bad'] } })
    )
    await store.dispatch(fetchHistory({ severity: 'foo' }))
    const state = store.getState().history
    expect(state.errorStatus).toBe(400)
    expect(state.fieldErrors).toEqual({ severity: ['bad'] })
  })
})
