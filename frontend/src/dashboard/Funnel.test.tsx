import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { Funnel } from './Funnel'

const EMPTY_FUNNEL = {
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

function renderFunnel() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(EMPTY_FUNNEL), { headers: { 'Content-Type': 'application/json' } })),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <Funnel today={new Date(2026, 11, 9)} />
    </QueryClientProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

function choices(): string[] {
  return screen.getAllByRole('radio').map((radio) => radio.textContent ?? '')
}

test('opens on the current quarter, with Previous and Next', () => {
  renderFunnel()
  expect(choices()).toEqual(['Month', 'Quarter', 'Half-year', 'Year'])
  expect(screen.getByRole('radio', { name: 'Quarter' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByTestId('funnel-period')).toHaveTextContent('1 October – 31 December 2026')
  expect(screen.getByRole('button', { name: 'Previous period' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Next period' })).toBeDisabled()
})

test('the Rolling switch changes the choices and hides Previous and Next', async () => {
  const user = userEvent.setup()
  renderFunnel()
  await user.click(screen.getByRole('switch', { name: 'Rolling' }))
  expect(choices()).toEqual(['30 days', '90 days', '180 days', '365 days'])
  expect(screen.queryByRole('button', { name: 'Previous period' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Next period' })).not.toBeInTheDocument()
  expect(screen.getByTestId('funnel-period')).toHaveTextContent('11 September – 9 December 2026')

  await user.click(screen.getByRole('switch', { name: 'Rolling' }))
  expect(choices()).toEqual(['Month', 'Quarter', 'Half-year', 'Year'])
  expect(screen.getByRole('button', { name: 'Previous period' })).toBeVisible()
})
