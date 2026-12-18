import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Contact } from '@/crm/api'
import { mockApi, renderWithProviders } from '@/test/render'
import Contacts from './Contacts'

function makeContact(extra: Partial<Contact> = {}): Contact {
  return {
    id: 1,
    name: 'Ann Lee',
    email: 'ann@northwind.test',
    phone: '555 0101',
    job_title: 'CFO',
    status: 'lead',
    organization_id: 7,
    organization_name: 'Northwind Ltd',
    updated_at: '2026-11-02T09:00:00Z',
    ...extra,
  }
}

const CONTACTS = [
  makeContact(),
  makeContact({
    id: 2,
    name: 'Bob Ray',
    email: 'bob@contoso.test',
    job_title: 'CTO',
    status: 'customer',
    organization_id: 8,
    organization_name: 'Contoso',
  }),
  makeContact({ id: 3, name: 'Cy Diaz', job_title: 'Buyer', status: 'qualified' }),
]

function showContacts(contacts: Contact[] = CONTACTS) {
  mockApi({ 'GET /contacts': contacts, 'GET /organizations': [] })
  return renderWithProviders(<Contacts />, { path: '/contacts', route: '/contacts' })
}

function names(): string[] {
  const table = screen.getByRole('table', { name: 'Contacts' })
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent ?? '')
}

afterEach(() => vi.unstubAllGlobals())

describe('Contacts', () => {
  test('shows loading, then every contact with a count', async () => {
    showContacts()
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
    expect(await screen.findByText('3 contacts')).toBeInTheDocument()
    expect(names()).toEqual(['Ann Lee', 'Bob Ray', 'Cy Diaz'])
    expect(screen.getByRole('link', { name: 'Contoso' })).toHaveAttribute(
      'href',
      '/organizations/8',
    )
    expect(screen.getByText('Customer')).toBeInTheDocument()
  })

  test('a failed load shows the error', async () => {
    mockApi({})
    renderWithProviders(<Contacts />, { path: '/contacts', route: '/contacts' })
    expect(await screen.findByRole('alert')).toHaveTextContent('Not found')
  })

  test('no contacts yet invites adding one', async () => {
    showContacts([])
    expect(await screen.findByText('No contacts yet. Add the first one.')).toBeInTheDocument()
    expect(screen.getByText('0 contacts')).toBeInTheDocument()
  })

  test('the status filter narrows the list', async () => {
    const user = userEvent.setup()
    showContacts()
    await screen.findByText('3 contacts')
    await user.click(screen.getByRole('radio', { name: 'Customers' }))
    expect(names()).toEqual(['Bob Ray'])
    expect(screen.getByText('1 contact')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Qualified' }))
    expect(names()).toEqual(['Cy Diaz'])
    await user.click(screen.getByRole('radio', { name: 'All' }))
    expect(names()).toHaveLength(3)
  })

  test('search with no match says so', async () => {
    const user = userEvent.setup()
    showContacts()
    await screen.findByText('3 contacts')
    await user.type(screen.getByRole('searchbox', { name: 'Search contacts' }), 'contoso')
    expect(names()).toEqual(['Bob Ray'])
    await user.type(screen.getByRole('searchbox', { name: 'Search contacts' }), 'zzz')
    expect(screen.getByText('No contact matches.')).toBeInTheDocument()
  })

  test('clicking a heading sorts by it', async () => {
    const user = userEvent.setup()
    showContacts()
    await screen.findByText('3 contacts')
    await user.click(screen.getByRole('button', { name: 'Job title' }))
    expect(names()).toEqual(['Cy Diaz', 'Ann Lee', 'Bob Ray'])
  })

  test('clicking a row opens the contact', async () => {
    const user = userEvent.setup()
    const { router } = showContacts()
    await screen.findByText('3 contacts')
    await user.click(screen.getByText('bob@contoso.test'))
    expect(router.state.location.pathname).toBe('/contacts/2')
  })

  test("a row's organization link goes there, not to the contact", async () => {
    const user = userEvent.setup()
    const { router } = showContacts()
    await screen.findByText('3 contacts')
    await user.click(screen.getByRole('link', { name: 'Contoso' }))
    expect(router.state.location.pathname).toBe('/organizations/8')
  })

  test('Add contact opens an empty form, and closing it hides it', async () => {
    const user = userEvent.setup()
    showContacts()
    await screen.findByText('3 contacts')
    await user.click(screen.getByRole('button', { name: 'Add contact' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add contact' })
    expect(within(dialog).getByLabelText(/Name/)).toHaveValue('')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  test('Edit opens the form filled in', async () => {
    const user = userEvent.setup()
    showContacts()
    await screen.findByText('3 contacts')
    await user.click(screen.getByRole('button', { name: 'Actions for row 2' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit contact' })
    expect(within(dialog).getByLabelText(/Name/)).toHaveValue('Bob Ray')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  test('Delete asks first, and closing the dialog keeps the contact', async () => {
    const user = userEvent.setup()
    mockApi({
      'GET /contacts': CONTACTS,
      'GET /deletions/preview/contact/1': {
        record_type: 'contact',
        record_id: 1,
        label: 'Ann Lee',
        counts: { contact: 0, deal: 0, activity: 0 },
        names: { contact: [], deal: [] },
        blocked: null,
      },
    })
    renderWithProviders(<Contacts />, { path: '/contacts', route: '/contacts' })
    await screen.findByText('3 contacts')
    await user.click(screen.getByRole('button', { name: 'Actions for row 1' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    expect(await screen.findByRole('heading', { name: 'Delete Ann Lee?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Delete Ann Lee?' })).not.toBeInTheDocument(),
    )
  })
})
