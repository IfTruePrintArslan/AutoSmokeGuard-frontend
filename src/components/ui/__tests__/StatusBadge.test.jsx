import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import StatusBadge from '../StatusBadge'

describe('StatusBadge cancelled', () => {
  it('reads Cancelled in the neutral pill, not the failed red', () => {
    render(<StatusBadge status="cancelled" />)
    const pill = screen.getByText('Cancelled').closest('span')
    expect(pill.className).toContain('text-muted')
    expect(pill.className).not.toContain('sev-high')
  })
  it('keeps failed red', () => {
    render(<StatusBadge status="failed" />)
    expect(screen.getByText('Failed').closest('span').className).toContain('sev-high')
  })
})
