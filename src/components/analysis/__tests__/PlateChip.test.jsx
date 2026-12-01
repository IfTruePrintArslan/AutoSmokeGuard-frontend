import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import PlateChip from '../PlateChip'
import { plateChipLabel } from '../../../lib/plates'

describe('PlateChip', () => {
  it.each([
    [{ status: 'read', source: 'auto' }, 'Read'],
    [{ status: 'uncertain', source: 'auto' }, 'Check'],
    [{ status: 'unreadable', source: 'auto' }, 'Unreadable'],
    [{ status: 'not_found', source: 'auto' }, 'No plate found'],
    [{ status: 'read', source: 'officer' }, 'Corrected'],
    [{ status: 'uncertain', source: 'officer' }, 'Corrected'],
  ])('labels %j as %s', (plate, label) => {
    expect(plateChipLabel(plate)).toBe(label)
    render(<PlateChip plate={plate} />)
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('never gives uncertain the same text or style as read', () => {
    const { container: a } = render(<PlateChip plate={{ status: 'read', source: 'auto' }} />)
    const { container: b } = render(<PlateChip plate={{ status: 'uncertain', source: 'auto' }} />)
    expect(a.textContent).not.toBe(b.textContent)
    expect(a.firstChild.className).not.toBe(b.firstChild.className)
  })

  it('falls back to "No plate found" without a plate', () => {
    render(<PlateChip plate={null} />)
    expect(screen.getByText('No plate found')).toBeInTheDocument()
  })
})
