import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { addDays } from 'date-fns'
import { useState } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Contact, Deal, Organization, Stage } from '@/crm/api'
import { isoDate } from '@/lib/periods'
import { EditPage, RECORD_KEY } from '@/test/EditPage'
import { arrive, mockApi, renderWithProviders } from '@/test/render'
import { DealForm } from './DealForm'

function organization(id: number, name: string): Organization {
  return {
    id,
    name,
    industry: '',
    website: '',
    notes: '',
    contacts_count: 0,
    open_deals_count: 0,
    open_pipeline: 0,
    updated_at: '2026-11-02T09:00:00Z',
  }
}

function contact(id: number, name: string, organizationId: number): Contact {
  return {
    id,
    name,
    email: '',
    phone: '',
    job_title: 'Buyer',
    status: 'lead',
    organization_id: organizationId,
    organization_name: '',
    updated_at: '2026-11-02T09:00:00Z',
  }
}

const ORGANIZATIONS = [organization(1, 'Northwind Ltd'), organization(2, 'Contoso')]
const CONTACTS = [contact(10, 'Jane Doe', 1), contact(11, 'Bob Ray', 1), contact(20, 'Cy Diaz', 2)]

const DEAL: Deal = {
  id: 5,
  name: 'Store refit',
  organization_id: 1,
  organization_name: 'Northwind Ltd',
  contact_id: 10,
  contact_name: 'Jane Doe',
  stage: 'qualified',
  furthest_stage: 'qualified',
  value_usd: 48000,
  term_months: 12,
  tcv: 48000,
  probability: 30,
  close_date: '2026-12-31',
  position: 0,
  created_at: '2026-11-01T09:00:00',
  updated_at: '2026-11-02T09:00:00Z',
  late: false,
  on_board: true,
}

function Host(props: {
  deal?: Deal
  stage?: Stage
  organizationId?: number
  contactId?: number
  onSaved?: (saved: Deal) => void
}) {
  const [open, setOpen] = useState(true)
  return (
    <>
      <p>{open ? 'Dialog open' : 'Dialog closed'}</p>
      <DealForm open={open} onOpenChange={setOpen} {...props} />
    </>
  )
}

function lists(extra: Record<string, unknown> = {}) {
  return mockApi({ 'GET /organizations': ORGANIZATIONS, 'GET /contacts': CONTACTS, ...extra })
}

async function choose(combobox: string, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name: combobox }))
  await userEvent.click(await screen.findByRole('option', { name: new RegExp(option) }))
}

async function retype(label: string, text: string) {
  await userEvent.clear(screen.getByLabelText(label))
  await userEvent.type(screen.getByLabelText(label), text)
}

afterEach(() => vi.unstubAllGlobals())

