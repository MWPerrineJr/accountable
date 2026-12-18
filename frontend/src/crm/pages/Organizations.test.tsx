import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { DeletePreview, Organization } from '@/crm/api'
import { mockApi, renderWithProviders } from '@/test/render'
import Organizations from './Organizations'

function organization(extra: Partial<Organization> = {}): Organization {
  return {
    id: 7,
    name: 'Northwind Ltd',
    website: 'northwind.test',
    industry: 'Logistics',
    notes: '',
    contacts_count: 4,
    open_deals_count: 2,
    open_pipeline: 96000,
    updated_at: '2026-11-02T09:00:00Z',
    ...extra,
  }
}

const ORGANIZATIONS = [
  organization(),
  organization({
    id: 8,
    name: 'Acme Corp',
    website: 'acme.test',
    industry: 'Manufacturing',
    contacts_count: 1,
    open_deals_count: 0,
    open_pipeline: 0,
  }),
  organization({
    id: 9,
    name: 'Contoso',
    website: 'contoso.test',
    industry: 'Software',
    contacts_count: 9,
    open_deals_count: 5,
    open_pipeline: 250000,
  }),
]

function preview(): DeletePreview {
  return {
    record_type: 'organization',
    record_id: 8,
    label: 'Acme Corp',
    counts: { contact: 1, deal: 0, activity: 0 },
    names: { contact: ['Cy Diaz'], deal: [] },
    blocked: null,
  }
}

function show() {
  return renderWithProviders(<Organizations />, { path: '/organizations' })
}

/** The organization names in the order the table shows them. */
function names() {
  const table = screen.getByRole('table', { name: 'Organizations' })
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent)
}

afterEach(() => vi.unstubAllGlobals())

describe('Organizations', () => {
  test('lists every organization with its counts and open pipeline', async () => {
    mockApi({ 'GET /organizations': ORGANIZATIONS })
    show()

    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
    expect(await screen.findByText('3 organizations')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Northwind Ltd' })).toHaveAttribute(
      'href',
      '/organizations/7',
    )
    const row = screen.getByRole('link', { name: 'Northwind Ltd' }).closest('tr')!
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['Northwind Ltd', 'Logistics', 'northwind.test', '4', '2', '$96,000', ''])
  })

  test('sorts by a heading, and a second click reverses the order', async () => {
    mockApi({ 'GET /organizations': ORGANIZATIONS })
    show()
    await screen.findByText('3 organizations')

    await userEvent.click(screen.getByRole('button', { name: 'Name' }))
    expect(names()).toEqual(['Acme Corp', 'Contoso', 'Northwind Ltd'])
    await userEvent.click(screen.getByRole('button', { name: 'Name' }))
    expect(names()).toEqual(['Northwind Ltd', 'Contoso', 'Acme Corp'])

    // Numbers sort as numbers, largest first.
    await userEvent.click(screen.getByRole('button', { name: 'Open pipeline' }))
    expect(names()).toEqual(['Contoso', 'Northwind Ltd', 'Acme Corp'])
    await userEvent.click(screen.getByRole('button', { name: 'Open pipeline' }))
    expect(names()).toEqual(['Acme Corp', 'Northwind Ltd', 'Contoso'])
  })

  test('search narrows the list, and says when nothing matches', async () => {
    mockApi({ 'GET /organizations': ORGANIZATIONS })
    show()
    await screen.findByText('3 organizations')

    const search = screen.getByRole('searchbox', { name: 'Search organizations' })
    await userEvent.type(search, 'soft')
    expect(names()).toEqual(['Contoso'])

    await userEvent.clear(search)
    await userEvent.type(search, 'zzz')
    expect(screen.getByText('No organization matches your search.')).toBeInTheDocument()
  })

  test('with no organizations, it invites adding the first', async () => {
    mockApi({ 'GET /organizations': [] })
    show()

    expect(await screen.findByText('0 organizations')).toBeInTheDocument()
    expect(screen.getByText('No organizations yet. Add the first one.')).toBeInTheDocument()
  })

  test('clicking a row opens the organization', async () => {
    mockApi({ 'GET /organizations': ORGANIZATIONS })
    const { router } = show()

    await userEvent.click(await screen.findByText('Software'))
    expect(router.state.location.pathname).toBe('/organizations/9')
  })

  test('Add organization and a row Edit open the form', async () => {
    mockApi({ 'GET /organizations': ORGANIZATIONS })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Add organization' }))
    expect(await screen.findByRole('dialog', { name: 'Add organization' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 8' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit organization' })
    expect(within(dialog).getByDisplayValue('Acme Corp')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  test('a row Delete asks first, and Cancel keeps it', async () => {
    mockApi({
      'GET /organizations': ORGANIZATIONS,
      'GET /deletions/preview/organization/8': preview(),
    })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Actions for row 8' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Acme Corp?' })
    expect(within(dialog).getByText('Also deletes 1 contact.')).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'Acme Corp' })).toBeInTheDocument()
  })

  test('a failed load shows its message', async () => {
    mockApi({
      'GET /organizations': () => {
        throw new Error('offline')
      },
    })
    show()

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach Accountable.")
  })
})
