import { screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Activity, Dashboard as DashboardData } from '@/crm/api'
import { mockApi, renderWithProviders } from '@/test/render'
import Dashboard from './Dashboard'

// jsdom has no layout, so give the charts a fixed size to draw into.
vi.mock('recharts', async (importOriginal) => {
  const recharts = await importOriginal<typeof import('recharts')>()
  return {
    ...recharts,
    ResponsiveContainer: ({ children }: { children: ReactNode }) => (
      <div style={{ width: 600, height: 240 }}>{children}</div>
    ),
  }
})

function makeActivity(extra: Partial<Activity> = {}): Activity {
  return {
    id: 1,
    type: 'call',
    description: 'Call Ann about renewal',
    occurred_at: '2026-12-01T10:00:00',
    follow_up_date: '2026-12-05',
    done: false,
    contact_id: 3,
    contact_name: 'Ann Lee',
    deal_id: null,
    deal_name: null,
    organization_name: 'Northwind Ltd',
    from_stage: null,
    to_stage: null,
    created_by: 'Dana Lee',
    updated_at: '2026-11-02T09:00:00Z',
    ...extra,
  }
}

const DASHBOARD: DashboardData = {
  today: '2026-12-09',
  tiles: {
    won_this_month: 25000,
    won_last_12_months: 480000,
    deals_won_last_12_months: 20,
    open_pipeline: 900000,
    open_deals: 40,
    expected_revenue: 310000,
    win_rate: 0.4,
    won_last_90_days: 4,
    lost_last_90_days: 6,
    overdue_follow_ups: 1,
    oldest_overdue: '2026-12-05',
  },
  months: [
    { month: '2026-11', revenue: 60000, deals: 3, in_progress: false },
    { month: '2026-12', revenue: 25000, deals: 1, in_progress: true },
  ],
  pipeline_by_stage: [
    { stage: 'new', value: 200000, expected: 20000, count: 10 },
    { stage: 'qualified', value: 300000, expected: 75000, count: 12 },
  ],
  overdue: [makeActivity()],
  upcoming: [
    makeActivity({ id: 2, description: 'Send Bob the proposal', follow_up_date: '2026-12-12' }),
  ],
  recent: [makeActivity({ id: 5, type: 'note', description: 'Met the board' })],
}

const FUNNEL = {
  start: '2026-10-01',
  end: '2026-12-31',
  rows: ['new', 'qualified', 'proposal', 'negotiation', 'won'].map((stage) => ({
    stage,
    count: 0,
    value: 0,
    share_to_next: null,
  })),
  lost_count: 0,
  lost_value: 0,
}

afterEach(() => vi.unstubAllGlobals())

describe('Dashboard', () => {
  test('shows loading, then the date and every panel', async () => {
    mockApi({ 'GET /dashboard': DASHBOARD, 'GET /funnel': FUNNEL })
    renderWithProviders(<Dashboard />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
    expect(screen.getByText('Wednesday 9 December 2026')).toBeInTheDocument()
    for (const panel of [
      'Revenue won',
      'Deals won',
      'Sales funnel',
      'Open pipeline by stage',
      'Follow-ups',
      'Recent activity',
    ]) {
      expect(screen.getByRole('heading', { name: panel })).toBeInTheDocument()
    }
    expect(screen.getByText('Revenue won this month')).toBeInTheDocument()
    expect(screen.getByText('Call Ann about renewal')).toBeInTheDocument()
    expect(screen.getByText('Send Bob the proposal')).toBeInTheDocument()
    expect(screen.getByText('Met the board')).toBeInTheDocument()
  })

  test('a failed load shows the error', async () => {
    mockApi({})
    renderWithProviders(<Dashboard />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Not found')
  })
})
