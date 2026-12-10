// Shared helpers for the unit tests: render inside the app's providers, and answer
// the app's API calls from a table of canned responses instead of a server.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'

type Options = {
  // The address the page opens at, such as '/deals/3'.
  path?: string
  // The route pattern the element is mounted at, such as '/deals/:id'.
  route?: string
}

export function renderWithProviders(
  element: ReactElement,
  { path = '/', route = '*' }: Options = {},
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
        <RouterProvider router={router} />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>,
  )
  return { ...result, router, queryClient }
}

type Reply = unknown | ((body: unknown) => unknown)

// Replaces fetch. Keys are 'METHOD /path', without the /api prefix and the query string,
// such as 'GET /deals'. An unknown call answers 404, so a test sees what it forgot.
export function mockApi(replies: Record<string, Reply>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost')
    const key = `${init?.method ?? 'GET'} ${url.pathname.replace(/^\/api/, '')}`
    if (!(key in replies))
      return new Response(JSON.stringify({ detail: 'Not found' }), { status: 404 })
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    const reply = replies[key]
    const data = typeof reply === 'function' ? reply(body) : reply
    return new Response(JSON.stringify(data ?? null), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
