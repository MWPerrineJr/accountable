import { afterEach, describe, expect, test, vi } from 'vitest'
import { api, ApiError, request, setAuth } from '@/api'
import { fakeAuth } from '@/test/render'
import { stubFetch } from '@/test/stubFetch'

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

afterEach(() => {
  vi.unstubAllGlobals()
  setAuth(fakeAuth())
})

describe('requests', () => {
  test('sends JSON and returns what comes back', async () => {
    const { fetchMock } = stubFetch({ status: 200, body: { id: 9, name: 'Northwind Ltd' } })
    const input = { name: 'Northwind Ltd', website: '', industry: '', notes: '' }
    expect(await request('POST', '/organizations', input)).toEqual({ id: 9, name: 'Northwind Ltd' })
    expect(fetchMock).toHaveBeenCalledWith('/api/organizations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Time-Zone': ZONE },
      body: JSON.stringify(input),
    })
  })

  test('a GET sends no body', async () => {
    const { fetchMock } = stubFetch({ status: 200, body: [] })
    await request('GET', '/deals')
    expect(fetchMock).toHaveBeenCalledWith('/api/deals', {
      method: 'GET',
      headers: { 'X-Time-Zone': ZONE },
      body: undefined,
    })
  })

  test('204 No Content', async () => {
    stubFetch({ status: 204 })
    expect(await request('POST', '/deletions/3/restore')).toBeUndefined()
  })

  test("a failure carries the server's message and field errors", async () => {
    stubFetch({
      status: 422,
      body: { detail: 'Check the highlighted fields.', errors: { name: 'Required.' } },
    })
    const error = await request('POST', '/contacts', {
      name: '',
      organization_id: null,
      email: '',
      phone: '',
      job_title: '',
      status: 'lead',
    }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 422,
      message: 'Check the highlighted fields.',
      fieldErrors: { name: 'Required.' },
    })
  })

  test('a failure without a message of its own', async () => {
    stubFetch({ status: 422, body: { detail: [{ msg: 'field required' }] } })
    await expect(request('GET', '/contacts')).rejects.toMatchObject({
      status: 422,
      message: 'Something went wrong.',
      fieldErrors: {},
    })
  })

  test('a failure that is not JSON', async () => {
    stubFetch({ status: 500, body: '<html>Internal Server Error</html>' })
    await expect(request('GET', '/dashboard')).rejects.toMatchObject({
      status: 500,
      message: 'Something went wrong.',
    })
  })

  test("when the server can't be reached", async () => {
    stubFetch('network down')
    await expect(request('GET', '/organizations')).rejects.toMatchObject({
      status: 0,
      message: "Couldn't reach Accountable. Check it's still running.",
    })
  })
})

describe('signing in', () => {
  test('the token goes with every request', async () => {
    setAuth(fakeAuth({ getToken: async () => 'a-token' }))
    const { fetchMock } = stubFetch({ status: 200, body: [] })
    await request('GET', '/deals')
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer a-token' })
  })

  test('a refused token signs out', async () => {
    const signOut = vi.fn(async () => {})
    setAuth(fakeAuth({ getToken: async () => 'old', signOut }))
    stubFetch({ status: 401, body: { detail: 'Sign in to use Accountable.' } })
    await expect(request('GET', '/deals')).rejects.toMatchObject({ status: 401 })
    expect(signOut).toHaveBeenCalledOnce()
  })

  test("a token the server couldn't check doesn't", async () => {
    const signOut = vi.fn(async () => {})
    setAuth(fakeAuth({ signOut }))
    const detail = "Couldn't check your sign-in. Try again in a moment."
    stubFetch({ status: 503, body: { detail } })
    await expect(request('GET', '/deals')).rejects.toMatchObject({ status: 503, message: detail })
    expect(signOut).not.toHaveBeenCalled()
  })

  test("a token that can't be renewed for now sends nothing", async () => {
    const message = "Couldn't check your sign-in. Try again in a moment."
    setAuth(fakeAuth({ getToken: () => Promise.reject(new Error(message)) }))
    const { fetchMock } = stubFetch({ status: 200, body: [] })
    await expect(request('GET', '/deals')).rejects.toMatchObject({ status: 503, message })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('each call goes to its address', () => {
  const person = { name: 'Sam Ortiz', email: 'sam@example.com', role: 'rep' as const }

  test.each([
    ['GET /api/me', () => api.me()],
    ['POST /api/me/password', () => api.choosePassword('old', 'new')],
    ['GET /api/people', () => api.people()],
    ['POST /api/people', () => api.addPerson({ ...person, your_password: 'mine' })],
    ['PATCH /api/people/9', () => api.updatePerson(9, { role: 'rep', your_password: 'mine' })],
    ['POST /api/people/9/reset', () => api.resetPerson(9, { your_password: 'mine' })],
    ['POST /api/people/9/remove', () => api.removePerson(9, { your_password: 'mine' })],
  ])('%s', async (expected, call) => {
    const { fetchMock } = stubFetch({ status: 200, body: {} })
    await call()
    const [url, init] = fetchMock.mock.calls[0]
    expect(`${init?.method} ${url}`).toBe(expected)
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
