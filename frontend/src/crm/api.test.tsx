import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { setAuth, useSnapshot } from '@/api'
import { Toaster } from '@/components/ui/sonner'
import {
  crmApi,
  useMarkDone,
  useMoveDeal,
  useUndo,
  type Activity,
  type Dashboard,
  type Deal,
} from '@/crm/api'
import { fakeAuth } from '@/test/render'
import { stubFetch } from '@/test/stubFetch'

// Sonner keeps its toasts between tests and replays them into the next Toaster.
afterEach(() => {
  toast.dismiss()
  vi.unstubAllGlobals()
  setAuth(fakeAuth())
})

describe('each call goes to its address', () => {
  const deal = {
    name: 'X',
    organization_id: 1,
    contact_id: 2,
    stage: 'new' as const,
    value_usd: 1,
    term_months: 12,
    probability: 10,
    close_date: '2027-01-01',
  }
  const activity = {
    type: 'note' as const,
    description: 'x',
    occurred_at: '2026-12-01T10:00',
    follow_up_date: null,
  }

  test.each([
    ['GET /api/organizations', () => crmApi.organizations()],
    ['GET /api/organizations/4', () => crmApi.organization(4)],
    ['PATCH /api/organizations/4', () => crmApi.updateOrganization(4, { name: 'Y' })],
    ['GET /api/contacts/5', () => crmApi.contact(5)],
    [
      'POST /api/contacts',
      () => crmApi.createContact({ ...deal, email: '', phone: '', job_title: '', status: 'lead' }),
    ],
    ['PATCH /api/contacts/5', () => crmApi.updateContact(5, { status: 'customer' })],
    ['GET /api/deals/6', () => crmApi.deal(6)],
    ['POST /api/deals', () => crmApi.createDeal(deal)],
    ['PATCH /api/deals/6', () => crmApi.updateDeal(6, { stage: 'won' })],
    ['POST /api/deals/6/move', () => crmApi.moveDeal(6, 'won', 0)],
    ['POST /api/activities', () => crmApi.createActivity({ ...activity, deal_id: 6 })],
    ['PATCH /api/activities/7', () => crmApi.updateActivity(7, { done: true })],
    ['GET /api/deletions/preview/contact/5', () => crmApi.deletePreview('contact', 5)],
    ['DELETE /api/organizations/4', () => crmApi.deleteRecord('organization', 4)],
    ['DELETE /api/contacts/5', () => crmApi.deleteRecord('contact', 5)],
    ['DELETE /api/deals/6', () => crmApi.deleteRecord('deal', 6)],
    ['DELETE /api/activities/7', () => crmApi.deleteRecord('activity', 7)],
    ['GET /api/deletions', () => crmApi.deletions()],
    ['POST /api/deletions/8/restore', () => crmApi.restore(8)],
    ['GET /api/dashboard', () => crmApi.dashboard()],
    [
      'GET /api/funnel?from=2026-10-01&to=2026-12-31',
      () => crmApi.funnel(new Date(2026, 9, 1), new Date(2026, 11, 31)),
    ],
  ])('%s', async (expected, call) => {
    const { fetchMock } = stubFetch({ status: 200, body: {} })
    await call()
    const [url, init] = fetchMock.mock.calls[0]
    expect(`${init?.method} ${url}`).toBe(expected)
  })

  test('a move sends the stage and place', async () => {
    const { fetchMock } = stubFetch({ status: 200, body: {} })
    await crmApi.moveDeal(6, 'proposal', 2)
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      stage: 'proposal',
      index: 2,
    })
  })
})

// Hooks

function setUp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster />
      </QueryClientProvider>
    )
  }
  return { queryClient, wrapper }
}

function deal(extra: Partial<Deal>): Deal {
  return {
    id: 1,
    name: 'Deal',
    organization_id: 1,
    organization_name: 'Northwind Ltd',
    contact_id: 1,
    contact_name: 'Ann Lee',
    stage: 'new',
    furthest_stage: 'new',
    value_usd: 10000,
    term_months: 12,
    tcv: 10000,
    probability: 10,
    close_date: '2099-01-01',
    position: 0,
    created_at: '2026-11-01T09:00:00',
    updated_at: '2026-11-02T09:00:00Z',
    late: false,
    on_board: true,
    ...extra,
  }
}

