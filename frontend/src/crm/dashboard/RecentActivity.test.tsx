import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Activity } from '@/crm/api'
import { renderWithProviders } from '@/test/render'
import { RecentActivity } from './RecentActivity'

function activity(id: number, changes: Partial<Activity> = {}): Activity {
  return {
    id,
    type: 'note',
    description: `Activity ${id}`,
    occurred_at: '2026-12-03T10:00:00',
    follow_up_date: null,
    done: false,
    contact_id: 7,
    contact_name: 'Ada Lovelace',
    deal_id: null,
    deal_name: null,
    organization_name: 'Northwind Ltd',
    from_stage: null,
    to_stage: null,
    created_by: 'Dana Lee',
    updated_at: '2026-11-02T09:00:00Z',
    ...changes,
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 9, 0))
})

afterEach(() => vi.useRealTimers())

test('with nothing logged, it says how to start', () => {
  renderWithProviders(<RecentActivity activities={[]} />)
  expect(screen.getByText(/Nothing logged yet/)).toBeInTheDocument()
  expect(screen.queryByTestId('recent-activity')).not.toBeInTheDocument()
})

test('each entry shows its type, description, record and when it happened', () => {
  renderWithProviders(
    <RecentActivity
      activities={[
        activity(1, {
          type: 'stage_change',
          description: 'Moved from Proposal to Negotiation',
          occurred_at: '2026-12-09T15:00:00',
          contact_id: null,
          contact_name: null,
          deal_id: 3,
          deal_name: 'Northwind renewal',
        }),
        activity(2, { type: 'call', description: 'Called about pricing' }),
      ]}
    />,
  )
  const [first, second] = screen.getAllByTestId('recent-activity')
  expect(within(first).getByText('Stage change')).toBeInTheDocument()
  expect(within(first).getByText('Moved from Proposal to Negotiation')).toBeInTheDocument()
  expect(within(first).getByText('Yesterday')).toBeInTheDocument()
  expect(within(first).getByRole('link', { name: 'Northwind renewal' })).toHaveAttribute(
    'href',
    '/deals/3',
  )
  expect(within(second).getByText('Call')).toBeInTheDocument()
  expect(within(second).getByText('3 Dec 2026')).toBeInTheDocument()
  expect(within(second).getByRole('link', { name: 'Ada Lovelace · Northwind Ltd' })).toBeVisible()
})
