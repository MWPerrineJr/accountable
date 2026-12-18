import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Activity, DealDetail, DeletePreview } from '@/crm/api'
import { mockApi, renderWithProviders } from '@/test/render'
import DealPage from './DealPage'

function activity(extra: Partial<Activity> = {}): Activity {
  return {
    id: 11,
    type: 'call',
    description: 'Walked through pricing',
    occurred_at: '2026-03-02T10:00:00',
    follow_up_date: null,
    done: false,
    contact_id: null,
    contact_name: null,
    deal_id: 3,
    deal_name: 'Alpha rollout',
    organization_name: 'Northwind Ltd',
    from_stage: null,
    to_stage: null,
    created_by: 'Dana Lee',
    updated_at: '2026-11-02T09:00:00Z',
    ...extra,
  }
}

function deal(extra: Partial<DealDetail> = {}): DealDetail {
  return {
    id: 3,
    name: 'Alpha rollout',
    organization_id: 7,
    organization_name: 'Northwind Ltd',
    contact_id: 5,
    contact_name: 'Ann Lee',
    stage: 'proposal',
    furthest_stage: 'negotiation',
    value_usd: 48000,
    term_months: 24,
    tcv: 96000,
    probability: 50,
    close_date: '2027-01-15',
    position: 0,
    created_at: '2026-02-01T09:00:00',
    updated_at: '2026-11-02T09:00:00Z',
    late: false,
    on_board: true,
    created_by: 'Dana Lee',
    updated_by: 'Sam Ortiz',
    timeline: [],
    ...extra,
  }
}

function preview(): DeletePreview {
  return {
    record_type: 'deal',
    record_id: 3,
    label: 'Alpha rollout',
    counts: { contact: 0, deal: 0, activity: 2 },
    names: { contact: [], deal: [] },
    blocked: null,
  }
}

function show() {
  return renderWithProviders(<DealPage />, { path: '/deals/3', route: '/deals/:id' })
}

afterEach(() => vi.unstubAllGlobals())

describe('DealPage', () => {
  test('shows the figures, details and links to the organization and main contact', async () => {
    mockApi({ 'GET /deals/3': deal() })
    show()

    expect(await screen.findByRole('heading', { name: 'Alpha rollout' })).toBeInTheDocument()
    expect(screen.getByText('Northwind Ltd · Proposal')).toBeInTheDocument()
    expect(screen.getByTestId('deal-stage')).toHaveTextContent('Proposal')
    expect(screen.getByTestId('deal-acv')).toHaveTextContent('$48,000')
    expect(screen.getByText('TCV, 24 months')).toBeInTheDocument()
    expect(screen.getByTestId('deal-tcv')).toHaveTextContent('$96,000')
    expect(screen.getByTestId('deal-probability')).toHaveTextContent('50%')
    expect(screen.getByTestId('deal-close-date')).toHaveTextContent('15 Jan 2027')
    expect(screen.queryByText('Late')).not.toBeInTheDocument()

    expect(screen.getByRole('link', { name: 'Northwind Ltd' })).toHaveAttribute(
      'href',
      '/organizations/7',
    )
    expect(screen.getByRole('link', { name: 'Ann Lee' })).toHaveAttribute('href', '/contacts/5')
    expect(screen.getByText('24 months')).toBeInTheDocument()
    expect(screen.getByText('Negotiation')).toBeInTheDocument()
    expect(
      screen.getByText('Added 1 Feb 2026 by Dana Lee · Last changed 2 Nov 2026 by Sam Ortiz'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Created')).not.toBeInTheDocument()
  })

  test('a late deal says so next to its close date', async () => {
    mockApi({ 'GET /deals/3': deal({ late: true }) })
    show()

    const closeDate = await screen.findByTestId('deal-close-date')
    expect(within(closeDate).getByText('Late')).toBeInTheDocument()
  })

  test('the timeline lists its entries, and a new activity is logged on the deal', async () => {
    let logged: unknown
    const fetchMock = mockApi({
      'GET /deals/3': deal({
        timeline: [
          activity(),
          activity({
            id: 12,
            type: 'stage_change',
            description: 'Moved from Qualified to Proposal',
            from_stage: 'qualified',
            to_stage: 'proposal',
            updated_at: '2026-11-02T09:00:00Z',
          }),
        ],
      }),
      'POST /activities': (body: unknown) => {
        logged = body
        return activity({ id: 13, description: 'Sent the contract' })
      },
    })
    show()

    const entries = await screen.findAllByTestId('timeline-entry')
    expect(entries).toHaveLength(2)
    expect(entries[0]).toHaveTextContent('Walked through pricing')
    expect(entries[1]).toHaveTextContent('Moved from Qualified to Proposal')

    await userEvent.type(screen.getByLabelText(/What happened/), 'Sent the contract')
    await userEvent.click(screen.getByRole('button', { name: 'Log activity' }))
    await waitFor(() =>
      expect(logged).toMatchObject({ description: 'Sent the contract', deal_id: 3 }),
    )
    expect(logged).not.toHaveProperty('contact_id')
    // Saving asks for the page again, so the new entry shows.
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([url]) => String(url) === '/api/deals/3')).toHaveLength(
        2,
      ),
    )
  })

  test('Edit opens the deal form', async () => {
    mockApi({ 'GET /deals/3': deal(), 'GET /organizations': [], 'GET /contacts': [] })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    expect(await screen.findByRole('dialog', { name: 'Edit deal' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  test('deleting the deal goes back to the deals list', async () => {
    mockApi({
      'GET /deals/3': deal(),
      'GET /deletions/preview/deal/3': preview(),
      'DELETE /deals/3': { id: 9, record_type: 'deal', record_id: 3, label: 'Alpha rollout' },
    })
    const { router } = show()

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Alpha rollout?' })
    expect(within(dialog).getByText('Also deletes 2 activities.')).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/deals'))
    expect(await screen.findByText('Deleted Alpha rollout')).toBeInTheDocument()
  })

  test('a deal that is gone says so and links back to the list', async () => {
    mockApi({})
    show()

    expect(
      await screen.findByText(
        'This deal was deleted, or never existed. Recently deleted can bring it back.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the list' })).toHaveAttribute('href', '/deals')
  })

  test('shows loading, then any other failure', async () => {
    mockApi({
      'GET /deals/3': () => {
        throw new Error('offline')
      },
    })
    show()

    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach Accountable.")
  })
})
