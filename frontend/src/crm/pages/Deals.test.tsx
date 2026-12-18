import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Deal } from '@/crm/api'
import { mockApi, renderWithProviders } from '@/test/render'
import Deals from './Deals'

function makeDeal(extra: Partial<Deal> = {}): Deal {
  return {
    id: 1,
    name: 'Alpha rollout',
    organization_id: 7,
    organization_name: 'Northwind Ltd',
    contact_id: 3,
    contact_name: 'Ann Lee',
    stage: 'new',
    furthest_stage: 'new',
    value_usd: 12000,
    term_months: 12,
    tcv: 12000,
    probability: 10,
    close_date: '2027-02-01',
    position: 0,
    created_at: '2026-11-01T09:00:00',
    updated_at: '2026-11-02T09:00:00Z',
    late: false,
    on_board: true,
    ...extra,
  }
}

// Listed oldest first, so the page's newest-first order shows.
const DEALS = [
  makeDeal(),
  makeDeal({
    id: 2,
    name: 'Beta upgrade',
    stage: 'won',
    furthest_stage: 'won',
    value_usd: 50000,
    term_months: 24,
    tcv: 100000,
    probability: 100,
    organization_id: 8,
    organization_name: 'Contoso',
    contact_id: 4,
    contact_name: 'Bob Ray',
    close_date: '2027-03-01',
    created_at: '2026-11-05T09:00:00',
    updated_at: '2026-11-02T09:00:00Z',
  }),
  makeDeal({
    id: 3,
    name: 'Gamma pilot',
    stage: 'proposal',
    furthest_stage: 'proposal',
    value_usd: 6000,
    probability: 50,
    close_date: '2026-12-01',
    late: true,
    created_at: '2026-11-05T09:00:00',
    updated_at: '2026-11-02T09:00:00Z',
  }),
]

function showDeals(path = '/deals', deals: Deal[] = DEALS) {
  mockApi({ 'GET /deals': deals, 'GET /organizations': [], 'GET /contacts': [] })
  return renderWithProviders(<Deals />, { path, route: '/deals' })
}

function names(): string[] {
  const table = screen.getByRole('table', { name: 'Deals' })
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent ?? '')
}

afterEach(() => vi.unstubAllGlobals())

