import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useEffect } from 'react'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import Toaster from '../Toast'
import uiReducer, { pushToast } from '../../../features/ui/uiSlice'

const nav = {}
function Nav() {
  const navigate = useNavigate()
  useEffect(() => {
    nav.to = navigate
  })
  return null
}

function setup() {
  const store = configureStore({ reducer: { ui: uiReducer } })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/history']}>
        <Nav />
        <Toaster />
      </MemoryRouter>
    </Provider>
  )
  return store
}

describe('Toaster', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('auto-dismisses after its duration', () => {
    const store = setup()
    act(() => { store.dispatch(pushToast({ message: 'Saved', duration: 4000 })) })
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    act(() => { vi.advanceTimersByTime(4100) })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('keeps error toasts until dismissed with the close button', () => {
    const store = setup()
    act(() => { store.dispatch(pushToast({ message: 'Save failed', variant: 'error' })) })
    act(() => { vi.advanceTimersByTime(60000) })
    expect(screen.getByRole('alert')).toHaveTextContent('Save failed')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('pauses the timer while hovered and resumes on leave (UX-13)', () => {
    const store = setup()
    act(() => { store.dispatch(pushToast({ message: 'Saved', duration: 4000 })) })
    const toast = screen.getByRole('status')
    fireEvent.mouseEnter(toast)
    act(() => { vi.advanceTimersByTime(10000) })
    expect(screen.getByRole('status')).toBeInTheDocument()
    fireEvent.mouseLeave(toast)
    act(() => { vi.advanceTimersByTime(4100) })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('pauses the timer while focus is inside the toast (UX-13)', () => {
    const store = setup()
    act(() => { store.dispatch(pushToast({ message: 'Saved', duration: 4000 })) })
    const toast = screen.getByRole('status')
    fireEvent.focus(screen.getByRole('button', { name: 'Dismiss notification' }))
    act(() => { vi.advanceTimersByTime(10000) })
    expect(toast).toBeInTheDocument()
    fireEvent.blur(screen.getByRole('button', { name: 'Dismiss notification' }))
    act(() => { vi.advanceTimersByTime(4100) })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('dismisses a toast raised on one page when the user navigates elsewhere (UX-13)', () => {
    const store = setup()
    act(() => { store.dispatch(pushToast({ message: 'Analysis deleted.', duration: 60000 })) })
    expect(screen.getByRole('status')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(1000) })
    act(() => { nav.to('/settings') })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('keeps a toast pushed in the same batch as the navigation (e.g. "Started 3 analyses")', () => {
    const store = setup()
    act(() => {
      store.dispatch(pushToast({ message: 'Started 3 analyses.', duration: 60000 }))
      nav.to('/analysis')
    })
    expect(screen.getByRole('status')).toHaveTextContent('Started 3 analyses.')
  })

  it('shows at most 3 toasts, dropping the oldest', () => {
    const store = setup()
    act(() => {
      for (const m of ['one', 'two', 'three', 'four']) store.dispatch(pushToast({ message: m, duration: 60000 }))
    })
    const shown = screen.getAllByRole('status').map((n) => n.textContent)
    expect(shown).toHaveLength(3)
    expect(shown.join('|')).not.toMatch(/one/)
  })

  it('is anchored bottom-centre so it does not sit on the right-hand table action column', () => {
    const store = setup()
    act(() => { store.dispatch(pushToast({ message: 'Hi' })) })
    const wrap = screen.getByRole('status').parentElement
    expect(wrap.className).toMatch(/bottom-/)
    expect(wrap.className).not.toMatch(/\bright-\d/)
    expect(wrap.className).toMatch(/pointer-events-none/)
  })
})
