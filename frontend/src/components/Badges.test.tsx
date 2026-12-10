import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { LateBadge, STATUS_LABELS, StageBadge, StatusBadge } from './Badges'

describe('StageBadge', () => {
  test("the stage's label on its color", () => {
    render(<StageBadge stage="negotiation" />)
    const badge = screen.getByText('Negotiation')
    expect(badge).toHaveStyle({ background: '#118AB2', color: '#FFFFFF' })
  })

  test('Won is Midnight with white text', () => {
    render(<StageBadge stage="won" />)
    expect(screen.getByText('Won')).toHaveStyle({ background: '#073B4C', color: '#FFFFFF' })
  })
})

describe('StatusBadge', () => {
  test.each([
    ['lead', 'Lead'],
    ['qualified', 'Qualified'],
    ['customer', 'Customer'],
  ] as const)('%s reads %s', (status, label) => {
    render(<StatusBadge status={status} />)
    expect(screen.getByText(label)).toBeInTheDocument()
    expect(STATUS_LABELS[status]).toBe(label)
  })
})

test('LateBadge', () => {
  render(<LateBadge />)
  expect(screen.getByText('Late')).toHaveClass('bg-alert-text', 'text-white')
})