describe('Deals', () => {
  test('shows loading, then every deal, newest first', async () => {
    showDeals()
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
    expect(await screen.findByText('3 deals')).toBeInTheDocument()
    // Two deals made at the same moment: the higher id is newer.
    expect(names()).toEqual(['Gamma pilot', 'Beta upgrade', 'Alpha rollout'])
    const beta = screen.getByRole('row', { name: /Beta upgrade/ })
    expect(within(beta).getByText('$50,000')).toBeInTheDocument()
    expect(within(beta).getByText('$100,000')).toBeInTheDocument()
    expect(within(beta).getByText('24 mo')).toBeInTheDocument()
    expect(within(beta).getByText('100%')).toBeInTheDocument()
    expect(within(beta).getByRole('link', { name: 'Bob Ray' })).toHaveAttribute(
      'href',
      '/contacts/4',
    )
    expect(within(beta).getByRole('link', { name: 'Contoso' })).toHaveAttribute(
      'href',
      '/organizations/8',
    )
  })

  test('a late deal is flagged', async () => {
    showDeals()
    await screen.findByText('3 deals')
    const gamma = screen.getByRole('row', { name: /Gamma pilot/ })
    expect(within(gamma).getByText('Late')).toBeInTheDocument()
    expect(within(gamma).getByText('1 Dec 2026')).toBeInTheDocument()
    expect(screen.getByRole('row', { name: /Alpha rollout/ })).not.toHaveTextContent('Late')
  })

  test('a failed load shows the error', async () => {
    mockApi({})
    renderWithProviders(<Deals />, { path: '/deals', route: '/deals' })
    expect(await screen.findByRole('alert')).toHaveTextContent('Not found')
  })

  test('no deals yet invites adding one', async () => {
    showDeals('/deals', [])
    expect(await screen.findByText('No deals yet. Add the first one.')).toBeInTheDocument()
  })

  test('?stage=won shows only won deals', async () => {
    showDeals('/deals?stage=won')
    expect(await screen.findByText('1 deal')).toBeInTheDocument()
    expect(names()).toEqual(['Beta upgrade'])
    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveTextContent('Won')
  })

  test('a stage with no deals says nothing matches', async () => {
    showDeals('/deals?stage=lost')
    expect(await screen.findByText('No deal matches.')).toBeInTheDocument()
  })

  test('choosing a stage filters and puts it in the address', async () => {
    const user = userEvent.setup()
    const { router } = showDeals()
    await screen.findByText('3 deals')
    await user.click(screen.getByRole('combobox', { name: 'Stage' }))
    await user.click(await screen.findByRole('option', { name: 'Proposal' }))
    expect(names()).toEqual(['Gamma pilot'])
    expect(router.state.location.search).toBe('?stage=proposal')

    await user.click(screen.getByRole('combobox', { name: 'Stage' }))
    await user.click(await screen.findByRole('option', { name: 'All stages' }))
    expect(names()).toHaveLength(3)
    expect(router.state.location.search).toBe('')
  })

  test('search narrows the deals', async () => {
    const user = userEvent.setup()
    showDeals()
    await screen.findByText('3 deals')
    await user.type(screen.getByRole('searchbox', { name: 'Search deals' }), 'contoso')
    expect(names()).toEqual(['Beta upgrade'])
    await user.type(screen.getByRole('searchbox', { name: 'Search deals' }), 'zzz')
    expect(screen.getByText('No deal matches.')).toBeInTheDocument()
  })

  test('sorting by stage follows the pipeline, and money sorts largest first', async () => {
    const user = userEvent.setup()
    showDeals()
    await screen.findByText('3 deals')
    await user.click(screen.getByRole('button', { name: 'Stage' }))
    expect(names()).toEqual(['Alpha rollout', 'Gamma pilot', 'Beta upgrade'])
    await user.click(screen.getByRole('button', { name: 'ACV' }))
    expect(names()).toEqual(['Beta upgrade', 'Alpha rollout', 'Gamma pilot'])
    for (const heading of ['Name', 'Organization', 'Main contact', 'Term', 'TCV']) {
      await user.click(screen.getByRole('button', { name: heading }))
    }
    await user.click(screen.getByRole('button', { name: 'Probability' }))
    expect(names()).toEqual(['Beta upgrade', 'Gamma pilot', 'Alpha rollout'])
    await user.click(screen.getByRole('button', { name: 'Close date' }))
    expect(names()).toEqual(['Gamma pilot', 'Alpha rollout', 'Beta upgrade'])
  })

  test('clicking a row opens the deal', async () => {
    const user = userEvent.setup()
    const { router } = showDeals()
    await screen.findByText('3 deals')
    await user.click(screen.getByText('24 mo'))
    expect(router.state.location.pathname).toBe('/deals/2')
  })

  test("a row's organization and contact links go there, not to the deal", async () => {
    const user = userEvent.setup()
    const { router } = showDeals()
    await screen.findByText('3 deals')
    await user.click(screen.getByRole('link', { name: 'Contoso' }))
    expect(router.state.location.pathname).toBe('/organizations/8')

    await router.navigate('/deals')
    await user.click(await screen.findByRole('link', { name: 'Bob Ray' }))
    expect(router.state.location.pathname).toBe('/contacts/4')
  })

  test('Add deal opens an empty form', async () => {
    const user = userEvent.setup()
    showDeals()
    await screen.findByText('3 deals')
    await user.click(screen.getByRole('button', { name: 'Add deal' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add deal' })
    expect(within(dialog).getByLabelText(/Name/)).toHaveValue('')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  test('Edit opens the form filled in', async () => {
    const user = userEvent.setup()
    showDeals()
    await screen.findByText('3 deals')
    await user.click(screen.getByRole('button', { name: 'Actions for row 1' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit deal' })
    expect(within(dialog).getByLabelText(/Name/)).toHaveValue('Alpha rollout')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  test('Delete asks first, and Cancel keeps the deal', async () => {
    const user = userEvent.setup()
    mockApi({
      'GET /deals': DEALS,
      'GET /deletions/preview/deal/3': {
        record_type: 'deal',
        record_id: 3,
        label: 'Gamma pilot',
        counts: { contact: 0, deal: 0, activity: 2 },
        names: { contact: [], deal: [] },
        blocked: null,
      },
    })
    renderWithProviders(<Deals />, { path: '/deals', route: '/deals' })
    await screen.findByText('3 deals')
    await user.click(screen.getByRole('button', { name: 'Actions for row 3' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    expect(await screen.findByRole('heading', { name: 'Delete Gamma pilot?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Delete Gamma pilot?' }),
      ).not.toBeInTheDocument(),
    )
    expect(names()).toHaveLength(3)
  })
})
