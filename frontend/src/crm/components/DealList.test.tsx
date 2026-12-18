import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, test } from 'vitest'
import type { Deal } from '@/crm/api'
import { DealList, Detail } from './DealList'

function deal(extra: Partial<Deal> = {}): Deal {
  return {
    id: 1,
    name: 'Northwind renewal',
    organization_id: 2,
    organization_name: 'Northwind Ltd',
    contact_id: 3,
    contact_name: 'Ann Lee',
    stage: 'proposal',
    furthest_stage: 'proposal',
    value_usd: 24000,
    term_months: 12,
    tcv: 24000,
    probability: 50,
    close_date: '2027-01-15',
    position: 0,
    created_at: '2026-11-01T09:00:00',
    updated_at: '2026-11-02T09:00:00Z',
    late: false,
    on_board: true,
    ...extra,
  }
}

describe('DealList', () => {
  test('each deal with its link, people, stage, ACV and close date', () => {
    render(
      <MemoryRouter>
        <DealList
          deals={[deal(), deal({ id: 2, name: 'Contoso pilot', stage: 'new', late: true })]}
          empty="No deals."
        />
      </MemoryRouter>,
    )
    const items = within(screen.getByRole('list', { name: 'Deals' })).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByRole('link', { name: 'Northwind renewal' })).toHaveAttribute(
      'href',
      '/deals/1',
    )
    expect(items[0]).toHaveTextContent('Ann Lee · Northwind Ltd')
    expect(items[0]).toHaveTextContent('Proposal')
    expect(items[0]).toHaveTextContent('$24,000')
    expect(items[0]).toHaveTextContent('15 Jan 2027')
    expect(within(items[0]).queryByText('Late')).not.toBeInTheDocument()
    expect(within(items[1]).getByText('Late')).toBeInTheDocument()
  })

  test('the empty message when there are none', () => {
    render(<DealList deals={[]} empty="No deals at Northwind yet." />)
    expect(screen.getByText('No deals at Northwind yet.')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })
})

describe('Detail', () => {
  test('a label and its value', () => {
    render(
      <dl>
        <Detail label="Industry">Software</Detail>
      </dl>,
    )
    expect(screen.getByRole('term')).toHaveTextContent('Industry')
    expect(screen.getByRole('definition')).toHaveTextContent('Software')
  })

  test('a dash when there is no value', () => {
    render(
      <dl>
        <Detail label="Website">{''}</Detail>
      </dl>,
    )
    expect(screen.getByRole('definition')).toHaveTextContent('–')
  })
})