function followUp(id: number, extra: Partial<Activity> = {}): Activity {
  return {
    id,
    type: 'call',
    description: `Call ${id}`,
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

function dashboard(overdue: Activity[], upcoming: Activity[]): Dashboard {
  return {
    today: '2026-12-09',
    tiles: {
      won_this_month: 0,
      won_last_12_months: 0,
      deals_won_last_12_months: 0,
      open_pipeline: 0,
      open_deals: 0,
      expected_revenue: 0,
      win_rate: null,
      won_last_90_days: 0,
      lost_last_90_days: 0,
      overdue_follow_ups: overdue.length,
      oldest_overdue: null,
    },
    months: [],
    pipeline_by_stage: [],
    overdue,
    upcoming,
    recent: [],
  }
}

describe('useMoveDeal', () => {
  const deals = [deal({ id: 1, stage: 'new' }), deal({ id: 2, stage: 'qualified' })]

  test('the board shows the move before the save finishes', async () => {
    const { fetchMock, release } = stubFetch('hold')
    const { queryClient, wrapper } = setUp()
    queryClient.setQueryData(['deals'], deals)
    const { result } = renderHook(() => useMoveDeal(), { wrapper })

    act(() => result.current.mutate({ id: 1, stage: 'qualified', index: 0 }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const moved = queryClient.getQueryData<Deal[]>(['deals'])!.find((d) => d.id === 1)
    expect(moved).toMatchObject({ stage: 'qualified', probability: 25, position: 0 })

    release()
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(queryClient.getQueryState(['deals'])?.isInvalidated).toBe(true)
  })

  test('a failed save puts the card back and says so', async () => {
    stubFetch({ status: 500, body: { detail: 'Boom' } })
    const { queryClient, wrapper } = setUp()
    queryClient.setQueryData(['deals'], deals)
    const { result } = renderHook(() => useMoveDeal(), { wrapper })

    act(() => result.current.mutate({ id: 1, stage: 'won', index: 0 }))
    expect(
      await screen.findByText("Couldn't save the move, so the card is back where it was."),
    ).toBeInTheDocument()
    expect(queryClient.getQueryData(['deals'])).toEqual(deals)
  })

  test('with no deals loaded, a failure still says so', async () => {
    stubFetch('network down')
    const { queryClient, wrapper } = setUp()
    const { result } = renderHook(() => useMoveDeal(), { wrapper })
    act(() => result.current.mutate({ id: 1, stage: 'won', index: 0 }))
    expect(
      await screen.findByText("Couldn't save the move, so the card is back where it was."),
    ).toBeInTheDocument()
    expect(queryClient.getQueryData(['deals'])).toBeUndefined()
  })
})

describe('useMarkDone', () => {
  function seed(queryClient: QueryClient) {
    queryClient.setQueryData(['dashboard'], dashboard([followUp(1), followUp(2)], [followUp(3)]))
    queryClient.setQueryData(['contacts', 3], { id: 3, timeline: [followUp(1), followUp(2)] })
    queryClient.setQueryData(['contacts'], [{ id: 3, name: 'Ann Lee' }])
    queryClient.setQueryData(['deals', 6], { id: 6, timeline: [followUp(1)] })
    queryClient.setQueryData(['deals', 7], { id: 7 })
  }

  test('the follow-up leaves the dashboard and is ticked on timelines at once', async () => {
    const { fetchMock, release } = stubFetch('hold')
    const { queryClient, wrapper } = setUp()
    seed(queryClient)
    const { result } = renderHook(() => useMarkDone(), { wrapper })

    act(() => result.current.mutate(1))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const board = queryClient.getQueryData<Dashboard>(['dashboard'])!
    expect(board.overdue.map((a) => a.id)).toEqual([2])
    expect(board.upcoming.map((a) => a.id)).toEqual([3])
    expect(board.tiles.overdue_follow_ups).toBe(1)
    const contact = queryClient.getQueryData<{ timeline: Activity[] }>(['contacts', 3])!
    expect(contact.timeline.map((a) => a.done)).toEqual([true, false])
    const dealPage = queryClient.getQueryData<{ timeline: Activity[] }>(['deals', 6])!
    expect(dealPage.timeline[0].done).toBe(true)
    // Lists and pages without a timeline are left as they were.
    expect(queryClient.getQueryData(['contacts'])).toEqual([{ id: 3, name: 'Ann Lee' }])
    expect(queryClient.getQueryData(['deals', 7])).toEqual({ id: 7 })
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ done: true })

    release()
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })

  test('an upcoming follow-up leaves the upcoming list', async () => {
    const { release } = stubFetch('hold')
    const { queryClient, wrapper } = setUp()
    seed(queryClient)
    const { result } = renderHook(() => useMarkDone(), { wrapper })
    act(() => result.current.mutate(3))
    await waitFor(() =>
      expect(queryClient.getQueryData<Dashboard>(['dashboard'])!.upcoming).toEqual([]),
    )
    expect(queryClient.getQueryData<Dashboard>(['dashboard'])!.tiles.overdue_follow_ups).toBe(2)
    release()
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })

  test('a failure puts everything back and says so', async () => {
    stubFetch({ status: 500 })
    const { queryClient, wrapper } = setUp()
    seed(queryClient)
    const before = queryClient.getQueriesData({})
    const { result } = renderHook(() => useMarkDone(), { wrapper })

    act(() => result.current.mutate(1))
    expect(await screen.findByText("Couldn't mark it done. Try again.")).toBeInTheDocument()
    expect(queryClient.getQueriesData({})).toEqual(before)
  })

  test('a failure never brings back who was signed in when it was ticked', async () => {
    let fail = () => {}
    const refused = new Response('{}', { status: 500 })
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (fail = () => resolve(refused)))),
    )
    const { queryClient, wrapper } = setUp()
    queryClient.setQueryData(['me'], { id: 1, name: 'Mia Chen' })
    const { result } = renderHook(() => useMarkDone(), { wrapper })
    act(() => result.current.mutate(1))
    await waitFor(() => expect(fetch).toHaveBeenCalled())

    queryClient.setQueryData(['me'], { id: 2, name: 'Sam Ortiz' })
    fail()
    expect(await screen.findByText("Couldn't mark it done. Try again.")).toBeInTheDocument()
    expect(queryClient.getQueryData(['me'])).toEqual({ id: 2, name: 'Sam Ortiz' })
  })

  test('works before the dashboard has loaded', async () => {
    stubFetch({ status: 200, body: {} })
    const { queryClient, wrapper } = setUp()
    const { result } = renderHook(() => useMarkDone(), { wrapper })
    act(() => result.current.mutate(1))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(queryClient.getQueryData(['dashboard'])).toBeUndefined()
  })
})

