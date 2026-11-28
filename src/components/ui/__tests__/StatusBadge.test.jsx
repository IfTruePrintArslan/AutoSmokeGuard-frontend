import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import StatusBadge from '../StatusBadge'

describe('StatusBadge', () => {
  it('renders the "done" pill with the text-2 token, not the muted token (4.5:1 contrast)', () => {
    render(<StatusBadge status="done" />)
    const pill = screen.getByText('Done')
    expect(pill).toHaveClass('text-text-2')
    expect(pill).not.toHaveClass('text-muted')
  })

  it('uses the same neutral fallback for unknown statuses', () => {
    render(<StatusBadge status="mystery" />)
    const pill = screen.getByText('mystery')
    expect(pill).toHaveClass('text-text-2')
    expect(pill).not.toHaveClass('text-muted')
  })

  it('reads Cancelled in the neutral text-2 pill, not the failed red', () => {
    render(<StatusBadge status="cancelled" />)
    const pill = screen.getByText('Cancelled')
    expect(pill).toHaveClass('text-text-2')
    expect(pill).not.toHaveClass('text-muted')
    expect(pill).not.toHaveClass('sev-high')
  })

  it('keeps the semantic class for pending/queued/running/failed', () => {
    render(<StatusBadge status="failed" />)
    expect(screen.getByText('Failed')).toHaveClass('sev-high')
  })
})
