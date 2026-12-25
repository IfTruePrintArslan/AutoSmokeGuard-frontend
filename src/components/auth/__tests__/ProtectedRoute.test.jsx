import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import ProtectedRoute from '../ProtectedRoute'
import authReducer from '../../../features/auth/authSlice'
import * as api from '../../../lib/api'

vi.mock('../../../lib/api', async () => {
  const actual = await vi.importActual('../../../lib/api')
  return { ...actual, apiGet: vi.fn() }
})

beforeEach(() => localStorage.clear())

describe('ProtectedRoute', () => {
  it('offers a retry, not the login page, when a stored session could not be checked', async () => {
    localStorage.setItem('asg_auth', JSON.stringify({ access: 'a', refresh: 'r' }))
    api.apiGet.mockResolvedValueOnce({ email: 'a@b.com' })
    const store = configureStore({
      reducer: { auth: authReducer },
      preloadedState: {
        auth: {
          user: null, access: 'a', refresh: 'r', status: 'idle', error: null,
          fieldErrors: {}, bootstrapped: true, sessionEnded: false,
        },
      },
    })
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/private']}>
          <Routes>
            <Route path="/login" element={<p>Login page</p>} />
            <Route element={<ProtectedRoute />}>
              <Route path="/private" element={<p>Private page</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    expect(screen.queryByText('Login page')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /retry|try again/i }))
    expect(await screen.findByText('Private page')).toBeInTheDocument()
  })
})
