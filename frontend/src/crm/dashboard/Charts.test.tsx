import { render, screen, within } from '@testing-library/react'
import { cloneElement, type ReactElement } from 'react'
import { expect, test, vi } from 'vitest'
import type { MonthWon, StagePipeline } from '@/crm/api'
import { DealsWonChart, PipelineByStage, RevenueChart } from './Charts'

// jsdom has no layout, so ResponsiveContainer would measure 0×0 and draw nothing. A fixed
// size lets Recharts draw the marks and labels.
vi.mock('recharts', async (importOriginal) => {
  const recharts = await importOriginal<typeof import('recharts')>()
  return {
    ...recharts,
    ResponsiveContainer: ({ children }: { children: ReactElement<object> }) =>
      cloneElement(children, { width: 800, height: 260 } as object),
  }
})

const REVENUE = [12_000, 30_000, 0, 48_000, 25_000, 60_000, 41_000, 18_000, 52_000, 33_000, 70_000]

function months(lastRevenue: number): MonthWon[] {
  const finished = REVENUE.map((revenue, i) => ({
    month: `2026-${String(i + 1).padStart(2, '0')}`,
    revenue,
    deals: i % 4,
    in_progress: false,
  }))
  return [...finished, { month: '2026-12', revenue: lastRevenue, deals: 2, in_progress: true }]
}

test('the revenue chart names each month and marks the current one in progress', () => {
  render(<RevenueChart months={months(45_000)} />)
  const chart = screen.getByTestId('revenue-chart')
  expect(within(chart).getByText('Jan')).toBeInTheDocument()
  expect(within(chart).getByText('Dec')).toBeInTheDocument()
  expect(within(chart).getByText('In progress')).toHaveAttribute('text-anchor', 'middle')
  expect(within(chart).getByText('$80K')).toBeInTheDocument()
  expect(screen.getByText('Revenue won', { selector: 'h2' })).toBeInTheDocument()
})

test('a low in-progress month puts its label beside the point', () => {
  render(<RevenueChart months={months(1_000)} />)
  const label = within(screen.getByTestId('revenue-chart')).getByText('In progress')
  expect(label).toHaveAttribute('text-anchor', 'end')
})

test('the revenue chart still draws when nothing has been won', () => {
  const none = months(0).map((m) => ({ ...m, revenue: 0, deals: 0 }))
  render(<RevenueChart months={none} />)
  expect(within(screen.getByTestId('revenue-chart')).getByText('Jun')).toBeInTheDocument()
})

test('the deals won chart labels each bar with its count', () => {
  const { container } = render(<DealsWonChart months={months(45_000)} />)
  const chart = screen.getByTestId('deals-won-chart')
  // Month initials, such as J for January, under the bars.
  expect(within(chart).getAllByText('J')).toHaveLength(3)
  expect(within(chart).getAllByText('3').length).toBeGreaterThan(0)
  // The current month's bar is hatched, the rest are solid.
  expect(container.querySelectorAll('[fill="url(#in-progress-hatch)"]')).toHaveLength(1)
})

test('open pipeline by stage shows each open stage with its value and expected revenue', () => {
  const stages: StagePipeline[] = [
    { stage: 'new', value: 120_000, expected: 12_000, count: 4 },
    { stage: 'qualified', value: 80_000, expected: 20_000, count: 3 },
    { stage: 'proposal', value: 60_000, expected: 30_000, count: 2 },
    { stage: 'negotiation', value: 40_000, expected: 30_000, count: 1 },
  ]
  render(<PipelineByStage stages={stages} />)
  const chart = screen.getByTestId('pipeline-by-stage')
  for (const label of ['New', 'Qualified', 'Proposal', 'Negotiation'])
    expect(within(chart).getByText(label)).toBeInTheDocument()
  expect(within(chart).getByText('$120K')).toBeInTheDocument()
  expect(within(chart).getByText('$12K')).toBeInTheDocument()
  expect(screen.getByText('Expected')).toBeInTheDocument()
})
