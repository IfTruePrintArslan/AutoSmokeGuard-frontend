import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import EmptyState from '../EmptyState'

describe('EmptyState heading level', () => {
  it('defaults to h2 so it follows the page h1 without skipping a level', () => {
    render(<EmptyState title="Nothing here" />)
    expect(screen.getByRole('heading', { level: 2, name: 'Nothing here' })).toBeInTheDocument()
  })

  it('can render as h1 when it is the only content on the page', () => {
    render(<EmptyState title="Analysis not found" as="h1" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Analysis not found' })).toBeInTheDocument()
  })
})
