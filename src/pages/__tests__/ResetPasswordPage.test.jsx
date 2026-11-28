import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter } from 'react-router-dom'
import ResetPasswordPage from '../ResetPasswordPage'
import authReducer from '../../features/auth/authSlice'
import * as api from '../../lib/api'

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return { ...actual, apiGet: vi.fn(), apiPost: vi.fn() }
})

const VALIDATE = '/api/password-reset/validate'
const CONFIRM = '/api/password-reset/confirm'

const invalidTokenError = () =>
  new api.ApiError({
    status: 400,
    code: 'invalid_reset_token',
    detail: 'This reset link is invalid or has expired.',
    errors: {},
  })

// Routes the mocked apiPost by path so the pre-check and the submit can differ.
function mockApi({ validate = async () => ({ valid: true }), confirm = async () => ({ detail: 'ok' }) } = {}) {
  api.apiPost.mockImplementation(async (path) => (path === VALIDATE ? validate() : confirm()))
}

function renderResetPasswordPage(initialEntry = '/reset-password?token=abc123') {
  const store = configureStore({ reducer: { auth: authReducer } })
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ResetPasswordPage />
      </MemoryRouter>
    </Provider>
  )
}

async function fillAndSubmit(user, pw = 'Passw0rd123') {
  await user.type(await screen.findByLabelText('New password'), pw)
  await user.type(screen.getByLabelText('Confirm new password'), pw)
  await user.click(screen.getByRole('button', { name: /^reset password$/i }))
}

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockApi()
  })

  describe('link pre-check (UX-4)', () => {
    it('sends the token to the validate endpoint and shows the form when valid', async () => {
      renderResetPasswordPage()
      expect(await screen.findByLabelText('New password')).toBeInTheDocument()
      expect(api.apiPost).toHaveBeenCalledWith(VALIDATE, { token: 'abc123' }, { auth: false })
      expect(screen.queryByRole('link', { name: /request a new link/i })).not.toBeInTheDocument()
    })

    it('shows the form-free recovery panel when the token is rejected (400)', async () => {
      mockApi({ validate: async () => { throw invalidTokenError() } })
      renderResetPasswordPage()

      const heading = await screen.findByRole('heading', { name: /invalid or has expired/i })
      await waitFor(() => expect(heading).toHaveFocus())
      expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: /request a new link/i })).toHaveAttribute('href', '/forgot-password')
    })

    it('shows the recovery panel without calling the API when there is no token', () => {
      renderResetPasswordPage('/reset-password')
      expect(screen.getByRole('alert')).toHaveTextContent(/missing a reset token/i)
      expect(screen.getByRole('link', { name: /request a new link/i })).toHaveAttribute('href', '/forgot-password')
      expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
      expect(api.apiPost).not.toHaveBeenCalled()
    })

    it('falls back to the form on a 404 from an older backend', async () => {
      mockApi({ validate: async () => { throw new api.ApiError({ status: 404, detail: 'Not found.' }) } })
      renderResetPasswordPage()
      expect(await screen.findByLabelText('New password')).toBeInTheDocument()
    })

    it('falls back to the form on a network error', async () => {
      mockApi({ validate: async () => { throw new api.ApiError({ status: 0, code: 'network_error' }) } })
      renderResetPasswordPage()
      expect(await screen.findByLabelText('New password')).toBeInTheDocument()
    })

    it('falls back to the form on a server error', async () => {
      mockApi({ validate: async () => { throw new api.ApiError({ status: 500, detail: 'boom' }) } })
      renderResetPasswordPage()
      expect(await screen.findByLabelText('New password')).toBeInTheDocument()
    })

    it('swaps the form for the same recovery panel when the submit reports an invalid token', async () => {
      mockApi({ confirm: async () => { throw invalidTokenError() } })
      const user = userEvent.setup()
      renderResetPasswordPage()
      await fillAndSubmit(user)

      const heading = await screen.findByRole('heading', { name: /invalid or has expired/i })
      await waitFor(() => expect(heading).toHaveFocus())
      expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: /request a new link/i })).toHaveAttribute('href', '/forgot-password')
    })
  })

  it('announces a client-side validation error via role="alert" wired to aria-describedby (D22)', async () => {
    const user = userEvent.setup()
    renderResetPasswordPage()

    await user.type(await screen.findByLabelText('New password'), 'short1')
    await user.type(screen.getByLabelText('Confirm new password'), 'short1')
    await user.click(screen.getByRole('button', { name: /^reset password$/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/at least 8 characters/i)
    expect(screen.getByLabelText('New password')).toHaveAttribute('aria-describedby', alert.id)
    expect(api.apiPost).not.toHaveBeenCalledWith(CONFIRM, expect.anything(), expect.anything())
  })

  it('moves focus to the first invalid field on a client validation failure (UX-3)', async () => {
    const user = userEvent.setup()
    renderResetPasswordPage()
    await user.type(await screen.findByLabelText('New password'), 'Passw0rd123')
    await user.type(screen.getByLabelText('Confirm new password'), 'Different123')
    await user.click(screen.getByRole('button', { name: /^reset password$/i }))
    await waitFor(() => expect(screen.getByLabelText('Confirm new password')).toHaveFocus())
  })

  it('moves focus to the error summary on a server error and shows friendly copy (UX-3, UX-8)', async () => {
    mockApi({ confirm: async () => { throw new api.ApiError({ status: 500, detail: 'boom' }) } })
    const user = userEvent.setup()
    renderResetPasswordPage()
    await fillAndSubmit(user)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Something went wrong on our side. Please try again in a moment.')
    expect(alert).not.toHaveTextContent(/boom/)
    await waitFor(() => expect(alert).toHaveFocus())
  })

  it('autofocuses the new-password field and clears a stale server error on edit', async () => {
    mockApi({ confirm: async () => { throw new api.ApiError({ status: 500, detail: 'boom' }) } })
    const user = userEvent.setup()
    renderResetPasswordPage()
    const field = await screen.findByLabelText('New password')
    await waitFor(() => expect(field).toHaveFocus())
    await fillAndSubmit(user)
    expect(await screen.findByText(/something went wrong/i)).toBeInTheDocument()
    await user.type(screen.getByLabelText('New password'), 'x')
    expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
  })

  it('does not validate the untouched autofocused field on blur, but does after typing', async () => {
    const user = userEvent.setup()
    renderResetPasswordPage()
    await screen.findByLabelText('New password')
    await user.click(document.body)
    expect(screen.queryByText(/password is required/i)).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('New password'), 'abc')
    await user.tab()
    expect(await screen.findByText(/at least 8/i)).toBeInTheDocument()
  })

  it('has a show/hide toggle on both password fields (UX-5)', async () => {
    const user = userEvent.setup()
    renderResetPasswordPage()
    const toggles = await screen.findAllByRole('button', { name: /show password/i })
    expect(toggles).toHaveLength(2)
    const field = screen.getByLabelText('New password')
    expect(field).toHaveAttribute('type', 'password')
    await user.click(toggles[0])
    expect(field).toHaveAttribute('type', 'text')
    expect(toggles[0]).toHaveAttribute('aria-pressed', 'true')
  })
})