describe('DealForm', () => {
  test('the name field has focus when the dialog opens', async () => {
    lists()
    renderWithProviders(<Host />)
    expect(screen.getByRole('heading', { name: 'Add deal' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Name *')).toHaveFocus())
  })

  test("adds a deal in a column, with that stage's defaults", async () => {
    const created = vi.fn(() => DEAL)
    lists({ 'POST /deals': created })
    const onSaved = vi.fn()
    renderWithProviders(<Host stage="proposal" onSaved={onSaved} />)

    expect(screen.getByRole('combobox', { name: 'Stage *' })).toHaveTextContent('Proposal')
    expect(screen.getByLabelText('Probability of close (%) *')).toHaveValue(50)
    const contactPicker = screen.getByRole('combobox', { name: 'Main contact *' })
    expect(contactPicker).toBeDisabled()
    expect(contactPicker).toHaveTextContent('Choose the organization first')

    await userEvent.type(screen.getByLabelText('Name *'), 'Store refit')
    await choose('Organization *', 'Northwind Ltd')
    await userEvent.click(screen.getByRole('combobox', { name: 'Main contact *' }))
    // Only the contacts at the chosen organization are offered.
    expect(await screen.findByRole('option', { name: /Jane Doe/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Bob Ray/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Cy Diaz/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('option', { name: /Jane Doe/ }))
    await retype('ACV (US dollars a year) *', '60000')
    await retype('Contract term (months) *', '24')
    expect(screen.getByTestId('form-tcv')).toHaveTextContent('$120,000')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(DEAL))
    expect(created).toHaveBeenCalledWith({
      name: 'Store refit',
      organization_id: 1,
      contact_id: 10,
      stage: 'proposal',
      value_usd: 60000,
      term_months: 24,
      probability: 50,
      close_date: isoDate(addDays(new Date(), 30)),
    })
    expect(screen.getByText('Dialog closed')).toBeInTheDocument()
  })

  test('the TCV shows a dash while the ACV is empty', async () => {
    lists()
    renderWithProviders(<Host />)

    expect(screen.getByTestId('form-tcv')).toHaveTextContent('$0')
    await userEvent.clear(screen.getByLabelText('ACV (US dollars a year) *'))

    expect(screen.getByTestId('form-tcv')).toHaveTextContent('–')
  })

  test('the name, organization, main contact and close date are required', async () => {
    const created = vi.fn(() => DEAL)
    lists({ 'POST /deals': created })
    renderWithProviders(<Host />)

    await userEvent.clear(screen.getByLabelText('Close date *'))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Choose an organization.')).toBeInTheDocument()
    expect(screen.getByText('Choose a main contact.')).toBeInTheDocument()
    expect(screen.getAllByText('Required.')).toHaveLength(2)
    expect(screen.getByLabelText('Close date *')).toHaveAttribute('aria-invalid', 'true')
    expect(created).not.toHaveBeenCalled()
  })

  test('choosing another organization clears the main contact', async () => {
    lists()
    renderWithProviders(<Host organizationId={1} contactId={10} />)

    const contactPicker = screen.getByRole('combobox', { name: 'Main contact *' })
    await waitFor(() => expect(contactPicker).toHaveTextContent('Jane Doe'))

    await choose('Organization *', 'Northwind Ltd')
    expect(contactPicker).toHaveTextContent('Jane Doe')

    await choose('Organization *', 'Contoso')
    expect(contactPicker).toHaveTextContent('Choose a contact')
  })

  test('editing sends only the fields that changed', async () => {
    const updated = vi.fn(() => DEAL)
    lists({ 'PATCH /deals/5': updated })
    renderWithProviders(<Host deal={DEAL} />)

    expect(screen.getByRole('heading', { name: 'Edit deal' })).toBeInTheDocument()
    expect(screen.getByLabelText('Close date *')).toHaveValue('2026-12-31')
    expect(screen.getByTestId('form-tcv')).toHaveTextContent('$48,000')
    await retype('Name *', 'Store refit, phase 2')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(updated).toHaveBeenCalledWith({
        name: 'Store refit, phase 2',
        seen_updated_at: '2026-11-02T09:00:00Z',
      }),
    )
  })

  test("a new stage shows its default probability, but doesn't send it", async () => {
    const updated = vi.fn(() => DEAL)
    lists({ 'PATCH /deals/5': updated })
    renderWithProviders(<Host deal={DEAL} />)

    expect(screen.getByLabelText('Probability of close (%) *')).toHaveValue(30)
    await choose('Stage *', 'Negotiation')
    expect(screen.getByLabelText('Probability of close (%) *')).toHaveValue(75)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(updated).toHaveBeenCalledWith({
        stage: 'negotiation',
        seen_updated_at: '2026-11-02T09:00:00Z',
      }),
    )
  })

  test("a teammate's change leaves the typing alone, and saving says what the form opened with", async () => {
    const updated = vi.fn(() => DEAL)
    lists({ 'PATCH /deals/5': updated })
    const { queryClient } = renderWithProviders(
      <EditPage record={DEAL}>
        {(deal, open, setOpen) => <DealForm open={open} onOpenChange={setOpen} deal={deal} />}
      </EditPage>,
    )

    await retype('Name *', 'Store refit, phase 2')
    const changed = { ...DEAL, value_usd: 90000, updated_at: '2026-11-03T15:30:00Z' }
    await arrive(queryClient, RECORD_KEY, changed)
    expect(screen.getByLabelText('Name *')).toHaveValue('Store refit, phase 2')
    expect(screen.getByLabelText('ACV (US dollars a year) *')).toHaveValue(48000)

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(updated).toHaveBeenCalledWith({
        name: 'Store refit, phase 2',
        seen_updated_at: '2026-11-02T09:00:00Z',
      }),
    )
  })

  test('opening again shows the record as it is now, without what was typed', async () => {
    lists()
    const { queryClient } = renderWithProviders(
      <EditPage record={DEAL}>
        {(deal, open, setOpen) => <DealForm open={open} onOpenChange={setOpen} deal={deal} />}
      </EditPage>,
    )

    await retype('Name *', 'Store refit, phase 2')
    await arrive(queryClient, RECORD_KEY, { ...DEAL, value_usd: 90000 })
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByLabelText('Name *')).toHaveValue('Store refit')
    expect(screen.getByLabelText('ACV (US dollars a year) *')).toHaveValue(90000)
  })
})
