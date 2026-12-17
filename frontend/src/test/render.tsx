// Shared helpers for the unit tests: render inside the app's providers, and answer
// the app's API calls from a table of canned responses instead of a server.
import { QueryClient, QueryClientProvider, type QueryKey } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import type { Person } from '@/api'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthContext, type AuthClient } from '@/lib/auth'
import { MeContext } from '@/lib/me'

type Options = {
  // The address the page opens at, such as '/deals/3'.
  path?: string
  // The route pattern the element is mounted at, such as '/deals/:id'.
  route?: string
  // Who is signed in, for the parts that ask.
  auth?: AuthClient
  // Who they are and what they may do.
  me?: Person
}

/** Who is signed in unless a test says otherwise. */
export const MANAGER: Person = {
  id: 1,
  name: 'Mia Chen',
  email: 'mia@example.com',
  role: 'manager',
  must_change_password: false,
}

/** A signed-in person, with whatever the test changes about them. */
export function fakeAuth(changed: Partial<AuthClient> = {}): AuthClient {
  return {
    local: true,
    getToken: async () => null,
    signIn: async () => {},
    signOut: async () => {},
    onChange: (listener) => {
      listener(true)
      return () => {}
    },
    ...changed,
  }
}

export function renderWithProviders(
  element: ReactElement,
  { path = '/', route = '*', auth = fakeAuth(), me = MANAGER }: Options = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const router = createMemoryRouter(
    [
      { path: route, element },
      { path: '*', element: <div>Elsewhere</div> },
    ],
    { initialEntries: [path] },
  )
  const result = render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthContext value={auth}>
          <MeContext value={me}>
            <RouterProvider router={router} />
          </MeContext>
        </AuthContext>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>,
  )
  return { ...result, router, queryClient }
}

type Reply = unknown | ((body: unknown) => unknown)

// Replaces fetch. Keys are 'METHOD /path', without the /api prefix and the query string,
// such as 'GET /deals'. A reply is the JSON to answer with, or a whole Response, such as a
// refusal's, or a promise of either. An unknown call answers 404, so a test sees what it forgot.
export function mockApi(replies: Record<string, Reply>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost')
    const key = `${init?.method ?? 'GET'} ${url.pathname.replace(/^\/api/, '')}`
    if (!(key in replies))
      return new Response(JSON.stringify({ detail: 'Not found' }), { status: 404 })
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    const reply = replies[key]
    const data = await (typeof reply === 'function' ? reply(body) : reply)
    if (data instanceof Response) return data
    return new Response(JSON.stringify(data ?? null), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** A change arriving in the cache. TanStack Query tells the page a tick later, so this waits. */
export async function arrive(queryClient: QueryClient, key: QueryKey, data: unknown) {
  await act(async () => {
    queryClient.setQueryData(key, data)
    await new Promise((resolve) => setTimeout(resolve, 10))
  })
}