describe('useUndo and useSnapshot', () => {
  test('the screen goes back to how it was before the delete, then the restore is saved', async () => {
    const { fetchMock, release } = stubFetch('hold')
    const { queryClient, wrapper } = setUp()
    queryClient.setQueryData(['deals'], [deal({ id: 1 }), deal({ id: 2 })])
    const { result } = renderHook(() => ({ undo: useUndo(), snapshot: useSnapshot() }), {
      wrapper,
    })
    queryClient.setQueryData(['me'], { id: 1, role: 'manager' }) // not something to go back to
    const before = result.current.snapshot()
    expect(before).toEqual([[['deals'], [deal({ id: 1 }), deal({ id: 2 })]]])

    // The delete takes deal 2 off the screen.
    queryClient.setQueryData(['deals'], [deal({ id: 1 })])
    act(() => result.current.undo.mutate({ deletionId: 4, before }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(queryClient.getQueryData<Deal[]>(['deals'])!.map((d) => d.id)).toEqual([1, 2])
    expect(`${fetchMock.mock.calls[0][1]?.method} ${fetchMock.mock.calls[0][0]}`).toBe(
      'POST /api/deletions/4/restore',
    )

    release()
    await waitFor(() => expect(result.current.undo.isSuccess).toBe(true))
  })

  test("a refused restore goes back to the screen as it was, with the server's reason", async () => {
    stubFetch({ status: 409, body: { detail: 'Restore Northwind Ltd first' } })
    const { queryClient, wrapper } = setUp()
    queryClient.setQueryData(['contacts'], [{ id: 1 }, { id: 2 }])
    const { result } = renderHook(() => ({ undo: useUndo(), snapshot: useSnapshot() }), {
      wrapper,
    })
    const before = result.current.snapshot()
    queryClient.setQueryData(['contacts'], [{ id: 1 }])

    act(() => result.current.undo.mutate({ deletionId: 4, before }))
    expect(await screen.findByText('Restore Northwind Ltd first')).toBeInTheDocument()
    expect(queryClient.getQueryData(['contacts'])).toEqual([{ id: 1 }])
  })
})
