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

function renderItems(items) {
  const base = { previewUrl: null, progress: 0, error: null, retryable: false, media_id: null, type: 'video/mp4' }
  const store = configureStore({
    reducer: { upload: uploadReducer },
    preloadedState: { upload: { items: items.map((i) => ({ ...base, ...i })) } },
  })
  return render(
    <Provider store={store}>
      <UploadQueue />
    </Provider>
  )
}

describe('UploadQueue size and status labels (UX-21)', () => {
  it('formats MB with one decimal, matching KB', () => {
    renderItems([{ id: 'a', name: 'big.mp4', size: Math.round(3.17 * 1024 * 1024), status: 'queued', sub: 'Waiting to upload…' }])
    expect(screen.getByText('3.2 MB')).toBeInTheDocument()
  })

  it('formats KB with one decimal', () => {
    renderItems([{ id: 'a', name: 'still.jpg', size: Math.round(48.8 * 1024), status: 'queued', sub: 'Waiting to upload…' }])
    expect(screen.getByText('48.8 KB')).toBeInTheDocument()
  })

  it('formats GB with one decimal', () => {
    renderItems([{ id: 'a', name: 'huge.mp4', size: Math.round(1.25 * 1024 * 1024 * 1024), status: 'queued', sub: 'Waiting to upload…' }])
    expect(screen.getByText('1.3 GB')).toBeInTheDocument()
  })

  it('says "Uploaded" once per finished row (badge only, not repeated in the sub-line)', () => {
    renderItems([{ id: 'a', name: 'done.mp4', size: 2048, status: 'uploaded', sub: 'Ready for analysis', media_id: 'm1' }])
    expect(screen.getAllByText(/uploaded/i)).toHaveLength(1)
    expect(screen.getByText('Ready for analysis')).toBeInTheDocument()
  })
})
