import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter } from 'react-router-dom'
import { StrictMode } from 'react'
import App from '../App'
import authReducer from '../features/auth/authSlice'
import uiReducer from '../features/ui/uiSlice'
import analysisReducer from '../features/analysis/analysisSlice'
import dashboardReducer from '../features/dashboard/dashboardSlice'

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual('../lib/api')
  return { ...actual, apiGet: vi.fn().mockResolvedValue({ results: [] }) }
})

// jsdom has no WebGL, so every test here also runs the page's flat fallback.
function renderAt(path, user = null) {
  const store = configureStore({
    reducer: { auth: authReducer, ui: uiReducer, analysis: analysisReducer, dashboard: dashboardReducer },
    preloadedState: {
      auth: {
        user, access: user ? 't' : null, refresh: null, status: 'idle', error: null,
        fieldErrors: {}, bootstrapped: true, sessionEnded: false,
      },
    },
  })
  return render(
    <StrictMode>
      <Provider store={store}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </Provider>
    </StrictMode>,
  )
}

const USER = { user_id: 'u1', email: 'u1@test.local', full_name: 'Test User', role: 'user' }
const HEADLINE = { level: 1, name: /See the smoke/ }

const motion = (reduced) => (query) => ({
  matches: reduced && query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {},
})

let errors
beforeEach(() => {
  errors = vi.spyOn(console, 'error')
  vi.stubGlobal('matchMedia', motion(false))
})
afterEach(() => {
  errors.mockRestore()
  vi.unstubAllGlobals()
})

describe('landing page at /', () => {
  it('shows signed-out visitors the page with log in and create account', async () => {
    renderAt('/')
    const heading = await screen.findByRole('heading', HEADLINE)
    const hero = within(heading.closest('section'))
    expect(hero.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
    expect(hero.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register')
    expect(screen.queryByRole('link', { name: 'Open dashboard' })).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument()
    expect(document.querySelectorAll('main')).toHaveLength(1)
  })

  it('takes the visitor to the sign-in page', async () => {
    renderAt('/')
    const heading = await screen.findByRole('heading', HEADLINE)
    await userEvent.click(within(heading.closest('section')).getByRole('link', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
  })

  it('offers the dashboard to a signed-in visitor instead', async () => {
    renderAt('/', USER)
    const links = await screen.findAllByRole('link', { name: 'Open dashboard' })
    links.forEach((link) => expect(link).toHaveAttribute('href', '/dashboard'))
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument()
  })

  it('falls back to the flat picture without WebGL and logs no error', async () => {
    renderAt('/')
    await screen.findByRole('heading', HEADLINE)
    await waitFor(() => expect(document.querySelector('[data-stage]').dataset.stage).toBe('static'))
    expect(document.querySelector('[data-stage]')).toHaveAttribute('aria-hidden', 'true')
    expect(document.querySelector('canvas')).toBeNull()
    expect(errors).not.toHaveBeenCalled()
  })

  it('stays complete with reduced motion', async () => {
    vi.stubGlobal('matchMedia', motion(true))
    renderAt('/')
    await screen.findByRole('heading', HEADLINE)
    expect(document.querySelector('.lp-still')).not.toBeNull()
    expect(document.documentElement).not.toHaveClass('lenis')
    for (const name of ['First, find the vehicle.', 'Then, find its smoke.', 'How heavy is it?', 'Read the plate.']) {
      expect(screen.getByRole('heading', { name })).toBeVisible()
    }
  })

  it('states the test results and the limits word for word', async () => {
    renderAt('/')
    await screen.findByRole('heading', HEADLINE)
    const text = document.querySelector('#accuracy').textContent.replace(/\s+/g, ' ')
    expect(text).toContain(
      'In our final tests on clips the model had never seen, it found the smoke on the right vehicle in 93 of 113 smoky videos, and raised a false alarm on 4 of 294 clean ones.',
    )
    expect(text).toContain(
      'Thin or very short smoke is still hard: it misses about half of it on ordinary roads. It marks smoke, it does not measure emissions, so a person should check the result.',
    )
  })

  it('removes smooth scrolling when the visitor leaves', async () => {
    const { unmount } = renderAt('/')
    await screen.findByRole('heading', HEADLINE)
    expect(document.documentElement).toHaveClass('lenis')
    unmount()
    expect(document.documentElement).not.toHaveClass('lenis')
  })
})

it('still sends a signed-out visitor from /dashboard to the sign-in page', async () => {
  renderAt('/dashboard')
  expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
})
