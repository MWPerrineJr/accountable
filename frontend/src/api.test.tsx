import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  api,
  ApiError,
  setAuth,
  useMarkDone,
  useMoveDeal,
  useSnapshot,
  useUndo,
  type Activity,
  type Dashboard,
  type Deal,
} from '@/api'
import { Toaster } from '@/components/ui/sonner'
import { fakeAuth } from '@/test/render'

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

// Sonner keeps its toasts between tests and replays them into the next Toaster.
afterEach(() => {
  toast.dismiss()
  vi.unstubAllGlobals()
  setAuth(fakeAuth())
})

type Reply = { status: number; body?: unknown } | 'network down' | 'hold'

/**
 * Replaces fetch with one that answers every call with the same reply. 'hold' keeps the
 * request waiting until `release` is called, to see the screen before the save finishes.
 */
function stubFetch(reply: Reply) {
  let release: () => void = () => {}
  // Typed as fetch, so each recorded call carries its URL and options.
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => {
    if (reply === 'network down') throw new TypeError('Failed to fetch')
    if (reply === 'hold') {
      await new Promise<void>((resolve) => (release = resolve))
      return new Response(JSON.stringify({}), { status: 200 })
    }
    const body =
      reply.status === 204
        ? null
        : typeof reply.body === 'string'
          ? reply.body
          : JSON.stringify(reply.body ?? {})
    return new Response(body, { status: reply.status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock, release: () => release() }
}

describe('requests', () => {
  test('sends JSON and returns what comes back', async () => {
    const { fetchMock } = stubFetch({ status: 200, body: { id: 9, name: 'Northwind Ltd' } })
    const input = { name: 'Northwind Ltd', website: '', industry: '', notes: '' }
    expect(await api.createOrganization(input)).toEqual({ id: 9, name: 'Northwind Ltd' })
    expect(fetchMock).toHaveBeenCalledWith('/api/organizations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Time-Zone': ZONE },
      body: JSON.stringify(input),
    })
  })

  test('a GET sends no body', async () => {
    const { fetchMock } = stubFetch({ status: 200, body: [] })
    await api.deals()
    expect(fetchMock).toHaveBeenCalledWith('/api/deals', {
      method: 'GET',
      headers: { 'X-Time-Zone': ZONE },
      body: undefined,
    })
  })

  test('204 No Content', async () => {
    stubFetch({ status: 204 })
    expect(await api.restore(3)).toBeUndefined()
  })

  test("a failure carries the server's message and field errors", async () => {
    stubFetch({
      status: 422,
      body: { detail: 'Check the highlighted fields.', errors: { name: 'Required.' } },
    })
    const error = await api
      .createContact({
        name: '',
        organization_id: null,
        email: '',
        phone: '',
        job_title: '',
        status: 'lead',
      })
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 422,
      message: 'Check the highlighted fields.',
      fieldErrors: { name: 'Required.' },
    })
  })

  test('a failure without a message of its own', async () => {
    stubFetch({ status: 422, body: { detail: [{ msg: 'field required' }] } })
    await expect(api.contacts()).rejects.toMatchObject({
      status: 422,
      message: 'Something went wrong.',
      fieldErrors: {},
    })
  })

  test('a failure that is not JSON', async () => {
    stubFetch({ status: 500, body: '<html>Internal Server Error</html>' })
    await expect(api.dashboard()).rejects.toMatchObject({
      status: 500,
      message: 'Something went wrong.',
    })
  })

  test("when the server can't be reached", async () => {
    stubFetch('network down')
    await expect(api.organizations()).rejects.toMatchObject({
      status: 0,
      message: "Couldn't reach Accountable. Check it's still running.",
    })
  })
})

