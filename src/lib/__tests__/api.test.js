import { describe, it, expect, vi, beforeEach } from 'vitest'
import { apiGet, apiPost, ApiError, mediaUrl, API_BASE } from '../api'
import { writeAuth, readAuth, clearAuth } from '../tokens'

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  }
}

describe('api client', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('resolves with parsed JSON on a successful request', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }))

    const data = await apiGet('/api/me', { auth: false })

    expect(data).toEqual({ ok: true })
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it('turns an error envelope into an ApiError with status/code/fieldErrors', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(400, {
        detail: 'Validation failed.',
        code: 'validation_error',
        errors: { email: ['Email already exists.'] },
      })
    )

    let caught = null
    try {
      await apiPost('/api/register', { email: 'a@b.com' }, { auth: false })
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ApiError)
    expect(caught.status).toBe(400)
    expect(caught.code).toBe('validation_error')
    expect(caught.detail).toBe('Validation failed.')
    expect(caught.fieldErrors).toEqual({ email: 'Email already exists.' })
  })

  it('refreshes the access token exactly once on a 401 and retries the original request', async () => {
    writeAuth({ access: 'expired-access', refresh: 'valid-refresh', user: { email: 'a@b.com' } })

    const calls = []
    globalThis.fetch = vi.fn((url) => {
      const u = String(url)
      calls.push(u)
      if (u.includes('/api/refresh-token')) {
        return Promise.resolve(jsonResponse(200, { access: 'new-access', refresh: 'new-refresh' }))
      }
      if (u.includes('/api/me')) {
        const meCallsSoFar = calls.filter((c) => c.includes('/api/me')).length
        if (meCallsSoFar === 1) {
          return Promise.resolve(jsonResponse(401, { detail: 'Token expired.', code: 'token_not_valid' }))
        }
        return Promise.resolve(jsonResponse(200, { email: 'a@b.com' }))
      }
      return Promise.resolve(jsonResponse(404, {}))
    })

    const data = await apiGet('/api/me')

    expect(data).toEqual({ email: 'a@b.com' })
    expect(calls.filter((u) => u.includes('/api/refresh-token'))).toHaveLength(1)
    expect(calls.filter((u) => u.includes('/api/me'))).toHaveLength(2)
    expect(readAuth().access).toBe('new-access')
  })

  it.each([
    ['a server error', () => Promise.resolve(jsonResponse(500, { detail: 'Internal Server Error' })), 500],
    ['throttling', () => Promise.resolve(jsonResponse(429, { detail: 'Slow down.' })), 429],
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch')), 0],
    ['an aborted request', () => Promise.reject(new DOMException('Aborted', 'AbortError')), 0],
    ['a 200 that carries no token', () => Promise.resolve(jsonResponse(200, {})), 200],
  ])('keeps the session when the refresh call hits %s', async (_, refreshResult, status) => {
    writeAuth({ access: 'expired-access', refresh: 'good-refresh', user: { email: 'a@b.com' } })
    const listener = vi.fn()
    window.addEventListener('asg:unauthorized', listener)
    globalThis.fetch = vi.fn((url) =>
      String(url).includes('/api/refresh-token')
        ? refreshResult()
        : Promise.resolve(jsonResponse(401, { detail: 'Expired.', code: 'token_not_valid' })))

    await expect(apiGet('/api/me')).rejects.toMatchObject({ status })

    expect(readAuth()).toMatchObject({ refresh: 'good-refresh' })
    expect(listener).not.toHaveBeenCalled()
    window.removeEventListener('asg:unauthorized', listener)
  })

  it.each([
    ['succeeds', jsonResponse(200, { access: 'a-new', refresh: 'a-rotated' })],
    ['is rejected', jsonResponse(401, { detail: 'Invalid refresh token.', code: 'token_not_valid' })],
  ])('leaves the next session alone when a refresh that %s answers late', async (_, answer) => {
    writeAuth({ access: 'a-old', refresh: 'a-refresh', user: { email: 'a@b.com' } })
    const next = { access: 'b-access', refresh: 'b-refresh', user: { email: 'b@b.com' } }
    globalThis.fetch = vi.fn((url) => {
      if (!String(url).includes('/api/refresh-token')) return Promise.resolve(jsonResponse(401, { detail: 'Expired.' }))
      // Someone else signs in while this refresh is in flight.
      clearAuth()
      writeAuth(next)
      return Promise.resolve(answer)
    })

    await expect(apiGet('/api/me')).rejects.toBeInstanceOf(ApiError)

    expect(readAuth()).toEqual(next)
  })

  it('clears storage and fires asg:unauthorized when the refresh call itself fails', async () => {
    writeAuth({ access: 'expired-access', refresh: 'bad-refresh', user: { email: 'a@b.com' } })

    globalThis.fetch = vi.fn((url) => {
      const u = String(url)
      if (u.includes('/api/refresh-token')) {
        return Promise.resolve(jsonResponse(401, { detail: 'Invalid refresh token.', code: 'token_not_valid' }))
      }
      return Promise.resolve(jsonResponse(401, { detail: 'Token expired.', code: 'token_not_valid' }))
    })

    const handler = vi.fn()
    window.addEventListener('asg:unauthorized', handler)

    let caught = null
    try {
      await apiGet('/api/me')
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ApiError)
    expect(handler).toHaveBeenCalledTimes(1)
    expect(readAuth()).toBeNull()

    window.removeEventListener('asg:unauthorized', handler)
  })

  it('shares a single refresh call across two concurrent 401s', async () => {
    writeAuth({ access: 'expired-access', refresh: 'valid-refresh', user: { email: 'a@b.com' } })

    const hitCounts = {}
    globalThis.fetch = vi.fn((url) => {
      const u = String(url)
      if (u.includes('/api/refresh-token')) {
        hitCounts.refresh = (hitCounts.refresh || 0) + 1
        return Promise.resolve(jsonResponse(200, { access: 'new-access', refresh: 'new-refresh' }))
      }
      const key = u.includes('/api/one') ? 'one' : 'two'
      hitCounts[key] = (hitCounts[key] || 0) + 1
      if (hitCounts[key] === 1) {
        return Promise.resolve(jsonResponse(401, { detail: 'Token expired.', code: 'token_not_valid' }))
      }
      return Promise.resolve(jsonResponse(200, { ok: key }))
    })

    const [a, b] = await Promise.all([apiGet('/api/one'), apiGet('/api/two')])

    expect(a).toEqual({ ok: 'one' })
    expect(b).toEqual({ ok: 'two' })
    expect(hitCounts.refresh).toBe(1)
  })
  describe('sign-out on any auth failure', () => {
    it('signs out on a 401 with a non-token_not_valid code when the refresh fails (other-tab logout)', async () => {
      writeAuth({ access: 'a', refresh: 'blacklisted', user: { email: 'a@b.com' } })
      globalThis.fetch = vi.fn((url) => {
        if (String(url).includes('/api/refresh-token')) {
          return Promise.resolve(jsonResponse(401, { detail: 'Token is blacklisted.', code: 'token_not_valid' }))
        }
        return Promise.resolve(jsonResponse(401, { detail: 'Authentication credentials were not provided.', code: 'not_authenticated' }))
      })
      const handler = vi.fn()
      window.addEventListener('asg:unauthorized', handler)
      await expect(apiGet('/api/reports')).rejects.toBeInstanceOf(ApiError)
      expect(handler).toHaveBeenCalledTimes(1)
      expect(readAuth()).toBeNull()
      window.removeEventListener('asg:unauthorized', handler)
    })

    it('signs out when the retry after a successful refresh is still 401 (inactive user)', async () => {
      writeAuth({ access: 'a', refresh: 'r', user: { email: 'a@b.com' } })
      let me = 0
      globalThis.fetch = vi.fn((url) => {
        if (String(url).includes('/api/refresh-token')) {
          return Promise.resolve(jsonResponse(200, { access: 'new' }))
        }
        me += 1
        return Promise.resolve(jsonResponse(401, { detail: 'User is inactive', code: 'authentication_failed' }))
      })
      const handler = vi.fn()
      window.addEventListener('asg:unauthorized', handler)
      await expect(apiGet('/api/me')).rejects.toMatchObject({ status: 401, code: 'authentication_failed' })
      expect(me).toBe(2)
      expect(handler).toHaveBeenCalledTimes(1)
      expect(readAuth()).toBeNull()
      window.removeEventListener('asg:unauthorized', handler)
    })

    it('does not sign out on a 401 from an auth:false request (wrong password)', async () => {
      writeAuth({ access: 'a', refresh: 'r' })
      globalThis.fetch = vi.fn().mockResolvedValue(
        jsonResponse(401, { detail: 'Invalid credentials.', code: 'invalid_credentials' })
      )
      const handler = vi.fn()
      window.addEventListener('asg:unauthorized', handler)
      await expect(apiPost('/api/login', {}, { auth: false })).rejects.toMatchObject({ detail: 'Invalid credentials.' })
      expect(handler).not.toHaveBeenCalled()
      expect(readAuth()).not.toBeNull()
      window.removeEventListener('asg:unauthorized', handler)
    })
  })

  describe('non-JSON error bodies', () => {
    const htmlResponse = (status) => ({ ok: false, status, text: async () => '<html>Bad Gateway</html>' })

    it('shows a friendly message instead of raw HTML for a 502', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(htmlResponse(502))
      let caught
      try { await apiPost('/api/login', {}, { auth: false }) } catch (e) { caught = e }
      expect(caught.detail).toBe('The server is temporarily unavailable (502). Please try again.')
      expect(caught.detail).not.toContain('<')
    })

    it('uses a generic 4xx message for non-JSON client errors', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(htmlResponse(404))
      await expect(apiGet('/api/x', { auth: false })).rejects.toMatchObject({
        detail: 'The request could not be completed (404). Please try again.',
      })
    })
  })
})

describe('mediaUrl', () => {
  // Media URLs are signed: `/media/<path>?exp=<unix>&sig=<token>`. The
  // query string IS the credential, so it must survive untouched — dropping
  // or re-encoding it turns every image into a 403.
  it('keeps the signed query string byte-for-byte', () => {
    const signed = '/media/analyses/a1/preview.jpg?exp=1800021600&sig=Ab-_9xYz'
    expect(mediaUrl(signed)).toBe(`${API_BASE}${signed}`)
  })

  it('keeps percent-encoding in the path as the server emitted it', () => {
    const signed = '/media/uploads/7/odd%20name%20%231.jpg?exp=1&sig=s'
    expect(mediaUrl(signed)).toBe(`${API_BASE}${signed}`)
  })

  it('passes an absolute URL through unchanged and maps empty to empty', () => {
    const absolute = 'https://cdn.example.test/media/a.jpg?exp=1&sig=s'
    expect(mediaUrl(absolute)).toBe(absolute)
    expect(mediaUrl('')).toBe('')
    expect(mediaUrl(null)).toBe('')
  })
})
