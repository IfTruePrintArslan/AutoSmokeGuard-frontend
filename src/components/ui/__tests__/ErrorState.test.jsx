import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ErrorState from '../ErrorState'

describe('ErrorState', () => {
  it('renders a title, message and retry', () => {
    const onRetry = vi.fn()
    render(<ErrorState title="Couldn't load the dashboard" message="Something went wrong on our side." onRetry={onRetry} />)
    expect(screen.getByRole('heading', { name: "Couldn't load the dashboard" })).toBeInTheDocument()
    expect(screen.getByText('Something went wrong on our side.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('keeps raw detail behind a Details toggle and omits it when redundant', () => {
    const { rerender } = render(<ErrorState message="Friendly." details="Server exploded" />)
    expect(screen.getByText('Details')).toBeInTheDocument()
    expect(screen.getByText('Server exploded')).toBeInTheDocument()
    rerender(<ErrorState message="Same" details="Same" />)
    expect(screen.queryByText('Details')).not.toBeInTheDocument()
  })

  it('stays backward compatible with message-only callers', () => {
    render(<ErrorState message="Nope" />)
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.getByText('Nope')).toBeInTheDocument()
  })
})
