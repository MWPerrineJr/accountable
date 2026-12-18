import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Deletion } from '@/crm/api'
import { mockApi, renderWithProviders } from '@/test/render'
import RecentlyDeleted from './RecentlyDeleted'

function makeDeletion(extra: Partial<Deletion> = {}): Deletion {
  return {
    id: 1,
    record_type: 'organization',
    record_id: 7,
    label: 'Northwind Ltd',
    summary: '4 contacts, 2 deals and 31 activities',
    deleted_at: '2026-11-20T10:30:00',
    deleted_by: 'Sam Ortiz',
    days_left: 12,
    blocked: null,
    ...extra,
  }
}

const DELETIONS = [
  makeDeletion(),
  makeDeletion({
    id: 2,
    record_type: 'contact',
    record_id: 3,
    label: 'Ann Lee',
    summary: 'Nothing else',
    days_left: 1,
    blocked: 'Restore Northwind Ltd first',
  }),
  makeDeletion({ id: 3, record_type: 'deal', label: 'Alpha rollout', summary: '2 activities' }),
  makeDeletion({
    id: 4,
    record_type: 'activity',
    label: 'Call with Bob',
    summary: '',
    deleted_by: null,
  }),
]

function showPage() {
  return renderWithProviders(<RecentlyDeleted />, { path: '/deleted', route: '/deleted' })
}

afterEach(() => vi.unstubAllGlobals())

describe('RecentlyDeleted', () => {
  test('shows loading, then each delete with its type, summary and days left', async () => {
    mockApi({ 'GET /deletions': DELETIONS })
    showPage()
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
    const table = await screen.findByRole('table', { name: 'Recently deleted' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell')[1].textContent)).toEqual([
      'Organization',
      'Contact',
      'Deal',
      'Activity',
    ])
    expect(rows[0]).toHaveTextContent('Northwind Ltd')
    expect(rows[0]).toHaveTextContent('4 contacts, 2 deals and 31 activities')
    expect(rows[0]).toHaveTextContent('20 Nov 2026')
    expect(rows[0]).toHaveTextContent('12 days')
    expect(rows[1]).toHaveTextContent('1 day')
    const deletedBy = within(table).getByRole('columnheader', { name: 'Deleted by' })
    const column = within(table).getAllByRole('columnheader').indexOf(deletedBy)
    expect(rows.map((row) => within(row).getAllByRole('cell')[column].textContent)).toEqual([
      'Sam Ortiz',
      'Sam Ortiz',
      'Sam Ortiz',
      '–',
    ])
  })

  test('a blocked restore shows the reason in place of the button', async () => {
    mockApi({ 'GET /deletions': DELETIONS })
    showPage()
    expect(await screen.findByText('Restore Northwind Ltd first')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Restore Ann Lee' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restore Northwind Ltd' })).toBeEnabled()
  })

  test('nothing deleted says so', async () => {
    mockApi({ 'GET /deletions': [] })
    showPage()
    expect(await screen.findByText('Nothing deleted in the last 30 days.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  test('a failed load shows the error', async () => {
    mockApi({})
    showPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Not found')
  })

  test('Restore brings it back and asks for the list again', async () => {
    const user = userEvent.setup()
    let restored = false
    const fetchMock = mockApi({
      'GET /deletions': () => (restored ? DELETIONS.slice(1) : DELETIONS),
      'POST /deletions/1/restore': () => {
        restored = true
      },
    })
    showPage()
    await user.click(await screen.findByRole('button', { name: 'Restore Northwind Ltd' }))
    expect(await screen.findByText('Restored Northwind Ltd')).toBeInTheDocument()
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Restore Northwind Ltd' }),
      ).not.toBeInTheDocument(),
    )
    expect(fetchMock).toHaveBeenCalledWith('/api/deletions/1/restore', expect.anything())
  })

  test('a refused restore shows the reason from the server', async () => {
    const user = userEvent.setup()
    mockApi({ 'GET /deletions': DELETIONS })
    showPage()
    // The mock answers an unknown call with 404 and the detail "Not found".
    await user.click(await screen.findByRole('button', { name: 'Restore Alpha rollout' }))
    expect(await screen.findByText('Not found')).toBeInTheDocument()
  })

  test('a restore that fails without a reason says it couldn’t', async () => {
    const user = userEvent.setup()
    mockApi({ 'GET /deletions': DELETIONS })
    showPage()
    const button = await screen.findByRole('button', { name: 'Restore Call with Bob' })
    // A reply that isn't a response at all fails outside the API's own errors.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => undefined),
    )
    await user.click(button)
    expect(await screen.findByText("Couldn't restore it.")).toBeInTheDocument()
  })
})
