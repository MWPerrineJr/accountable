import { useMutation, useQuery } from '@tanstack/react-query'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { api } from '@/api'
import { mockApi, renderWithProviders } from '@/test/render'
import { useLiveUpdates } from './live'

const POLL_MS = 3000

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function Deals() {
  const deals = useQuery({ queryKey: ['deals'], queryFn: api.deals })
  return <p>Page open {deals.isSuccess && 'with deals'}</p>
}

let finishSave = () => {}

function App() {
  const ready = useLiveUpdates()
  const save = useMutation({
    mutationFn: () => new Promise<void>((resolve) => (finishSave = resolve)),
  })
  return (
    <>
      <button onClick={() => save.mutate()}>Save</button>
      {ready ? <Deals /> : <p>Waiting</p>}
    </>
  )
}

/** The app with one page open, where `version.now` is the number of saves so far. */
async function openApp(version: { now: number }) {
  const deals = vi.fn(() => [])
  const changes = vi.fn(() => ({ version: version.now }))
  mockApi({ 'GET /changes': changes, 'GET /deals': deals })
  renderWithProviders(<App />)
  await screen.findByText('Page open with deals')
  return { deals, changes }
}

const poll = () => act(() => vi.advanceTimersByTimeAsync(POLL_MS))

describe('useLiveUpdates', () => {
  test('the page opens only once the number is known, so no change slips in between', async () => {
    const order: string[] = []
    mockApi({
      'GET /changes': () => {
        order.push('changes')
        return { version: 1 }
      },
      'GET /deals': () => {
        order.push('deals')
        return []
      },
    })
    renderWithProviders(<App />)
    expect(screen.getByText('Waiting')).toBeInTheDocument()
    await screen.findByText('Page open with deals')
    expect(order).toEqual(['changes', 'deals'])
  })

  test('a higher number refreshes the page, once', async () => {
    const version = { now: 1 }
    const { deals } = await openApp(version)
    version.now = 2
    await poll()
    await waitFor(() => expect(deals).toHaveBeenCalledTimes(2))
    await poll()
    expect(deals).toHaveBeenCalledTimes(2)
  })

  test('the same number refreshes nothing', async () => {
    const { deals, changes } = await openApp({ now: 1 })
    await poll()
    await poll()
    expect(changes.mock.calls.length).toBeGreaterThanOrEqual(3)
    expect(deals).toHaveBeenCalledTimes(1)
  })

  test('a refresh waits for a save that is on its way', async () => {
    const version = { now: 1 }
    const { deals } = await openApp(version)
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByText('Save'))
    version.now = 2
    await poll()
    expect(deals).toHaveBeenCalledTimes(1)
    await act(async () => finishSave())
    await waitFor(() => expect(deals).toHaveBeenCalledTimes(2))
  })

  test('if the number cannot be read the page still opens, and refreshes once it can', async () => {
    const deals = vi.fn(() => [])
    const fetchMock = mockApi({ 'GET /deals': deals })
    renderWithProviders(<App />)
    await screen.findByText('Page open with deals')
    expect(deals).toHaveBeenCalledTimes(1)

    const answer = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (input, init) =>
      String(input) === '/api/changes'
        ? new Response(JSON.stringify({ version: 5 }))
        : answer(input, init),
    )
    await poll()
    await waitFor(() => expect(deals).toHaveBeenCalledTimes(2))
  })
})
