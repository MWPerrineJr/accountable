import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Contact, Organization } from '@/crm/api'
import { EditPage, RECORD_KEY } from '@/test/EditPage'
import { arrive, mockApi, renderWithProviders } from '@/test/render'
import { ContactForm } from './ContactForm'

function organization(id: number, name: string, industry: string): Organization {
  return {
    id,
    name,
    industry,
    website: '',
    notes: '',
    contacts_count: 0,
    open_deals_count: 0,
    open_pipeline: 0,
    updated_at: '2026-11-02T09:00:00Z',
  }
}

const ORGANIZATIONS = [organization(1, 'Northwind Ltd', 'Retail'), organization(2, 'Contoso', '')]

const JANE: Contact = {
  id: 4,
  name: 'Jane Doe',
  email: 'jane@northwind.example',
  phone: '555 0100',
  job_title: 'Buyer',
  status: 'qualified',
  organization_id: 1,
  organization_name: 'Northwind Ltd',
  updated_at: '2026-11-02T09:00:00Z',
}

function Host(props: {
  contact?: Contact
  organizationId?: number
  onSaved?: (saved: Contact) => void
}) {
  const [open, setOpen] = useState(true)
  return (
    <>
      <p>{open ? 'Dialog open' : 'Dialog closed'}</p>
      <ContactForm open={open} onOpenChange={setOpen} {...props} />
    </>
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('ContactForm', () => {
  test('the name field has focus when the dialog opens', async () => {
    mockApi({ 'GET /organizations': ORGANIZATIONS })
    renderWithProviders(<Host />)
    expect(screen.getByRole('heading', { name: 'Add contact' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Name *')).toHaveFocus())
  })

  test('adds a contact at the chosen organization', async () => {
    const created = vi.fn(() => JANE)
    mockApi({ 'GET /organizations': ORGANIZATIONS, 'POST /contacts': created })
    const onSaved = vi.fn()
    renderWithProviders(<Host onSaved={onSaved} />)

    await userEvent.type(screen.getByLabelText('Name *'), 'Jane Doe')
    await userEvent.click(screen.getByRole('combobox', { name: 'Organization *' }))
    await userEvent.click(await screen.findByRole('option', { name: /Northwind Ltd/ }))
    await userEvent.type(screen.getByLabelText('Job title'), 'Buyer')
    await userEvent.type(screen.getByLabelText('Email'), 'jane@northwind.example')
    await userEvent.type(screen.getByLabelText('Phone'), '555 0100')
    await userEvent.click(screen.getByRole('combobox', { name: 'Status *' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Qualified' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(JANE))
    expect(created).toHaveBeenCalledWith({
      name: 'Jane Doe',
      organization_id: 1,
      email: 'jane@northwind.example',
      phone: '555 0100',
      job_title: 'Buyer',
      status: 'qualified',
    })
    expect(screen.getByText('Dialog closed')).toBeInTheDocument()
  })

  test('the name and organization are required', async () => {
    const created = vi.fn(() => JANE)
    mockApi({ 'GET /organizations': ORGANIZATIONS, 'POST /contacts': created })
    renderWithProviders(<Host />)

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Required.')).toBeInTheDocument()
    expect(screen.getByText('Choose an organization.')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Organization *' })).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(created).not.toHaveBeenCalled()
  })

  test('adding from an organization starts with it chosen', async () => {
    const created = vi.fn(() => JANE)
    mockApi({ 'GET /organizations': ORGANIZATIONS, 'POST /contacts': created })
    renderWithProviders(<Host organizationId={2} />)

    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Organization *' })).toHaveTextContent('Contoso'),
    )
    await userEvent.type(screen.getByLabelText('Name *'), 'Sam Roe')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(created).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Sam Roe', organization_id: 2, status: 'lead' }),
      ),
    )
  })

  test('edits a contact, starting from its values', async () => {
    const updated = vi.fn(() => JANE)
    mockApi({ 'GET /organizations': ORGANIZATIONS, 'PATCH /contacts/4': updated })
    renderWithProviders(<Host contact={JANE} />)

    expect(screen.getByRole('heading', { name: 'Edit contact' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveValue('jane@northwind.example')
    expect(screen.getByRole('combobox', { name: 'Status *' })).toHaveTextContent('Qualified')
    await userEvent.clear(screen.getByLabelText('Phone'))
    await userEvent.type(screen.getByLabelText('Phone'), '555 0199')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(updated).toHaveBeenCalledWith({
        name: 'Jane Doe',
        organization_id: 1,
        email: 'jane@northwind.example',
        phone: '555 0199',
        job_title: 'Buyer',
        status: 'qualified',
        seen_updated_at: '2026-11-02T09:00:00Z',
      }),
    )
  })

  test("a teammate's change leaves the typing alone, and saving says what the form opened with", async () => {
    const updated = vi.fn(() => JANE)
    mockApi({ 'GET /organizations': ORGANIZATIONS, 'PATCH /contacts/4': updated })
    const { queryClient } = renderWithProviders(
      <EditPage record={JANE}>
        {(contact, open, setOpen) => (
          <ContactForm open={open} onOpenChange={setOpen} contact={contact} />
        )}
      </EditPage>,
    )

    await userEvent.type(screen.getByLabelText('Job title'), ' in chief')
    const changed = { ...JANE, phone: '555 0142', updated_at: '2026-11-03T15:30:00Z' }
    await arrive(queryClient, RECORD_KEY, changed)
    expect(screen.getByLabelText('Job title')).toHaveValue('Buyer in chief')
    expect(screen.getByLabelText('Phone')).toHaveValue('555 0100')

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(updated).toHaveBeenCalledWith(
        expect.objectContaining({ seen_updated_at: '2026-11-02T09:00:00Z' }),
      ),
    )
  })

  test('opening again starts afresh, even when no field changed', async () => {
    mockApi({ 'GET /organizations': ORGANIZATIONS })
    const { queryClient } = renderWithProviders(
      <EditPage record={JANE}>
        {(contact, open, setOpen) => (
          <ContactForm open={open} onOpenChange={setOpen} contact={contact} />
        )}
      </EditPage>,
    )

    await userEvent.type(screen.getByLabelText('Job title'), ' in chief')
    await arrive(queryClient, RECORD_KEY, { ...JANE, updated_at: '2026-11-03T15:30:00Z' })
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByLabelText('Job title')).toHaveValue('Buyer')
  })
})
