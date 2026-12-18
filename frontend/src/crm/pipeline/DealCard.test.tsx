import { DndContext } from '@dnd-kit/core'
import { SortableContext } from '@dnd-kit/sortable'
import { screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import type { Deal } from '@/crm/api'
import { renderWithProviders } from '@/test/render'
import { CardBody, DealCard } from './DealCard'

function deal(changes: Partial<Deal> = {}): Deal {
  return {
    id: 3,
    name: 'Northwind renewal',
    organization_id: 1,
    organization_name: 'Northwind Ltd',
    contact_id: 7,
    contact_name: 'Ada Lovelace',
    stage: 'proposal',
    furthest_stage: 'proposal',
    value_usd: 48_000,
    term_months: 12,
    tcv: 48_000,
    probability: 50,
    close_date: '2027-01-15',
    position: 0,
    created_at: '2026-11-01T10:00:00',
    updated_at: '2026-11-02T09:00:00Z',
    late: false,
    on_board: true,
    ...changes,
  }
}

function renderCard(props: { deal: Deal; dimmed: boolean }) {
  return renderWithProviders(
    <DndContext>
      <SortableContext items={[props.deal.id]}>
        <DealCard {...props} />
      </SortableContext>
    </DndContext>,
  )
}

test('a card shows the deal, its value, probability and close date', () => {
  renderCard({ deal: deal(), dimmed: false })
  const card = screen.getByRole('button', { name: 'Northwind renewal, $48,000, 50%' })
  expect(card).toHaveAttribute('aria-roledescription', 'Deal card')
  expect(card).toHaveAttribute('data-deal-id', '3')
  expect(card).not.toHaveClass('opacity-40')
  expect(within(card).getByRole('link', { name: 'Northwind renewal' })).toHaveAttribute(
    'href',
    '/deals/3',
  )
  expect(within(card).getByText('Northwind Ltd')).toBeInTheDocument()
  expect(within(card).getByText('NL')).toBeInTheDocument()
  expect(within(card).getByText('$48,000')).toBeInTheDocument()
  expect(within(card).getByText('50%')).toBeInTheDocument()
  expect(within(card).getByText('15 Jan 2027')).not.toHaveClass('text-alert-text')
  expect(within(card).queryByText('Late')).not.toBeInTheDocument()
})

test('a late deal has a Late chip and its close date in red', () => {
  renderCard({ deal: deal({ late: true, close_date: '2026-11-30' }), dimmed: false })
  expect(screen.getByText('Late')).toBeInTheDocument()
  expect(screen.getByText('30 Nov 2026')).toHaveClass('text-alert-text')
})

test('the card being dragged is dimmed', () => {
  renderCard({ deal: deal(), dimmed: true })
  expect(screen.getByTestId('deal-card')).toHaveClass('opacity-40')
})

test('initials take the first two words, ignoring an ampersand', () => {
  renderWithProviders(
    <CardBody deal={deal({ organization_name: 'smith & jones partners' })} lifted />,
  )
  expect(screen.getByText('SJ')).toBeInTheDocument()
})
