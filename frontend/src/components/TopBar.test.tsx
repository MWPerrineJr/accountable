import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { fakeAuth, MANAGER, renderWithProviders } from '@/test/render'
import { TopBar } from './TopBar'

describe('TopBar', () => {
  test('the menu, with the current page marked', () => {
    renderWithProviders(<TopBar />, { path: '/deals' })
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(nav).toBeInTheDocument()
    for (const name of ['Dashboard', 'Pipeline', 'Deals', 'Contacts', 'Organizations'])
      expect(screen.getByRole('link', { name })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Deals' })).toHaveAttribute('aria-current', 'page')
    // Dashboard is '/', which only counts as current on the dashboard itself.
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Recently deleted' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  test('Sign out, after Recently deleted', async () => {
    const signOut = vi.fn(async () => {})
    renderWithProviders(<TopBar />, { auth: fakeAuth({ signOut }) })
    const button = screen.getByRole('button', { name: 'Sign out' })
    const link = screen.getByRole('link', { name: 'Recently deleted' })
    expect(link.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    await userEvent.click(button)
    expect(signOut).toHaveBeenCalledOnce()
  })

  test('a manager has People before Recently deleted, and a rep has no People', () => {
    const { unmount } = renderWithProviders(<TopBar />, { path: '/people' })
    const people = screen.getByRole('link', { name: 'People' })
    expect(people).toHaveAttribute('href', '/people')
    expect(people).toHaveAttribute('aria-current', 'page')
    const deleted = screen.getByRole('link', { name: 'Recently deleted' })
    expect(people.compareDocumentPosition(deleted)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    unmount()

    renderWithProviders(<TopBar />, { me: { ...MANAGER, role: 'rep' } })
    expect(screen.getByRole('link', { name: 'Recently deleted' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'People' })).not.toBeInTheDocument()
  })

  // Below 1440 px only their icons show. jsdom applies no styles, so this checks the names
  // don't come from the text that's hidden there. e2e/layout.spec.ts checks the rest.
  test.each([
    ['link', 'People'],
    ['link', 'Recently deleted'],
    ['button', 'Sign out'],
  ])('the %s %s is named even when its label is hidden', (role, name) => {
    renderWithProviders(<TopBar />)
    expect(screen.getByRole(role, { name })).toHaveAttribute('aria-label', name)
  })

  test('Recently deleted and Sign out are drawn alike', () => {
    renderWithProviders(<TopBar />)
    const link = screen.getByRole('link', { name: 'Recently deleted' })
    const button = screen.getByRole('button', { name: 'Sign out' })
    expect([...link.classList]).toEqual(expect.arrayContaining([...button.classList]))
  })

  test('a record page marks its section', () => {
    renderWithProviders(<TopBar />, { path: '/contacts/4' })
    expect(screen.getByRole('link', { name: 'Contacts' })).toHaveAttribute('aria-current', 'page')
  })

  test('Recently deleted, and the wordmark going home', async () => {
    const { router } = renderWithProviders(<TopBar />, { path: '/deleted' })
    expect(screen.getByRole('link', { name: 'Recently deleted' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await userEvent.click(screen.getByRole('link', { name: 'Accountable' }))
    expect(router.state.location.pathname).toBe('/')
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
  })
})
