import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter } from 'react-router-dom'
import RegisterPage from '../RegisterPage'
import authReducer from '../../features/auth/authSlice'
import * as api from '../../lib/api'

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual('../../lib/api')
  return { ...actual, apiGet: vi.fn(), apiPost: vi.fn() }
})

function renderRegisterPage() {
  const store = configureStore({ reducer: { auth: authReducer } })
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/register']}>
        <RegisterPage />
      </MemoryRouter>
    </Provider>
  )
}

describe('RegisterPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('has no "Continue with Google" button (dead control removed, D27)', () => {
    renderRegisterPage()
    expect(screen.queryByRole('button', { name: /google/i })).not.toBeInTheDocument()
  })

  it('announces a server field error via role="alert" wired to aria-describedby (D22)', async () => {
    api.apiPost.mockRejectedValueOnce(
      new api.ApiError({
        status: 400,
        code: 'validation_error',
        detail: 'Validation failed.',
        errors: { full_name: ['This field is required.'] },
      })
    )
    const user = userEvent.setup()
    renderRegisterPage()

    // A valid name so client-side validation passes and the request
    // actually reaches the (mocked) server, whose `full_name` field error
    // this form maps back onto the "Name" input.
    await user.type(screen.getByLabelText('Name'), 'Someone Valid')
    await user.type(screen.getByLabelText('Email'), 'newperson@transport.gov.pk')
    await user.type(screen.getByLabelText('Password'), 'Passw0rd123')
    await user.type(screen.getByLabelText('Confirm password'), 'Passw0rd123')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/this field is required/i)
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-describedby', alert.id)
  })

  it('announces a client-side validation error (weak password) via role="alert" (D22)', async () => {
    const user = userEvent.setup()
    renderRegisterPage()

    await user.type(screen.getByLabelText('Name'), 'Weak Password')
    await user.type(screen.getByLabelText('Email'), 'weak@transport.gov.pk')
    await user.type(screen.getByLabelText('Password'), 'short1')
    await user.type(screen.getByLabelText('Confirm password'), 'short1')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/at least 8 characters/i)
    expect(api.apiPost).not.toHaveBeenCalled()
  })

  it('autofocuses the name field', () => {
    renderRegisterPage()
    expect(screen.getByLabelText('Name')).toHaveFocus()
  })

  it('says how long an hourly 429 really lasts', async () => {
    api.apiPost.mockRejectedValueOnce(
      new api.ApiError({ status: 429, code: 'throttled', detail: 'Request was throttled. Expected available in 3300 seconds.' })
    )
    const user = userEvent.setup()
    renderRegisterPage()
    await user.type(screen.getByLabelText('Name'), 'Hamza Khan')
    await user.type(screen.getByLabelText('Email'), 'hamza@transport.gov.pk')
    await user.type(screen.getByLabelText('Password'), 'Passw0rd123')
    await user.type(screen.getByLabelText('Confirm password'), 'Passw0rd123')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(await screen.findByText(/too many sign-up attempts.*about 55 minutes/i)).toBeInTheDocument()

    await user.type(screen.getByLabelText('Name'), 'x')
    expect(screen.queryByText(/too many sign-up attempts/i)).not.toBeInTheDocument()
  })

  it('does not validate untouched fields on blur; validates after typing; submit shows all', async () => {
    const user = userEvent.setup()
    renderRegisterPage()
    await user.click(document.body)
    expect(screen.queryByText(/name is required/i)).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Email'), 'nope')
    await user.tab()
    expect(await screen.findByText(/valid email/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(screen.getByText(/name is required/i)).toBeInTheDocument()
  })
})
