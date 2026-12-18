import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Activity, ContactDetail, Deal, DeletePreview } from '@/crm/api'
import { mockApi, renderWithProviders } from '@/test/render'
import ContactPage from './ContactPage'

function activity(extra: Partial<Activity> = {}): Activity {
  return {
    id: 11,
    type: 'email',
    description: 'Sent the proposal',
    occurred_at: '2026-03-02T10:00:00',
    follow_up_date: null,
    done: false,
    contact_id: 5,
    contact_name: 'Ann Lee',
    deal_id: null,
    deal_name: null,
    organization_name: 'Northwind Ltd',
    from_stage: null,
    to_stage: null,
    created_by: 'Dana Lee',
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
    stage: 'proposal',
    furthest_stage: 'proposal',
    value_usd: 48000,
    term_months: 12,
    tcv: 48000,
    probability: 50,
    close_date: '2027-01-15',
    position: 0,
    created_at: '2026-02-01T09:00:00',
    updated_at: '2026-11-02T09:00:00Z',
    late: false,
    on_board: true,
    ...extra,
  }
}

function contact(extra: Partial<ContactDetail> = {}): ContactDetail {
  return {
    id: 5,
    name: 'Ann Lee',
    email: 'ann@northwind.test',
    phone: '+1 555 0100',
    job_title: 'Head of Ops',
    status: 'qualified',
    organization_id: 7,
    organization_name: 'Northwind Ltd',
    updated_at: '2026-11-02T09:00:00Z',
    created_at: '2026-02-01T09:00:00',
    created_by: 'Dana Lee',
    updated_by: 'Sam Ortiz',
    deals: [],
    timeline: [],
    ...extra,
  }
}

function preview(): DeletePreview {
  return {
    record_type: 'contact',
    record_id: 5,
    label: 'Ann Lee',
    counts: { contact: 0, deal: 1, activity: 0 },
    names: { contact: [], deal: ['Alpha rollout'] },
    blocked: null,
  }
}

function show() {
  return renderWithProviders(<ContactPage />, { path: '/contacts/5', route: '/contacts/:id' })
}

afterEach(() => vi.unstubAllGlobals())

describe('ContactPage', () => {
  test('shows their details, organization link and deals', async () => {
    mockApi({ 'GET /contacts/5': contact({ deals: [deal()] }) })
    show()

    expect(await screen.findByRole('heading', { name: 'Ann Lee' })).toBeInTheDocument()
    expect(screen.getByText('Head of Ops at Northwind Ltd')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Northwind Ltd' })).toHaveAttribute(
      'href',
      '/organizations/7',
    )
    expect(screen.getByText('Qualified')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'ann@northwind.test' })).toHaveAttribute(
      'href',
      'mailto:ann@northwind.test',
    )
    expect(screen.getByText('+1 555 0100')).toBeInTheDocument()

    expect(screen.getByText('1 deal as main contact')).toBeInTheDocument()
    const deals = screen.getByRole('list', { name: 'Deals' })
    expect(within(deals).getByRole('link', { name: 'Alpha rollout' })).toHaveAttribute(
      'href',
      '/deals/3',
    )
    expect(
      screen.getByText('Added 1 Feb 2026 by Dana Lee · Last changed 2 Nov 2026 by Sam Ortiz'),
    ).toBeInTheDocument()
  })

  test('missing details show a dash, and no deals says so', async () => {
    mockApi({ 'GET /contacts/5': contact({ job_title: '', email: '', phone: '' }) })
    show()

    expect(await screen.findByText('Northwind Ltd', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getAllByText('–')).toHaveLength(3)
    expect(screen.getByText('0 deals as main contact')).toBeInTheDocument()
    expect(screen.getByText('No deals with them yet.')).toBeInTheDocument()
  })

  test('the timeline links deal activities, and a new activity is logged on the contact', async () => {
    let logged: unknown
    mockApi({
      'GET /contacts/5': contact({
        timeline: [
          activity({
            id: 12,
            type: 'call',
            description: 'Pricing call',
            deal_id: 3,
            deal_name: 'Alpha rollout',
          }),
          activity(),
        ],
      }),
      'POST /activities': (body: unknown) => {
        logged = body
        return activity({ id: 13, description: 'Left a voicemail' })
      },
    })
    show()

    const entries = await screen.findAllByTestId('timeline-entry')
    expect(entries).toHaveLength(2)
    expect(within(entries[0]).getByRole('link', { name: 'Alpha rollout' })).toHaveAttribute(
      'href',
      '/deals/3',
    )
    expect(entries[1]).toHaveTextContent('Sent the proposal')

    await userEvent.type(screen.getByLabelText(/What happened/), 'Left a voicemail')
    await userEvent.click(screen.getByRole('button', { name: 'Log activity' }))
    await waitFor(() =>
      expect(logged).toMatchObject({ description: 'Left a voicemail', contact_id: 5 }),
    )
    expect(logged).not.toHaveProperty('deal_id')
  })

  test('Edit opens the contact form', async () => {
    mockApi({ 'GET /contacts/5': contact(), 'GET /organizations': [] })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    expect(await screen.findByRole('dialog', { name: 'Edit contact' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  test('Add deal opens the deal form', async () => {
    mockApi({ 'GET /contacts/5': contact(), 'GET /organizations': [], 'GET /contacts': [] })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Add deal' }))
    expect(await screen.findByRole('dialog', { name: 'Add deal' })).toBeInTheDocument()
  })

  test('deleting the contact goes back to the contacts list', async () => {
    mockApi({
      'GET /contacts/5': contact(),
      'GET /deletions/preview/contact/5': preview(),
      'DELETE /contacts/5': { id: 9, record_type: 'contact', record_id: 5, label: 'Ann Lee' },
    })
    const { router } = show()

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Ann Lee?' })
    expect(within(dialog).getByText('Including Alpha rollout.')).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/contacts'))
  })

  test('a contact who is gone says so and links back to the list', async () => {
    mockApi({})
    show()

    expect(
      await screen.findByText(
        'This contact was deleted, or never existed. Recently deleted can bring it back.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the list' })).toHaveAttribute(
      'href',
      '/contacts',
    )
  })

  test('any other failure shows its message', async () => {
    mockApi({
      'GET /contacts/5': () => {
        throw new Error('offline')
      },
    })
    show()

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach Accountable.")
  })
})
