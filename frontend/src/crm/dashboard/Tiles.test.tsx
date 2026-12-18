import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import type { Dashboard } from '@/crm/api'
import { Tiles } from './Tiles'

function dashboard(tiles: Partial<Dashboard['tiles']> = {}): Dashboard {
  return {
    today: '2026-12-10',
    tiles: {
      won_this_month: 48_000,
      won_last_12_months: 1_250_000,
      deals_won_last_12_months: 31,
      open_pipeline: 640_500,
      open_deals: 1,
      expected_revenue: 212_000,
      win_rate: 62,
      won_last_90_days: 8,
      lost_last_90_days: 5,
      overdue_follow_ups: 3,
      oldest_overdue: '2026-11-28',
      ...tiles,
    },
    months: [],
    pipeline_by_stage: [],
    overdue: [],
    upcoming: [],
    recent: [],
  }
}

function figure(id: string) {
  return screen.getByTestId(`tile-${id}-figure`)
}

test('the tiles show short figures, with the full amount on hover', () => {
  render(<Tiles dashboard={dashboard()} />)
  expect(figure('won-this-month')).toHaveTextContent('$48K')
  expect(figure('won-this-month')).toHaveAttribute('title', '$48,000')
  expect(screen.getByTestId('tile-won-this-month')).toHaveTextContent('December, in progress')
  expect(figure('won-last-12-months')).toHaveTextContent('$1.25M')
  expect(screen.getByTestId('tile-won-last-12-months')).toHaveTextContent('31 deals won')
  expect(figure('open-pipeline')).toHaveAttribute('title', '$640,500')
  expect(screen.getByTestId('tile-open-pipeline')).toHaveTextContent('1 open deal')
  expect(figure('expected-revenue')).toHaveTextContent('$212K')
})

test('win rate and overdue follow-ups when there are some', () => {
  render(<Tiles dashboard={dashboard()} />)
  expect(figure('win-rate')).toHaveTextContent('62%')
  expect(screen.getByTestId('tile-win-rate')).toHaveTextContent('8 won, 5 lost')
  expect(figure('overdue')).toHaveTextContent('3')
  expect(figure('overdue')).toHaveClass('text-alert-text')
  expect(screen.getByTestId('tile-overdue')).toHaveTextContent('Oldest due 28 Nov')
})

test('win rate and overdue follow-ups when there are none', () => {
  render(
    <Tiles
      dashboard={dashboard({
        win_rate: null,
        won_last_90_days: 0,
        lost_last_90_days: 0,
        overdue_follow_ups: 0,
        oldest_overdue: null,
      })}
    />,
  )
  expect(figure('win-rate')).toHaveTextContent('–')
  expect(screen.getByTestId('tile-win-rate')).toHaveTextContent('No deals closed')
  expect(figure('overdue')).toHaveTextContent('0')
  expect(figure('overdue')).not.toHaveClass('text-alert-text')
  expect(screen.getByTestId('tile-overdue')).toHaveTextContent('All caught up')
})
