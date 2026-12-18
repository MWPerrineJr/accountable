import { vi } from 'vitest'

type Reply = { status: number; body?: unknown } | 'network down' | 'hold'

/**
 * Replaces fetch with one that answers every call with the same reply. 'hold' keeps the
 * request waiting until `release` is called, to see the screen before the save finishes.
 */
export function stubFetch(reply: Reply) {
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
