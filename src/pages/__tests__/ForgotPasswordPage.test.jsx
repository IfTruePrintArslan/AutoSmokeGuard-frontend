import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter } from 'react-router-dom'
import ForgotPasswordPage from '../ForgotPasswordPage'
import authReducer from '../../features/auth/authSlice'
import * as api from '../../lib/api'

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return { ...actual, apiGet: vi.fn(), apiPost: vi.fn() }
})

function renderForgotPasswordPage() {
  const store = configureStore({ reducer: { auth: authReducer } })
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/forgot-password']}>
        <ForgotPasswordPage />
      </MemoryRouter>
    </Provider>
  )
}

describe('ForgotPasswordPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('announces an invalid-email error via role="alert" wired to aria-describedby (D22)', async () => {
    const user = userEvent.setup()
    renderForgotPasswordPage()

    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.click(screen.getByRole('button', { name: /send reset link/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/enter a valid email address/i)
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-describedby', alert.id)
    expect(api.apiPost).not.toHaveBeenCalled()
  })

  it('announces a rejected request via role="alert" (D22)', async () => {
    api.apiPost.mockRejectedValueOnce(
      new api.ApiError({
        status: 429,
        code: 'throttled',
        detail: 'Request was throttled. Expected available in 43 seconds.',
      })
    )
    const user = userEvent.setup()
    renderForgotPasswordPage()

    await user.type(screen.getByLabelText('Email'), 'hamza@transport.gov.pk')
    await user.click(screen.getByRole('button', { name: /send reset link/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/too many requests/i)
  })

  it('autofocuses the email field and states an accurate hourly wait', async () => {
    api.apiPost.mockRejectedValueOnce(
      new api.ApiError({ status: 429, code: 'throttled', detail: 'Request was throttled. Expected available in 3300 seconds.' })
    )
    const user = userEvent.setup()
    renderForgotPasswordPage()
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveFocus())
    await user.type(screen.getByLabelText('Email'), 'hamza@transport.gov.pk')
    await user.click(screen.getByRole('button', { name: /send reset link/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/about 55 minutes/i)
  })

  it('does not validate the untouched autofocused field on blur, but does after typing', async () => {
    const user = userEvent.setup()
    renderForgotPasswordPage()
    await user.click(document.body)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Email'), 'nope')
    await user.tab()
    expect(await screen.findByRole('alert')).toHaveTextContent(/valid email/i)
  })

  it('moves focus to the email field on invalid input (UX-3)', async () => {
    const user = userEvent.setup()
    renderForgotPasswordPage()
    await user.click(screen.getByRole('button', { name: /send reset link/i }))
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveFocus())
  })

  it('maps an empty-body 500 to friendly copy and focuses the field (UX-3, UX-8)', async () => {
    api.apiPost.mockRejectedValueOnce(new api.ApiError({ status: 500 }))
    const user = userEvent.setup()
    renderForgotPasswordPage()
    await user.type(screen.getByLabelText('Email'), 'a@b.co')
    await user.click(screen.getByRole('button', { name: /send reset link/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side. Please try again in a moment.')
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveFocus())
  })

  it('does not claim delivery for any address (UX-8) and uses a neutral placeholder (UX-6)', async () => {
    api.apiPost.mockResolvedValueOnce({ detail: 'ok' })
    const user = userEvent.setup()
    renderForgotPasswordPage()
    expect(screen.getByLabelText('Email')).toHaveAttribute('placeholder', 'you@example.com')
    await user.type(screen.getByLabelText('Email'), 'a@b.co')
    await user.click(screen.getByRole('button', { name: /send reset link/i }))
    expect(await screen.findByText(/if an account exists for/i)).toHaveTextContent('a@b.co')
  })
})
