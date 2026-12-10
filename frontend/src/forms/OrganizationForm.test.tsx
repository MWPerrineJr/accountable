import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Organization } from '@/api'
import { mockApi, renderWithProviders } from '@/test/render'
import { OrganizationForm } from './OrganizationForm'

const SAVED: Organization = {
  id: 7,
  name: 'Northwind Ltd',
  website: 'northwind.example',
  industry: 'Retail',
  notes: '',
  contacts_count: 0,
  open_deals_count: 0,
  open_pipeline: 0,
}

// Answers one call with an error status, and every other call as mockApi does.
function failCall(
  fetchMock: ReturnType<typeof mockApi>,
  key: string,
  status: number,
  payload: unknown,
) {
  const answer = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (input, init) => {
    const path = new URL(String(input), 'http://localhost').pathname.replace(/^\/api/, '')
    if (`${init?.method ?? 'GET'} ${path}` !== key) return answer(input, init)
    return new Response(JSON.stringify(payload), { status })
  })
}

function Host({
  organization,
  onSaved,
}: {
  organization?: Organization
  onSaved?: (saved: Organization) => void
}) {
  const [open, setOpen] = useState(true)
  return (
    <>
      <p>{open ? 'Dialog open' : 'Dialog closed'}</p>
      <OrganizationForm
        open={open}
        onOpenChange={setOpen}
        organization={organization}
        onSaved={onSaved}
      />
    </>
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('OrganizationForm', () => {
  test('the name field has focus when the dialog opens', async () => {
    mockApi({})
    renderWithProviders(<Host />)
    expect(screen.getByRole('heading', { name: 'Add organization' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Name *')).toHaveFocus())
  })

  test('adds an organization and closes', async () => {
    const created = vi.fn(() => SAVED)
    mockApi({ 'POST /organizations': created })
    const onSaved = vi.fn()
    renderWithProviders(<Host onSaved={onSaved} />)

    await userEvent.type(screen.getByLabelText('Name *'), 'Northwind Ltd')
    await userEvent.type(screen.getByLabelText('Industry'), 'Retail')
    await userEvent.type(screen.getByLabelText('Website'), 'northwind.example')
    await userEvent.type(screen.getByLabelText('Notes'), 'Met at a fair')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(SAVED))
    expect(created).toHaveBeenCalledWith({
      name: 'Northwind Ltd',
      industry: 'Retail',
      website: 'northwind.example',
      notes: 'Met at a fair',
    })
    expect(screen.getByText('Dialog closed')).toBeInTheDocument()
  })

  test('a blank name is required, and nothing is sent', async () => {
    const fetchMock = mockApi({})
    renderWithProviders(<Host />)

    await userEvent.type(screen.getByLabelText('Name *'), '   ')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Required.')).toBeInTheDocument()
    expect(screen.getByLabelText('Name *')).toHaveAttribute('aria-invalid', 'true')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('edits an organization, starting from its values', async () => {
    const updated = vi.fn(() => SAVED)
    mockApi({ 'PATCH /organizations/7': updated })
    renderWithProviders(<Host organization={SAVED} />)

    expect(screen.getByRole('heading', { name: 'Edit organization' })).toBeInTheDocument()
    expect(screen.getByLabelText('Industry')).toHaveValue('Retail')
    await userEvent.clear(screen.getByLabelText('Industry'))
    await userEvent.type(screen.getByLabelText('Industry'), 'Food')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(updated).toHaveBeenCalledWith({
        name: 'Northwind Ltd',
        industry: 'Food',
        website: 'northwind.example',
        notes: '',
      }),
    )
  })

  test("the server's field messages show under their fields, and the rest above the buttons", async () => {
    const fetchMock = mockApi({})
    failCall(fetchMock, 'POST /organizations', 422, {
      detail: 'Check the form.',
      errors: { website: 'Not a web address.', owner: 'Nobody owns it.' },
    })
    renderWithProviders(<Host />)

    await userEvent.type(screen.getByLabelText('Name *'), 'Northwind')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Not a web address.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Nobody owns it.')
    expect(screen.getByText('Dialog open')).toBeInTheDocument()
  })

  test('a failure with no field messages shows its message and a toast', async () => {
    const fetchMock = mockApi({})
    failCall(fetchMock, 'POST /organizations', 409, { detail: 'That name is taken.' })
    renderWithProviders(<Host />)

    await userEvent.type(screen.getByLabelText('Name *'), 'Northwind')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('That name is taken.')
    await waitFor(() => expect(screen.getAllByText('That name is taken.')).toHaveLength(2))
  })

  test('only field messages for this form leave nothing above the buttons', async () => {
    const fetchMock = mockApi({})
    failCall(fetchMock, 'POST /organizations', 422, {
      detail: 'Check the form.',
      errors: { name: 'Already exists.' },
    })
    renderWithProviders(<Host />)

    await userEvent.type(screen.getByLabelText('Name *'), 'Northwind')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Already exists.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test('Cancel closes without saving', async () => {
    const fetchMock = mockApi({})
    renderWithProviders(<Host />)

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.getByText('Dialog closed')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
