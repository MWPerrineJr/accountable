import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Contact, Deal, DeletePreview, OrganizationDetail } from '@/crm/api'
import { mockApi, renderWithProviders } from '@/test/render'
import OrganizationPage from './OrganizationPage'

function contact(extra: Partial<Contact> = {}): Contact {
  return {
    id: 5,
    name: 'Ann Lee',
    email: 'ann@northwind.test',
    phone: '',
    job_title: 'Head of Ops',
    status: 'customer',
    organization_id: 7,
    organization_name: 'Northwind Ltd',
    updated_at: '2026-11-02T09:00:00Z',
    ...extra,
  }
}

function deal(extra: Partial<Deal> = {}): Deal {
  return {
    id: 3,
    name: 'Alpha rollout',
    organization_id: 7,
    organization_name: 'Northwind Ltd',
    contact_id: 5,
    contact_name: 'Ann Lee',
    stage: 'negotiation',
    furthest_stage: 'negotiation',
    value_usd: 48000,
    term_months: 12,
    tcv: 48000,
    probability: 75,
    close_date: '2027-01-15',
    position: 0,
    created_at: '2026-02-01T09:00:00',
    updated_at: '2026-11-02T09:00:00Z',
    late: false,
    on_board: true,
    ...extra,
  }
}

function organization(extra: Partial<OrganizationDetail> = {}): OrganizationDetail {
  return {
    id: 7,
    name: 'Northwind Ltd',
    website: 'northwind.test',
    industry: 'Logistics',
    notes: 'Met at the expo.\nPrefers email.',
    updated_at: '2026-11-02T09:00:00Z',
    created_at: '2026-02-01T09:00:00',
    created_by: 'Dana Lee',
    updated_by: 'Sam Ortiz',
    contacts: [contact(), contact({ id: 6, name: 'Bob Ray', job_title: 'CFO', status: 'lead' })],
    deals: [deal()],
    ...extra,
  }
}

function preview(): DeletePreview {
  return {
    record_type: 'organization',
    record_id: 7,
    label: 'Northwind Ltd',
    counts: { contact: 2, deal: 1, activity: 0 },
    names: { contact: ['Ann Lee', 'Bob Ray'], deal: ['Alpha rollout'] },
    blocked: null,
  }
}

function show() {
  return renderWithProviders(<OrganizationPage />, {
    path: '/organizations/7',
    route: '/organizations/:id',
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('OrganizationPage', () => {
  test('shows its details, contacts and deals, with links to each', async () => {
    mockApi({ 'GET /organizations/7': organization() })
    show()

    expect(await screen.findByRole('heading', { name: 'Northwind Ltd' })).toBeInTheDocument()
    expect(screen.getByText('Logistics · northwind.test')).toBeInTheDocument()
    expect(screen.getByText('Logistics')).toBeInTheDocument()
    expect(screen.getByText('northwind.test')).toBeInTheDocument()
    expect(screen.getByText(/Met at the expo\./)).toBeInTheDocument()

    expect(screen.getByText('2 contacts')).toBeInTheDocument()
    const contacts = screen.getByRole('list', { name: 'Contacts' })
    expect(within(contacts).getByRole('link', { name: 'Ann Lee' })).toHaveAttribute(
      'href',
      '/contacts/5',
    )
    expect(within(contacts).getByRole('link', { name: 'Bob Ray' })).toHaveAttribute(
      'href',
      '/contacts/6',
    )
    expect(within(contacts).getByText('CFO')).toBeInTheDocument()
    expect(within(contacts).getByText('Customer')).toBeInTheDocument()

    expect(screen.getByText('1 deal')).toBeInTheDocument()
    const deals = screen.getByRole('list', { name: 'Deals' })
    expect(within(deals).getByRole('link', { name: 'Alpha rollout' })).toHaveAttribute(
      'href',
      '/deals/3',
    )
    expect(screen.getByRole('button', { name: 'Add deal' })).toBeEnabled()
    expect(
      screen.getByText('Added 1 Feb 2026 by Dana Lee · Last changed 2 Nov 2026 by Sam Ortiz'),
    ).toBeInTheDocument()
  })

  test('with nothing in it, it says so and a deal waits for a contact', async () => {
    mockApi({
      'GET /organizations/7': organization({
        website: '',
        industry: '',
        notes: '',
        contacts: [],
        deals: [],
      }),
    })
    show()

    expect(await screen.findByRole('heading', { name: 'Northwind Ltd' })).toBeInTheDocument()
    expect(screen.getAllByText('–')).toHaveLength(3)
    expect(screen.getByText('No contacts here yet. Add the first one.')).toBeInTheDocument()
    expect(screen.getByText('No deals here yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add deal' })).toBeDisabled()
  })

  test('Edit opens the organization form', async () => {
    mockApi({ 'GET /organizations/7': organization() })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    expect(await screen.findByRole('dialog', { name: 'Edit organization' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  test('Add contact and Add deal open their forms', async () => {
    mockApi({
      'GET /organizations/7': organization(),
      'GET /organizations': [],
      'GET /contacts': [],
    })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Add contact' }))
    expect(await screen.findByRole('dialog', { name: 'Add contact' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: 'Add deal' }))
    expect(await screen.findByRole('dialog', { name: 'Add deal' })).toBeInTheDocument()
  })

  test('deleting the organization goes back to the list', async () => {
    mockApi({
      'GET /organizations/7': organization(),
      'GET /deletions/preview/organization/7': preview(),
      'DELETE /organizations/7': {
        id: 9,
        record_type: 'organization',
        record_id: 7,
        label: 'Northwind Ltd',
      },
    })
    const { router } = show()

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Northwind Ltd?' })
    expect(within(dialog).getByText('Also deletes 2 contacts and 1 deal.')).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/organizations'))
  })

  test('an organization that is gone says so and links back to the list', async () => {
    mockApi({})
    show()

    expect(
      await screen.findByText(
        'This organization was deleted, or never existed. Recently deleted can bring it back.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the list' })).toHaveAttribute(
      'href',
      '/organizations',
    )
  })

  test('any other failure shows its message', async () => {
    mockApi({
      'GET /organizations/7': () => {
        throw new Error('offline')
      },
    })
    show()

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach Accountable.")
  })
})
