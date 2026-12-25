import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import AppLayout from '../AppLayout'
import authReducer from '../../../features/auth/authSlice'
import uiReducer from '../../../features/ui/uiSlice'
import analysisReducer from '../../../features/analysis/analysisSlice'

vi.mock('../../../lib/api', async () => {
  const actual = await vi.importActual('../../../lib/api')
  return { ...actual, apiGet: vi.fn().mockResolvedValue({ results: [] }) }
})

function setup() {
  const store = configureStore({ reducer: { auth: authReducer, ui: uiReducer, analysis: analysisReducer } })
  const router = createMemoryRouter(
    [{ element: <AppLayout />, children: [{ path: '/dashboard', element: <p>d</p> }, { path: '/history', element: <p>h</p> }] }],
    { initialEntries: ['/dashboard'] }
  )
  render(
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>
  )
  const main = () => document.querySelector('main')
  // Both scroll containers: <main> on desktop, the document on phones.
  const scroll = (y) => {
    main().scrollTop = y
    document.documentElement.scrollTop = y
    fireEvent.scroll(main())
  }
  const at = () => [main().scrollTop, document.documentElement.scrollTop]
  const go = (to, options) => act(async () => { await router.navigate(to, options) })
  return { scroll, at, go }
}

describe('scroll position across routes', () => {
  it('starts a newly opened page at the top and restores it on browser back', async () => {
    const { scroll, at, go } = setup()
    scroll(500)
    await go('/history')
    expect(at()).toEqual([0, 0])
    scroll(120)
    await go(-1)
    expect(at()).toEqual([500, 500])
    await go(1)
    expect(at()).toEqual([120, 120])
  })

  it('leaves the position alone when only the query changes', async () => {
    const { scroll, at, go } = setup()
    await go('/history')
    scroll(300)
    await go('/history?page=2', { replace: true })
    expect(at()).toEqual([300, 300])
    await go('/dashboard')
    await go(-1)
    expect(at()).toEqual([300, 300])
  })
})
