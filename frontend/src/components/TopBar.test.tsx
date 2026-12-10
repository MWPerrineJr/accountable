import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test } from 'vitest'
import { renderWithProviders } from '@/test/render'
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
