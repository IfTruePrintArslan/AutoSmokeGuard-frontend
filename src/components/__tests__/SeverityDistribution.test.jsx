import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import SeverityDistribution from '../SeverityDistribution'

const data = [
  { key: 'low', label: 'Low', value: 1000000, pct: 81, color: '#4ade80' },
  { key: 'high', label: 'High', value: 234000, pct: 19, color: '#f87171' },
]

describe('SeverityDistribution', () => {
  it('compacts a huge centre total and keeps the full figure in a title', () => {
    render(<SeverityDistribution data={data} total={1234000} unitLabel="flagged analyses" />)
    const centre = screen.getByTitle(/1\D234\D000/)
    expect(centre.textContent).toMatch(/1\.2/)
    expect(centre.textContent.length).toBeLessThanOrEqual(5)
    expect(screen.getByText('flagged analyses')).toBeInTheDocument()
  })

  it('uses thousands separators in the legend and the label', () => {
    render(<SeverityDistribution data={data} total={1234000} />)
    expect(screen.getByText(/1\D000\D000/, { selector: 'b' })).toBeInTheDocument()
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/Low 1\D000\D000/)
  })

  it('does not stretch or centre the donut area in a tall parent', () => {
    const { container } = render(
      <div style={{ height: 5000 }}>
        <SeverityDistribution data={data} total={5} />
      </div>
    )
    const area = screen.getByRole('img')
    expect(area.className).not.toMatch(/flex-1/)
    expect(area.style.height).toBe('216px')
    expect(container.firstChild.firstChild.className).not.toMatch(/\bh-full\b/)
  })

  it('gives the empty state its own spacing and centres it in the card height', () => {
    render(<SeverityDistribution data={[]} total={0} emptyLabel="No smoke detected" className="h-[170px]" />)
    const empty = screen.getByText('No smoke detected')
    expect(empty.className).toMatch(/py-6/)
    expect(empty.className).toMatch(/flex-1/)
    expect(empty.className).toMatch(/items-center/)
    expect(empty.className).toMatch(/justify-center/)
  })
})
