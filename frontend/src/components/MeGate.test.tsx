import { onlineManager, useQuery } from '@tanstack/react-query'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { request, setAuth, type Person } from '@/api'
import { loadAuth, type AuthClient } from '@/lib/auth'
import { useMe } from '@/lib/me'
import { fakeAuth, MANAGER, mockApi, renderWithProviders } from '@/test/render'
import { AuthGate } from './AuthGate'
import { MeGate } from './MeGate'

vi.mock('@/lib/auth', async (original) => ({
  ...(await original<typeof import('@/lib/auth')>()),
  loadAuth: vi.fn(),
}))

const POLL_MS = 3000
const REP: Person = { ...MANAGER, id: 2, name: 'Sam Ortiz', email: 'sam@example.com', role: 'rep' }
const NO_ANSWER = "Couldn't reach Accountable. Check your connection."

function Page() {
  const me = useMe()
  useQuery({ queryKey: ['deals'], queryFn: () => request('GET', '/deals') })
  return (
    <p>
      The app for {me.name}, {me.role}
    </p>
  )
}

const gate = (
  <MeGate>
    <Page />
  </MeGate>
)

const refusal = (status: number, detail: string) =>
  new Response(JSON.stringify({ detail }), { status })

function noConnection(): never {
  throw new TypeError('Failed to fetch')
}

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  setAuth(fakeAuth())
  onlineManager.setOnline(true)
})

const click = (name: string) =>
  userEvent
    .setup({ advanceTimers: vi.advanceTimersByTime })
    .click(screen.getByRole('button', { name }))

test('the app opens once it is known who is signed in, and can ask who they are', async () => {
  let answer: (person: Person) => void = () => {}
  const fetchMock = mockApi({
    'GET /me': () => new Promise<Person>((resolve) => (answer = resolve)),
    'GET /deals': [],
  })
  const { container } = renderWithProviders(gate)
  await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  expect(container).not.toHaveTextContent(/./)
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/me'])

  await act(async () => answer(REP))
  expect(await screen.findByText('The app for Sam Ortiz, rep')).toBeInTheDocument()
})

test('someone who must choose a password sees only that screen, and nothing else is asked for', async () => {
  const fetchMock = mockApi({ 'GET /me': { ...REP, must_change_password: true } })
  renderWithProviders(gate)
  expect(await screen.findByRole('heading', { name: 'Choose your password' })).toBeInTheDocument()
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 2))
  expect(screen.queryByText(/The app/)).not.toBeInTheDocument()
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/me'])
})

test('if it cannot be read it says so, and Try again works', async () => {
  const me = vi.fn<() => unknown>(noConnection)
  mockApi({ 'GET /me': me, 'GET /deals': [] })
  renderWithProviders(gate)
  expect(await screen.findByRole('alert')).toHaveTextContent(NO_ANSWER)
  expect(screen.queryByText(/The app/)).not.toBeInTheDocument()

  await click('Try again')
  await waitFor(() => expect(me).toHaveBeenCalledTimes(2))
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeEnabled()
  expect(screen.getByRole('alert')).toHaveTextContent(NO_ANSWER)

  me.mockReturnValue(REP)
  await click('Try again')
  expect(await screen.findByText('The app for Sam Ortiz, rep')).toBeInTheDocument()
})

test('with the connection off it still says so, and Try again still answers', async () => {
  const me = vi.fn<() => unknown>(noConnection)
  mockApi({ 'GET /me': me, 'GET /deals': [] })
  onlineManager.setOnline(false) // as TanStack Query hears it from the browser
  renderWithProviders(gate)
  expect(await screen.findByRole('alert')).toHaveTextContent(NO_ANSWER)
  await click('Try again')
  await waitFor(() => expect(me).toHaveBeenCalledTimes(2))
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeEnabled()
})

