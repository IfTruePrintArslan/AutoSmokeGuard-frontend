import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import PlateChip from '../PlateChip'
import PlateCell from '../PlateCell'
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

  it.each([null, { status: 'skipped', source: 'auto' }, { status: 'mystery', source: 'auto' }, {}])(
    'renders no chip when the plate was not checked (%j)',
    (plate) => {
      const { container } = render(<PlateChip plate={plate} />)
      expect(container).toBeEmptyDOMElement()
      expect(plateChipLabel(plate)).toBe('')
      expect(screen.queryByText('No plate found')).not.toBeInTheDocument()
    }
  )
})

describe('PlateCell', () => {
  it('shows a plain dash with a screen-reader note for a skipped plate', () => {
    render(<PlateCell plate={{ status: 'skipped', source: 'auto', display: '' }} />)
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByText('Plate not checked')).toBeInTheDocument()
    expect(screen.queryByText(/No plate found|Read|Check/)).not.toBeInTheDocument()
  })
  it('shows plate and chip when checked', () => {
    render(<PlateCell plate={{ status: 'read', source: 'auto', display: 'LEA-1234' }} />)
    expect(screen.getByText('LEA-1234')).toBeInTheDocument()
    expect(screen.getByText('Read')).toBeInTheDocument()
  })
})
