import { screen, waitFor } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { PersonWithPassword } from '@/api'
import { renderWithProviders } from '@/test/render'
import { TemporaryPassword } from './TemporaryPassword'

const TEMPORARY = 'Kf7m-Qz3p-Wn8x'
const GIVEN: PersonWithPassword = {
  person: {
    id: 2,
    name: 'Sam Ortiz',
    email: 'sam@example.com',
    role: 'rep',
    must_change_password: true,
  },
  temporary_password: TEMPORARY,
}

function Host({ given }: { given: PersonWithPassword }) {
  const [open, setOpen] = useState(true)
  return open ? <TemporaryPassword given={given} onDone={() => setOpen(false)} /> : <p>Closed</p>
}

/** userEvent puts a clipboard of its own in place, as jsdom has none. */
function showPassword(given = GIVEN): UserEvent {
  const user = userEvent.setup()
  renderWithProviders(<Host given={given} />)
  return user
}

afterEach(() => vi.restoreAllMocks())

describe('TemporaryPassword', () => {
  test('shows the password, who to pass it to, and that it goes', () => {
    showPassword()
    const dialog = screen.getByRole('dialog', { name: 'Temporary password' })
    expect(screen.getByText(TEMPORARY)).toBeInTheDocument()
    expect(
      screen.getByText("Pass this on to Sam Ortiz. It won't be shown again."),
    ).toBeInTheDocument()
    // Read out as the dialog opens.
    expect(dialog).toHaveAccessibleDescription(
      `${TEMPORARY} Pass this on to Sam Ortiz. It won't be shown again.`,
    )
  })

  test('someone with no name yet goes by their email', () => {
    showPassword({ ...GIVEN, person: { ...GIVEN.person, name: '' } })
    expect(
      screen.getByText("Pass this on to sam@example.com. It won't be shown again."),
    ).toBeInTheDocument()
  })

  test('only Done closes it, not Escape or a click outside', async () => {
    const user = showPassword()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copy' })).toHaveFocus())
    await user.keyboard('{Escape}')
    expect(screen.getByText(TEMPORARY)).toBeInTheDocument()
    await user.click(document.querySelector('[data-slot="dialog-overlay"]')!)
    expect(screen.getByText(TEMPORARY)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getByText('Closed')).toBeInTheDocument()
    expect(screen.queryByText(TEMPORARY)).not.toBeInTheDocument()
  })

  test("the browser's Back button doesn't lose it", async () => {
    const { router } = renderWithProviders(<Host given={GIVEN} />, {
      path: '/people',
      route: '/people',
    })
    await router.navigate('/deals')
    expect(router.state.location.pathname).toBe('/people')
    expect(screen.getByText(TEMPORARY)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    await router.navigate('/deals')
    expect(router.state.location.pathname).toBe('/deals')
  })

  test('Copy puts it on the clipboard and says so', async () => {
    const user = showPassword()
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(await screen.findByText('Copied.')).toBeInTheDocument()
    expect(await navigator.clipboard.readText()).toBe(TEMPORARY)
  })

  test.each([
    ['refuses', () => Promise.reject(new DOMException('Not allowed', 'NotAllowedError'))],
    [
      'has no clipboard',
      () => {
        throw new TypeError("Cannot read properties of undefined (reading 'writeText')")
      },
    ],
  ])('if the browser %s, it is selected to copy by hand', async (_case, writeText) => {
    const user = showPassword()
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(writeText)
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(await screen.findByText('Press Ctrl or Cmd and C to copy.')).toBeInTheDocument()
    expect(getSelection()?.toString()).toBe(TEMPORARY)
    expect(screen.queryByText('Copied.')).not.toBeInTheDocument()
  })
})
