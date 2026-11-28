import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import useRefetchOnMediaError from '../useRefetchOnMediaError'

// Signed media URLs expire (backend common/media_signing.py). An <img> whose
// link expired while the page sat open must recover by refetching once —
// and a genuinely broken image must never turn into a refetch loop.

describe('useRefetchOnMediaError', () => {
  it('refetches once for a failed URL', () => {
    const refetch = vi.fn()
    const { result } = renderHook(() => useRefetchOnMediaError(refetch))

    result.current('/media/a.jpg?exp=1&sig=x')
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('never refetches twice for the same URL (no loop on a truly broken image)', () => {
    const refetch = vi.fn()
    const { result } = renderHook(() => useRefetchOnMediaError(refetch))

    result.current('/media/a.jpg?exp=1&sig=x')
    result.current('/media/a.jpg?exp=1&sig=x')
    result.current('/media/a.jpg?exp=1&sig=x')
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('gives a freshly signed URL its own single try', () => {
    const refetch = vi.fn()
    const { result } = renderHook(() => useRefetchOnMediaError(refetch))

    result.current('/media/a.jpg?exp=1&sig=old')
    result.current('/media/a.jpg?exp=2&sig=new')
    result.current('/media/a.jpg?exp=2&sig=new')
    expect(refetch).toHaveBeenCalledTimes(2)
  })

  it('ignores an empty URL', () => {
    const refetch = vi.fn()
    const { result } = renderHook(() => useRefetchOnMediaError(refetch))

    result.current('')
    result.current(null)
    result.current(undefined)
    expect(refetch).not.toHaveBeenCalled()
  })

  it('remembers tried URLs across re-renders and calls the latest refetch', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { result, rerender } = renderHook(({ refetch }) => useRefetchOnMediaError(refetch), {
      initialProps: { refetch: first },
    })

    result.current('/media/a.jpg?exp=1&sig=x')
    rerender({ refetch: second })
    result.current('/media/a.jpg?exp=1&sig=x')
    result.current('/media/b.jpg?exp=1&sig=y')

    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })
})
