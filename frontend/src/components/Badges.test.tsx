import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { LateBadge, STATUS_LABELS, StageBadge, StatusBadge } from './Badges'

describe('StageBadge', () => {
  test("the stage's label on its color", () => {
    render(<StageBadge stage="negotiation" />)
    const badge = screen.getByText('Negotiation')
    expect(badge.style.background).toBe('var(--color-cerulean)')
    expect(badge.style.color).toBe('rgb(255, 255, 255)')
  })

  test('Won is the Ink token with On ink text, so it follows the mode', () => {
    render(<StageBadge stage="won" />)
    const badge = screen.getByText('Won')
    expect(badge.style.background).toBe('var(--color-ink)')
    expect(badge.style.color).toBe('var(--color-on-ink)')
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
  expect(screen.getByText('Late')).toHaveClass('bg-alert-badge', 'text-white')
})
