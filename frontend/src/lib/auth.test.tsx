import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

// These run the real supabase-js against a made-up Supabase, so they notice if it changes.
const SUPABASE = 'https://made-up.supabase.co'
const STORAGE_KEY = 'accountable-sign-in'
const SHARED = { local: false, supabase_url: SUPABASE, publishable_key: 'sb_publishable_made-up' }

type Answer = { status: number; body?: unknown } | 'no connection'
type Call = { url: string; method?: string; body?: unknown }

/** Answers each address that starts with a key, and remembers what was asked. */
function answer(answers: Record<string, Answer>): Call[] {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push({
        url,
        method: init?.method,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      })
      const key = Object.keys(answers).find((start) => url.startsWith(start))
      const reply: Answer = key ? answers[key] : { status: 404, body: {} }
      if (reply === 'no connection') throw new TypeError('Failed to fetch')
      const body = reply.status === 204 ? null : JSON.stringify(reply.body ?? {})
      return new Response(body, {
        status: reply.status,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  return calls
}

function base64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function session(name: string, expiresIn = 3600) {
  const expires_at = Math.floor(Date.now() / 1000) + expiresIn
  const claims = { sub: 'user-1', exp: expires_at, name }
  return {
    access_token: `${base64url({ alg: 'ES256', typ: 'JWT' })}.${base64url(claims)}.c2ln`,
    refresh_token: `refresh-${name}`,
    token_type: 'bearer',
    expires_in: expiresIn,
    expires_at,
    user: { id: 'user-1', email: 'ann@example.com', aud: 'authenticated' },
  }
}

/** The module keeps the client it made, so each test starts with a new copy of it. */
async function load() {
  vi.resetModules()
  return (await import('./auth')).loadAuth()
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

describe('shared mode', () => {
  test('signs in with the spaces around the email left out', async () => {
    const ann = session('ann')
    const calls = answer({
      '/config.json': { status: 200, body: SHARED },
      [`${SUPABASE}/auth/v1/token`]: { status: 200, body: ann },
    })
    const auth = await load()
    expect(auth.local).toBe(false)
    expect(await auth.getToken()).toBeNull()

    await auth.signIn(' ann@example.com ', ' pass word ')
    expect(await auth.getToken()).toBe(ann.access_token)
    const signIn = calls.find((call) => call.url.includes('grant_type=password'))
    expect(signIn?.body).toMatchObject({ email: 'ann@example.com', password: ' pass word ' })
  })

  test.each<[string, Answer, string]>([
    [
      'a wrong password',
      {
        status: 400,
        body: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
      },
      'Wrong email or password.',
    ],
    [
      'no connection',
      'no connection',
      "Couldn't reach the sign-in service. Check your connection and try again.",
    ],
    [
      'too many tries',
      { status: 429, body: { code: 429, error_code: 'over_request_rate_limit', msg: 'Slow down' } },
      "Couldn't sign in. Try again in a moment.",
    ],
    ['Supabase failing', { status: 503 }, "Couldn't sign in. Try again in a moment."],
  ])('%s says so in plain words', async (_name, reply, message) => {
    answer({
      '/config.json': { status: 200, body: SHARED },
      [`${SUPABASE}/auth/v1/token`]: reply,
    })
    const auth = await load()
    await expect(auth.signIn('ann@example.com', 'x')).rejects.toThrow(message)
    expect(await auth.getToken()).toBeNull()
  })

  test('a token that has run out is renewed', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session('old', -60)))
    const renewed = session('new')
    const calls = answer({
      '/config.json': { status: 200, body: SHARED },
      [`${SUPABASE}/auth/v1/token`]: { status: 200, body: renewed },
    })
    const auth = await load()
    expect(await auth.getToken()).toBe(renewed.access_token)
    expect(calls.at(-1)?.url).toContain('grant_type=refresh_token')
  })

  test("a token that can't be renewed for now is a failure, not a sign-out", async () => {
    answer({ '/config.json': { status: 200, body: SHARED } })
    const auth = await load()
    const { createClient } = await import('@supabase/supabase-js')
    vi.spyOn(
      Object.getPrototypeOf(createClient(SUPABASE, 'x', { auth: { storageKey: 'other' } }).auth),
      'getSession',
    ).mockResolvedValue({ data: { session: null }, error: new Error('Supabase is down') })
    await expect(auth.getToken()).rejects.toThrow(
      "Couldn't check your sign-in. Try again in a moment.",
    )
    vi.restoreAllMocks()
  })

  test('says whether someone is signed in, now and each time it changes', async () => {
    answer({
      '/config.json': { status: 200, body: SHARED },
      [`${SUPABASE}/auth/v1/token`]: { status: 200, body: session('ann') },
      [`${SUPABASE}/auth/v1/logout`]: { status: 204 },
    })
    const auth = await load()
    const seen: boolean[] = []
    const stop = auth.onChange((signedIn) => seen.push(signedIn))
    await vi.waitFor(() => expect(seen).toEqual([false]))
    await auth.signIn('ann@example.com', 'x')
    await vi.waitFor(() => expect(seen.at(-1)).toBe(true))
    await auth.signOut()
    await vi.waitFor(() => expect(seen.at(-1)).toBe(false))
    const count = seen.length
    stop()
    await auth.signIn('ann@example.com', 'x')
    expect(seen).toHaveLength(count)
  })

  test.each<[string, Answer]>([
    ['Supabase answering', { status: 204 }],
    ['no connection', 'no connection'],
  ])('signs out of this browser only, with %s', async (_name, reply) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session('ann')))
    const calls = answer({
      '/config.json': { status: 200, body: SHARED },
      [`${SUPABASE}/auth/v1/logout`]: reply,
    })
    const auth = await load()
    await auth.signOut()
    expect(calls.at(-1)?.url).toContain('scope=local')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(await auth.getToken()).toBeNull()
  })
})

