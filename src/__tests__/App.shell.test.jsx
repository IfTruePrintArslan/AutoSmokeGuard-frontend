import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import authReducer from '../features/auth/authSlice'
import uiReducer from '../features/ui/uiSlice'
import analysisReducer from '../features/analysis/analysisSlice'

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual('../lib/api')
  return { ...actual, apiGet: vi.fn().mockResolvedValue({ results: [] }) }
})

function renderAt(path, user) {
  const store = configureStore({
    reducer: { auth: authReducer, ui: uiReducer, analysis: analysisReducer },
    preloadedState: {
      auth: {
        user, access: user ? 't' : null, refresh: null, status: 'idle', error: null,
        fieldErrors: {}, bootstrapped: true, sessionEnded: false,
      },
    },
  })
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </Provider>
  )
}

const USER = { user_id: 'u1', email: 'u1@test.local', full_name: 'Test User', role: 'user' }

describe('404 route (UX-15)', () => {
  it('renders inside the app shell for a signed-in user', async () => {
    renderAt('/nope/really', USER)
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to dashboard' })).toBeInTheDocument()
    // only one main landmark
    expect(document.querySelectorAll('main')).toHaveLength(1)
    expect(document.querySelector('main#main')).not.toBeNull()
  })

  it('stays standalone (no sidebar) when signed out', async () => {
    renderAt('/nope/really', null)
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument()
    expect(document.querySelectorAll('main')).toHaveLength(1)
  })
})

describe('desktop scrolling', () => {
  // The shell is h-screen + overflow-hidden on desktop, so <main> is the only
  // thing that can scroll. Exact class tokens: a missing space disables both.
  it('makes the main landmark the scroll container', async () => {
    renderAt('/nope', USER)
    await screen.findByRole('heading', { name: 'Page not found' })
    expect(document.querySelector('main#main')).toHaveClass('outline-none', 'min-[769px]:overflow-auto', 'relative')
  })
})

describe('skip link (UX-9)', () => {
  it('is the first focusable element and targets the main landmark', async () => {
    renderAt('/nope', USER)
    await screen.findByRole('heading', { name: 'Page not found' })
    const skip = screen.getByRole('link', { name: 'Skip to main content' })
    expect(skip).toHaveAttribute('href', '#main')
    const focusables = document.querySelectorAll('a[href], button:not(:disabled), input, select, textarea, [tabindex]:not([tabindex="-1"])')
    expect(focusables[0]).toBe(skip)
    const main = document.querySelector('main')
    expect(main).toHaveAttribute('id', 'main')
    expect(main).toHaveAttribute('tabindex', '-1')
  })
})