test('it opens by itself once the server is back, with the message there until then', async () => {
  const me = vi.fn<() => unknown>(noConnection)
  mockApi({ 'GET /me': me, 'GET /deals': [] })
  renderWithProviders(gate)
  const alert = await screen.findByRole('alert')
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS))
  expect(me).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('alert')).toBe(alert)
  me.mockReturnValue(REP)
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS))
  expect(await screen.findByText('The app for Sam Ortiz, rep')).toBeInTheDocument()
})

test("a sign-in the server couldn't check has a message of its own", async () => {
  const message = "Couldn't check your sign-in. Try again in a moment."
  mockApi({ 'GET /me': () => refusal(503, message) })
  renderWithProviders(gate)
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
})

test('a refused sign-in is left to the sign-in screen', async () => {
  const signOut = vi.fn(async () => {})
  setAuth(fakeAuth({ signOut }))
  mockApi({ 'GET /me': () => refusal(401, 'Sign in to use Accountable.') })
  const { queryClient } = renderWithProviders(gate)
  await waitFor(() => expect(queryClient.getQueryState(['me'])?.status).toBe('error'))
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 2))
  expect(signOut).toHaveBeenCalledOnce()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByText(/The app/)).not.toBeInTheDocument()
})

test('once it has been read, a new role arrives and a failure changes nothing', async () => {
  const me = vi.fn<() => unknown>(() => REP)
  mockApi({ 'GET /me': me, 'GET /deals': [] })
  const { queryClient } = renderWithProviders(gate)
  await screen.findByText('The app for Sam Ortiz, rep')

  me.mockReturnValue({ ...REP, role: 'manager' })
  await act(() => queryClient.invalidateQueries())
  expect(await screen.findByText('The app for Sam Ortiz, manager')).toBeInTheDocument()

  me.mockImplementation(noConnection)
  await act(() => queryClient.invalidateQueries())
  expect(queryClient.getQueryState(['me'])?.status).toBe('error')
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS))
  expect(screen.getByText('The app for Sam Ortiz, manager')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('someone who may have chosen already is let in once the server is back', async () => {
  const me = vi.fn<() => unknown>(() => ({ ...REP, must_change_password: true }))
  mockApi({ 'GET /me': me, 'GET /deals': [] })
  const { queryClient } = renderWithProviders(gate)
  await screen.findByRole('heading', { name: 'Choose your password' })

  me.mockImplementation(noConnection)
  await act(() => queryClient.invalidateQueries())
  expect(screen.getByRole('heading', { name: 'Choose your password' })).toBeInTheDocument()
  me.mockImplementation(() => REP)
  await act(() => vi.advanceTimersByTimeAsync(POLL_MS))
  expect(await screen.findByText('The app for Sam Ortiz, rep')).toBeInTheDocument()
})

test("the next person to sign in never sees who was here before, even if that answer's late", async () => {
  let change: (signedIn: boolean) => void = () => {}
  const auth: AuthClient = fakeAuth({
    onChange: (listener) => {
      change = (signedIn) => act(() => listener(signedIn))
      listener(true)
      return () => {}
    },
  })
  vi.mocked(loadAuth).mockResolvedValue(auth)
  const waiting: ((person: Person) => void)[] = []
  mockApi({
    'GET /me': () => new Promise<Person>((resolve) => waiting.push(resolve)),
    'GET /deals': [],
  })
  const { container, queryClient } = renderWithProviders(<AuthGate>{gate}</AuthGate>)
  await waitFor(() => expect(waiting).toHaveLength(1))
  await act(async () => waiting[0](MANAGER))
  await screen.findByText('The app for Mia Chen, manager')

  void queryClient.invalidateQueries()
  await waitFor(() => expect(waiting).toHaveLength(2))
  change(false)
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  change(true)
  await waitFor(() => expect(waiting).toHaveLength(3))
  await act(async () => waiting[1](MANAGER))
  await act(() => vi.advanceTimersByTimeAsync(100))
  expect(container).not.toHaveTextContent(/./)
  await act(async () => waiting[2](REP))
  expect(await screen.findByText('The app for Sam Ortiz, rep')).toBeInTheDocument()
})
