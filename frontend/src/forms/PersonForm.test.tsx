import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import type { Person, PersonWithPassword } from '@/api'
import { MANAGER, mockApi, renderWithProviders } from '@/test/render'
import { PersonForm } from './PersonForm'

const SAM: Person = {
  id: 2,
  name: 'Sam Ortiz',
  email: 'sam@example.com',
  role: 'rep',
  must_change_password: true,
}
const TEMPORARY = 'Kf7m-Qz3p-Wn8x'
const ADDED: PersonWithPassword = { person: SAM, temporary_password: TEMPORARY }
const MY_PASSWORD = 'my own password'

const refusal = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const yourPassword = () => screen.getByLabelText('Your password *')
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }))

function Host({ person, onAdded = () => {} }: { person?: Person; onAdded?: () => void }) {
  const [open, setOpen] = useState(true)
  return open ? (
    <PersonForm
      person={person}
      onClose={() => setOpen(false)}
      onSavingChange={() => {}}
      onAdded={onAdded}
    />
  ) : (
    <p>Closed</p>
  )
}

async function fillIn() {
  await userEvent.type(screen.getByLabelText('Name *'), 'Sam Ortiz')
  await userEvent.type(screen.getByLabelText('Email *'), 'sam@example.com')
  await userEvent.type(yourPassword(), MY_PASSWORD)
}

async function chooseRole(name: string) {
  await userEvent.click(screen.getByRole('combobox', { name: 'Role *' }))
  await userEvent.click(await screen.findByRole('option', { name }))
}

beforeEach(() => void toast.dismiss())
afterEach(() => vi.unstubAllGlobals())

