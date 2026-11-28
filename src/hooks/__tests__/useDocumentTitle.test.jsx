import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import AppLayout from '../../components/layout/AppLayout'
import uiReducer from '../../features/ui/uiSlice'
import authReducer from '../../features/auth/authSlice'
import analysisReducer from '../../features/analysis/analysisSlice'
import LoginPage from '../../pages/LoginPage'
import NotFoundPage from '../../pages/NotFoundPage'

function mount(path, tree) {
  const store = configureStore({ reducer: { ui: uiReducer, auth: authReducer, analysis: analysisReducer } })
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>{tree}</MemoryRouter>
    </Provider>
  )
}

describe('document.title per route (B-L7-9)', () => {
  it.each([
    ['/history', 'History · AutoSmokeGuard'],
    ['/analysis/abc', 'Analysis details · AutoSmokeGuard'],
  ])('AppLayout sets the title at %s', (path, title) => {
    mount(
      path,
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="*" element={<div />} />
        </Route>
      </Routes>
    )
    expect(document.title).toBe(title)
  })

  it('AppLayout renders a main landmark', () => {
    const { container } = mount(
      '/history',
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="*" element={<div />} />
        </Route>
      </Routes>
    )
    expect(container.querySelectorAll('main')).toHaveLength(1)
  })

  it('login and 404 pages set their own titles', () => {
    const { unmount } = mount('/login', <LoginPage />)
    expect(document.title).toBe('Sign in · AutoSmokeGuard')
    expect(document.querySelectorAll('main')).toHaveLength(1)
    unmount()
    mount('/zzz', <NotFoundPage />)
    expect(document.title).toBe('Page not found · AutoSmokeGuard')
  })
})
