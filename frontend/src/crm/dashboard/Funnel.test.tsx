import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { mockApi, renderWithProviders } from '@/test/render'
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
    vi.fn(
      async () =>
        new Response(JSON.stringify(EMPTY_FUNNEL), {
          headers: { 'Content-Type': 'application/json' },
        }),
    ),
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

const TODAY = new Date(2026, 11, 9)

const FUNNEL = {
  start: '2026-10-01',
  end: '2026-12-31',
  rows: [
    { stage: 'new', count: 40, value: 1_200_000, share_to_next: 50 },
    { stage: 'qualified', count: 20, value: 640_000, share_to_next: 60 },
    { stage: 'proposal', count: 12, value: 400_000, share_to_next: 50 },
    { stage: 'negotiation', count: 6, value: 210_000, share_to_next: null },
    { stage: 'won', count: 1, value: 48_000, share_to_next: null },
  ],
  lost_count: 9,
  lost_value: 275_000,
}

// The query string of each funnel request, such as 'from=2026-10-01&to=2026-12-31'.
function requestedRanges(fetchMock: ReturnType<typeof mockApi>): string[] {
  return fetchMock.mock.calls.map(([input]) => new URL(String(input), 'http://localhost').search)
}

test('each row shows its count, value and the share that went on', async () => {
  mockApi({ 'GET /funnel': FUNNEL })
  renderWithProviders(<Funnel today={TODAY} />)
  expect(await screen.findByTestId('funnel-rows')).toBeInTheDocument()
  expect(screen.getByTestId('funnel-new-label')).toHaveTextContent('New40 deals')
  expect(screen.getByTestId('funnel-new-count')).toHaveTextContent('40')
  expect(screen.getByTestId('funnel-new-count')).toHaveStyle({ width: '100%' })
  expect(screen.getByTestId('funnel-new-value')).toHaveTextContent('$1,200,000')
  expect(screen.getByTestId('funnel-new-share')).toHaveTextContent('50% went on to Qualified')
  expect(screen.getByTestId('funnel-negotiation-share')).toHaveTextContent('None to go on yet')
  expect(screen.getByTestId('funnel-won-label')).toHaveTextContent('Won1 deal')
  expect(screen.queryByTestId('funnel-won-share')).not.toBeInTheDocument()
  expect(screen.getByTestId('funnel-lost')).toHaveTextContent(
    'Lost after reaching a stage: 9 deals · $275,000',
  )
  expect(screen.getByText('1 of 40')).toBeInTheDocument()
})

test('with no deals, every bar is the narrowest width', async () => {
  mockApi({ 'GET /funnel': EMPTY_FUNNEL })
  renderWithProviders(<Funnel today={TODAY} />)
  expect(await screen.findByTestId('funnel-new-count')).toHaveStyle({ width: '22%' })
  expect(screen.getByText('0 of 0')).toBeInTheDocument()
})

test('shows Loading until the funnel arrives, and the error if it fails', async () => {
  mockApi({})
  renderWithProviders(<Funnel today={TODAY} />)
  expect(screen.getByRole('status')).toHaveTextContent('Loading…')
  expect(await screen.findByRole('alert')).toHaveTextContent('Not found')
})

test('Previous and Next step by one period, and Next stops at the current one', async () => {
  const user = userEvent.setup()
  const fetchMock = mockApi({ 'GET /funnel': FUNNEL })
  renderWithProviders(<Funnel today={TODAY} />)
  const next = screen.getByRole('button', { name: 'Next period' })

  await user.click(screen.getByRole('button', { name: 'Previous period' }))
  expect(screen.getByTestId('funnel-period')).toHaveTextContent('1 July – 30 September 2026')
  expect(next).toBeEnabled()
  await waitFor(() =>
    expect(requestedRanges(fetchMock)).toContain('?from=2026-07-01&to=2026-09-30'),
  )

  await user.click(next)
  expect(screen.getByTestId('funnel-period')).toHaveTextContent('1 October – 31 December 2026')
  expect(next).toBeDisabled()
})

test('choosing a period length opens the one containing today', async () => {
  const user = userEvent.setup()
  mockApi({ 'GET /funnel': FUNNEL })
  renderWithProviders(<Funnel today={TODAY} />)
  await user.click(screen.getByRole('radio', { name: 'Year' }))
  expect(screen.getByTestId('funnel-period')).toHaveTextContent('1 January – 31 December 2026')
  await user.click(screen.getByRole('button', { name: 'Previous period' }))
  expect(screen.getByTestId('funnel-period')).toHaveTextContent('1 January – 31 December 2025')
})

test('in rolling mode, choosing a number of days ends the period today', async () => {
  const user = userEvent.setup()
  mockApi({ 'GET /funnel': FUNNEL })
  renderWithProviders(<Funnel today={TODAY} />)
  await user.click(screen.getByText('Rolling'))
  expect(screen.getByRole('switch', { name: 'Rolling' })).toBeChecked()
  await user.click(screen.getByRole('radio', { name: '30 days' }))
  expect(screen.getByTestId('funnel-period')).toHaveTextContent('10 November – 9 December 2026')
})