describe('adding someone', () => {
  test('starts on an empty name, as a sales rep, with your password to give', async () => {
    renderWithProviders(<Host />)
    expect(screen.getByRole('dialog', { name: 'Add person' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Name *')).toHaveFocus())
    expect(screen.getByLabelText('Name *')).toHaveValue('')
    expect(screen.getByLabelText('Email *')).toHaveValue('')
    expect(screen.getByRole('combobox', { name: 'Role *' })).toHaveTextContent('Sales rep')
    expect(yourPassword()).toHaveValue('')
    expect(yourPassword()).toHaveAttribute('type', 'password')
    expect(yourPassword()).toHaveAccessibleDescription("To make sure it's you.")
    // Not current-password: a browser would fill in the one it has saved.
    expect(yourPassword()).toHaveAttribute('autocomplete', 'new-password')
  })

  test('sends what was typed, hands over the answer and closes', async () => {
    const added = vi.fn(() => ADDED)
    const onAdded = vi.fn()
    mockApi({ 'POST /people': added })
    renderWithProviders(<Host onAdded={onAdded} />)
    await fillIn()
    await chooseRole('Manager')
    await save()
    expect(await screen.findByText('Closed')).toBeInTheDocument()
    expect(added).toHaveBeenCalledExactlyOnceWith({
      name: 'Sam Ortiz',
      email: 'sam@example.com',
      role: 'manager',
      your_password: MY_PASSWORD,
    })
    expect(onAdded).toHaveBeenCalledExactlyOnceWith(ADDED)
  })

  test('every field is needed, and nothing is sent without them', async () => {
    const fetchMock = mockApi({})
    renderWithProviders(<Host />)
    await userEvent.type(yourPassword(), '  ')
    await save()
    for (const label of ['Name *', 'Email *']) {
      await waitFor(() =>
        expect(screen.getByLabelText(label)).toHaveAccessibleDescription('Required.'),
      )
      expect(screen.getByLabelText(label)).toBeInvalid()
    }
    expect(yourPassword()).toHaveAccessibleDescription("To make sure it's you. Required.")
    expect(yourPassword()).toBeInvalid()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test.each([
    ['name', 'Name *', 'Use letters, numbers and symbols only.'],
    ['email', 'Email *', 'Enter an email address.'],
    ['role', 'Role *', 'Choose a role.'],
    ['your_password', 'Your password *', 'Wrong password.'],
  ])(
    'a refused %s says so under its field, and what was typed stays',
    async (name, label, message) => {
      const onAdded = vi.fn()
      mockApi({
        'POST /people': refusal(422, { detail: 'Check the fields.', errors: { [name]: message } }),
      })
      renderWithProviders(<Host onAdded={onAdded} />)
      await fillIn()
      await save()
      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(screen.getByLabelText(label)).toHaveAccessibleDescription(new RegExp(`${message}$`))
      expect(screen.getByLabelText(label)).toBeInvalid()
      expect(screen.getByLabelText('Name *')).toHaveValue('Sam Ortiz')
      expect(screen.getByLabelText('Email *')).toHaveValue('sam@example.com')
      expect(yourPassword()).toHaveValue(MY_PASSWORD)
      expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
      expect(onAdded).not.toHaveBeenCalled()
    },
  )

  test('a message about no one field shows in the dialog, which stays open', async () => {
    const message = "Couldn't reach the sign-in service. Try again in a moment."
    mockApi({ 'POST /people': refusal(503, { detail: message }) })
    renderWithProviders(<Host />)
    await fillIn()
    await save()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText('Name *')).toHaveValue('Sam Ortiz')
    expect(yourPassword()).toHaveValue(MY_PASSWORD)
  })

  test('it cannot be sent twice, or closed before the password is in', async () => {
    let answer: (added: PersonWithPassword) => void = () => {}
    const added = vi.fn(() => new Promise((resolve) => (answer = resolve)))
    const onAdded = vi.fn()
    mockApi({ 'POST /people': added })
    renderWithProviders(<Host onAdded={onAdded} />)
    await fillIn()
    await userEvent.dblClick(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    await userEvent.type(yourPassword(), '{Enter}')
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Add person' })).toBeInTheDocument()
    expect(added).toHaveBeenCalledOnce()

    answer(ADDED)
    expect(await screen.findByText('Closed')).toBeInTheDocument()
    expect(onAdded).toHaveBeenCalledExactlyOnceWith(ADDED)
    expect(added).toHaveBeenCalledOnce()
  })
})

describe('editing someone', () => {
  test('has their name and role, and not their email', async () => {
    renderWithProviders(<Host person={SAM} />)
    expect(screen.getByRole('dialog', { name: 'Edit person' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name *')).toHaveValue('Sam Ortiz')
    expect(screen.getByRole('combobox', { name: 'Role *' })).toHaveTextContent('Sales rep')
    expect(screen.queryByLabelText('Email *')).not.toBeInTheDocument()
    expect(yourPassword()).toHaveValue('')
  })

  // So that a change a teammate made meanwhile to the other one isn't undone.
  test('sends only what changed', async () => {
    const updated = vi.fn(() => SAM)
    const onAdded = vi.fn()
    mockApi({ 'PATCH /people/2': updated })
    renderWithProviders(<Host person={SAM} onAdded={onAdded} />)
    await chooseRole('Manager')
    await userEvent.type(yourPassword(), MY_PASSWORD)
    await save()
    expect(await screen.findByText('Closed')).toBeInTheDocument()
    expect(updated).toHaveBeenCalledExactlyOnceWith({ role: 'manager', your_password: MY_PASSWORD })
    expect(onAdded).not.toHaveBeenCalled()
  })

  test('someone with no name yet can have only their role changed', async () => {
    const updated = vi.fn(() => SAM)
    mockApi({ 'PATCH /people/2': updated })
    renderWithProviders(<Host person={{ ...SAM, name: '' }} />)
    expect(screen.getByLabelText('Name')).toHaveValue('') // and no * beside it
    await userEvent.type(screen.getByLabelText('Name'), '  ')
    await chooseRole('Manager')
    await userEvent.type(yourPassword(), MY_PASSWORD)
    await save()
    expect(await screen.findByText('Closed')).toBeInTheDocument()
    expect(updated).toHaveBeenCalledExactlyOnceWith({ role: 'manager', your_password: MY_PASSWORD })
  })

  test('a name that is there cannot be cleared', async () => {
    const fetchMock = mockApi({})
    renderWithProviders(<Host person={SAM} />)
    await userEvent.clear(screen.getByLabelText('Name *'))
    await userEvent.type(yourPassword(), MY_PASSWORD)
    await save()
    await waitFor(() =>
      expect(screen.getByLabelText('Name *')).toHaveAccessibleDescription('Required.'),
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('your own role cannot be changed, but your name can', async () => {
    const updated = vi.fn(() => MANAGER)
    mockApi({ 'PATCH /people/1': updated })
    renderWithProviders(<Host person={MANAGER} />)
    expect(screen.getByRole('combobox', { name: 'Role *' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Role *' })).toHaveTextContent('Manager')
    await userEvent.clear(screen.getByLabelText('Name *'))
    await userEvent.type(screen.getByLabelText('Name *'), 'Mia Lund')
    await userEvent.type(yourPassword(), MY_PASSWORD)
    await save()
    expect(await screen.findByText('Closed')).toBeInTheDocument()
    expect(updated).toHaveBeenCalledExactlyOnceWith({
      name: 'Mia Lund',
      your_password: MY_PASSWORD,
    })
  })

  test('a refusal because the last manager would go shows in the dialog', async () => {
    const message = 'Accountable needs at least one manager.'
    mockApi({ 'PATCH /people/2': refusal(409, { detail: message }) })
    renderWithProviders(<Host person={{ ...SAM, role: 'manager' }} />)
    await chooseRole('Sales rep')
    await userEvent.type(yourPassword(), MY_PASSWORD)
    await save()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('combobox', { name: 'Role *' })).toHaveTextContent('Sales rep')
  })
})
