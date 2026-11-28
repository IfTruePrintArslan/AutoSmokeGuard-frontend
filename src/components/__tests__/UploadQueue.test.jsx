import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import UploadQueue from '../UploadQueue'
import uploadReducer from '../../features/upload/uploadSlice'

vi.mock('../../features/upload/uploadSlice', async () => {
  const actual = await vi.importActual('../../features/upload/uploadSlice')
  return { ...actual, getClientFile: vi.fn(() => new File(['x'], 'a.jpg')) }
})

function renderQueue(item) {
  const base = { id: 'c1', name: 'a.jpg', size: 1, type: 'image/jpeg', previewUrl: null, progress: 0, sub: '', media_id: null }
  const store = configureStore({
    reducer: { upload: uploadReducer },
    preloadedState: { upload: { items: [{ ...base, status: 'rejected', ...item }] } },
  })
  return render(
    <Provider store={store}>
      <UploadQueue />
    </Provider>
  )
}

describe('UploadQueue retry (B-L2-1)', () => {
  it('offers Retry for a transient failure', () => {
    renderQueue({ error: 'Network error', retryable: true })
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('shows only the reason and Remove for a permanent rejection', () => {
    renderQueue({ error: 'File is empty.', retryable: false })
    expect(screen.getByText(/File is empty\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /remove a\.jpg/i })).toBeInTheDocument()
  })
})