describe('signing out with a token that has run out', () => {
  test.each<[string, Answer]>([
    ['no connection', 'no connection'],
    ['Supabase failing', { status: 503 }],
  ])('is done at once, with %s', async (_name, reply) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session('ann')))
    answer({ '/config.json': { status: 200, body: SHARED }, [SUPABASE]: reply })
    const auth = await load()
    const seen: boolean[] = []
    auth.onChange((signedIn) => seen.push(signedIn))
    await vi.waitFor(() => expect(seen.at(-1)).toBe(true))

    localStorage.setItem(STORAGE_KEY, JSON.stringify(session('ann', -60)))
    void auth.signOut()
    // supabase-js would try to renew the token for about 25 seconds first.
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    await vi.waitFor(() => expect(seen.at(-1)).toBe(false), { timeout: 500 })
  })
})

describe('local mode', () => {
  test('a made-up user is signed in, and any email and password will do', async () => {
    const calls = answer({ '/config.json': { status: 200, body: { local: true } } })
    const auth = await load()
    const seen: boolean[] = []
    auth.onChange((signedIn) => seen.push(signedIn))
    await auth.signOut()
    await auth.signIn('anyone', 'anything')
    expect(seen).toEqual([true, false, true])
    expect(auth.local).toBe(true)
    expect(await auth.getToken()).toBeNull()
    expect(calls.map((call) => call.url)).toEqual(['/config.json'])
  })
})

describe('loading', () => {
  test('asks once, however often it is called', async () => {
    const calls = answer({ '/config.json': { status: 200, body: { local: true } } })
    vi.resetModules()
    const { loadAuth } = await import('./auth')
    expect(await loadAuth()).toBe(await loadAuth())
    expect(calls).toHaveLength(1)
  })

  test.each<[string, Answer]>([
    ['no connection', 'no connection'],
    ['the server failing', { status: 500 }],
  ])('can be tried again after %s', async (_name, reply) => {
    answer({ '/config.json': reply })
    vi.resetModules()
    const { loadAuth } = await import('./auth')
    await expect(loadAuth()).rejects.toThrow()
    answer({ '/config.json': { status: 200, body: { local: true } } })
    expect((await loadAuth()).local).toBe(true)
  })
})
