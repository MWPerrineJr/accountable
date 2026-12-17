import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import App from './App'
import { MANAGER } from './test/render'

// What has to answer before a page opens.
const ANSWERS: Record<string, unknown> = {
  '/config.json': { local: true },
  '/api/changes': { version: 1 },
  '/api/me': MANAGER,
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

  test('someone who must choose a password does that first, at the address they asked for', async () => {
    let hasChosen = false
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (input === '/api/me/password') {
        hasChosen = true
        return new Response(null, { status: 204 })
      }
      const answer =
        input === '/api/me' ? { ...MANAGER, must_change_password: !hasChosen } : ANSWERS[`${input}`]
      return answer ? new Response(JSON.stringify(answer)) : new Promise(() => {})
    })
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Choose your password' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    // The tests above have asked for /config.json already.
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual(['/api/me'])

    await userEvent.type(screen.getByLabelText('Temporary password'), 'Kf7m-Qz3p-Wn8x')
    await userEvent.type(screen.getByLabelText('New password'), 'a better one')
    await userEvent.type(screen.getByLabelText('New password again'), 'a better one{Enter}')
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/deals')
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/deals', expect.anything()))
  })

  // Here and not beside the screen, because it's App that turns asking again on focus off.
  test('coming back to the tab opens the app for someone who chose in another one', async () => {
    let hasChosen = false
    vi.mocked(fetch).mockImplementation(async (input) => {
      const answer =
        input === '/api/me' ? { ...MANAGER, must_change_password: !hasChosen } : ANSWERS[`${input}`]
      return answer ? new Response(JSON.stringify(answer)) : new Promise(() => {})
    })
    const comeBack = () =>
      act(() => void document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
    render(<App />)
    await userEvent.type(await screen.findByLabelText('New password'), 'a better one')
    expect(fetch).toHaveBeenCalledTimes(1)

    comeBack()
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(screen.getByLabelText('New password')).toHaveValue('a better one')

    hasChosen = true
    comeBack()
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  })

  // The page holds on to a save that's under way. A refused sign-in still has to end it.
  test('a fifth wrong password on the People page leads to the sign-in screen', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (input === '/api/people') return new Response(JSON.stringify([MANAGER]))
      if (input === '/api/me/password') return new Response('{}', { status: 401 })
      const answer = ANSWERS[`${input}`]
      return answer ? new Response(JSON.stringify(answer)) : new Promise(() => {})
    })
    render(<App />)
    await userEvent.click(await screen.findByRole('link', { name: 'People' }))
    await userEvent.click(await screen.findByRole('button', { name: /^Change password/ }))
    await userEvent.type(screen.getByLabelText('Current password *'), 'a wrong one')
    await userEvent.type(screen.getByLabelText('New password *'), 'a better one')
    await userEvent.type(screen.getByLabelText('New password again *'), 'a better one{Enter}')
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
