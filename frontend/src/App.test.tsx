import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import App from './App'

// What has to answer before a page opens.
const ANSWERS: Record<string, unknown> = {
  '/config.json': { local: true },
  '/api/changes': { version: 1 },
}

// Every page's data stays loading, so these tests see the shell around the pages. The tests
// share one browser router, so they run in order: the first opens on the dashboard.
beforeEach(() => {
  // ScrollRestoration scrolls on each navigation, which jsdom doesn't implement.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const answer = ANSWERS[url]
      return answer ? Promise.resolve(new Response(JSON.stringify(answer))) : new Promise(() => {})
    }),
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('App', () => {
  test('opens on the dashboard, inside the menu', async () => {
    render(<App />)
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/dashboard', expect.anything()))
    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent('Loading…')
  })

  test('the menu moves between pages', async () => {
    render(<App />)
    await userEvent.click(await screen.findByRole('link', { name: 'Recently deleted' }))
    expect(window.location.pathname).toBe('/deleted')
    expect(screen.getByRole('link', { name: 'Recently deleted' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/deletions', expect.anything()))

    await userEvent.click(screen.getByRole('link', { name: 'Deals' }))
    expect(window.location.pathname).toBe('/deals')
    expect(screen.getByRole('link', { name: 'Deals' })).toHaveAttribute('aria-current', 'page')
  })
})
