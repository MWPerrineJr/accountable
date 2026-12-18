import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Activity } from '@/crm/api'
import { mockApi, renderWithProviders } from '@/test/render'
import { FollowUps } from './FollowUps'

function followUp(id: number, changes: Partial<Activity> = {}): Activity {
  return {
    id,
    type: 'call',
    description: `Follow-up ${id}`,
    occurred_at: '2026-12-01T10:00:00',
    follow_up_date: '2026-12-12',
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

function many(count: number, firstId: number, changes: Partial<Activity> = {}): Activity[] {
  return Array.from({ length: count }, (_, i) => followUp(firstId + i, changes))
}

beforeEach(() => {
  // Only the clock is faked, so "3 days late" stays true and timers still run.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 9, 0))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('with nothing due, both groups say so', () => {
  renderWithProviders(<FollowUps overdue={[]} upcoming={[]} />)
  const overdue = screen.getByRole('region', { name: 'Overdue' })
  const upcoming = screen.getByRole('region', { name: 'Upcoming' })
  expect(within(overdue).getByText('Overdue · 0')).toBeInTheDocument()
  expect(within(overdue).getByText('Nothing overdue.')).toBeInTheDocument()
  expect(within(upcoming).getByText('Nothing due in the next 14 days.')).toBeInTheDocument()
  expect(screen.queryByTestId('follow-up')).not.toBeInTheDocument()
})

test('each follow-up shows when it is due and links to its contact or deal', () => {
  renderWithProviders(
    <FollowUps
      overdue={[followUp(1, { follow_up_date: '2026-12-07' })]}
      upcoming={[
        followUp(2, {
          follow_up_date: '2026-12-11',
          contact_id: null,
          contact_name: null,
          deal_id: 3,
          deal_name: 'Northwind renewal',
        }),
        followUp(3, { follow_up_date: '2026-12-10', organization_name: null }),
      ]}
    />,
  )
  const overdue = screen.getByRole('region', { name: 'Overdue' })
  expect(within(overdue).getByText('3 days late')).toBeInTheDocument()
  expect(
    within(overdue).getByRole('link', { name: 'Ada Lovelace · Northwind Ltd' }),
  ).toHaveAttribute('href', '/contacts/7')

  const upcoming = screen.getByRole('region', { name: 'Upcoming' })
  expect(within(upcoming).getByText('Upcoming · 2')).toBeInTheDocument()
  expect(within(upcoming).getByText('Tomorrow')).toBeInTheDocument()
  expect(within(upcoming).getByText('Today')).toBeInTheDocument()
  expect(within(upcoming).getByRole('link', { name: 'Northwind renewal' })).toHaveAttribute(
    'href',
    '/deals/3',
  )
  expect(within(upcoming).getByRole('link', { name: 'Ada Lovelace' })).toBeInTheDocument()
})

test('a long group shows four, then the rest on "Show more"', async () => {
  const user = userEvent.setup()
  renderWithProviders(<FollowUps overdue={many(6, 1)} upcoming={many(5, 20)} />)
  const overdue = screen.getByRole('region', { name: 'Overdue' })
  expect(within(overdue).getAllByTestId('follow-up')).toHaveLength(4)
  expect(screen.getByRole('button', { name: 'Show 1 more upcoming' })).toBeInTheDocument()

  await user.click(within(overdue).getByRole('button', { name: 'Show 2 more overdue' }))
  expect(within(overdue).getAllByTestId('follow-up')).toHaveLength(6)
  expect(within(overdue).queryByRole('button', { name: /Show/ })).not.toBeInTheDocument()
})

test('ticking a follow-up marks it done', async () => {
  const user = userEvent.setup()
  const fetchMock = mockApi({ 'PATCH /activities/4': followUp(4, { done: true }) })
  renderWithProviders(<FollowUps overdue={[followUp(4)]} upcoming={[]} />)
  await user.click(screen.getByRole('checkbox', { name: 'Done: Follow-up 4' }))
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/activities/4',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ done: true }) }),
    ),
  )
})