describe('signing in', () => {
  test('the token goes with every request', async () => {
    setAuth(fakeAuth({ getToken: async () => 'a-token' }))
    const { fetchMock } = stubFetch({ status: 200, body: [] })
    await api.deals()
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer a-token' })
  })

  test('a refused token signs out', async () => {
    const signOut = vi.fn(async () => {})
    setAuth(fakeAuth({ getToken: async () => 'old', signOut }))
    stubFetch({ status: 401, body: { detail: 'Sign in to use Accountable.' } })
    await expect(api.deals()).rejects.toMatchObject({ status: 401 })
    expect(signOut).toHaveBeenCalledOnce()
  })

  test("a token the server couldn't check doesn't", async () => {
    const signOut = vi.fn(async () => {})
    setAuth(fakeAuth({ signOut }))
    const detail = "Couldn't check your sign-in. Try again in a moment."
    stubFetch({ status: 503, body: { detail } })
    await expect(api.deals()).rejects.toMatchObject({ status: 503, message: detail })
    expect(signOut).not.toHaveBeenCalled()
  })

  test("a token that can't be renewed for now sends nothing", async () => {
    const message = "Couldn't check your sign-in. Try again in a moment."
    setAuth(fakeAuth({ getToken: () => Promise.reject(new Error(message)) }))
    const { fetchMock } = stubFetch({ status: 200, body: [] })
    await expect(api.deals()).rejects.toMatchObject({ status: 503, message })
    expect(fetchMock).not.toHaveBeenCalled()
  })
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

  const person = { name: 'Sam Ortiz', email: 'sam@example.com', role: 'rep' as const }

  test.each([
    ['GET /api/organizations', () => api.organizations()],
    ['GET /api/organizations/4', () => api.organization(4)],
    ['PATCH /api/organizations/4', () => api.updateOrganization(4, { name: 'Y' })],
    ['GET /api/contacts/5', () => api.contact(5)],
    [
      'POST /api/contacts',
      () => api.createContact({ ...deal, email: '', phone: '', job_title: '', status: 'lead' }),
    ],
    ['PATCH /api/contacts/5', () => api.updateContact(5, { status: 'customer' })],
    ['GET /api/deals/6', () => api.deal(6)],
    ['POST /api/deals', () => api.createDeal(deal)],
    ['PATCH /api/deals/6', () => api.updateDeal(6, { stage: 'won' })],
    ['POST /api/deals/6/move', () => api.moveDeal(6, 'won', 0)],
    ['POST /api/activities', () => api.createActivity({ ...activity, deal_id: 6 })],
    ['PATCH /api/activities/7', () => api.updateActivity(7, { done: true })],
    ['GET /api/deletions/preview/contact/5', () => api.deletePreview('contact', 5)],
    ['DELETE /api/organizations/4', () => api.deleteRecord('organization', 4)],
    ['DELETE /api/contacts/5', () => api.deleteRecord('contact', 5)],
    ['DELETE /api/deals/6', () => api.deleteRecord('deal', 6)],
    ['DELETE /api/activities/7', () => api.deleteRecord('activity', 7)],
    ['GET /api/deletions', () => api.deletions()],
    ['POST /api/deletions/8/restore', () => api.restore(8)],
    ['GET /api/me', () => api.me()],
    ['POST /api/me/password', () => api.choosePassword('old', 'new')],
    ['GET /api/people', () => api.people()],
    ['POST /api/people', () => api.addPerson({ ...person, your_password: 'mine' })],
    ['PATCH /api/people/9', () => api.updatePerson(9, { role: 'rep', your_password: 'mine' })],
    ['POST /api/people/9/reset', () => api.resetPerson(9, { your_password: 'mine' })],
    ['POST /api/people/9/remove', () => api.removePerson(9, { your_password: 'mine' })],
    ['GET /api/dashboard', () => api.dashboard()],
    [
      'GET /api/funnel?from=2026-10-01&to=2026-12-31',
      () => api.funnel(new Date(2026, 9, 1), new Date(2026, 11, 31)),
    ],
  ])('%s', async (expected, call) => {
    const { fetchMock } = stubFetch({ status: 200, body: {} })
    await call()
    const [url, init] = fetchMock.mock.calls[0]
    expect(`${init?.method} ${url}`).toBe(expected)
  })

  test('a move sends the stage and place', async () => {
    const { fetchMock } = stubFetch({ status: 200, body: {} })
    await api.moveDeal(6, 'proposal', 2)
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      stage: 'proposal',
      index: 2,
    })
  })

  test('a choice of password sends the one it replaces too', async () => {
    const { fetchMock } = stubFetch({ status: 204 })
    await api.choosePassword('the old one', 'a better one')
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      current_password: 'the old one',
      password: 'a better one',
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
