import { DndContext } from '@dnd-kit/core'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import type { Deal, Stage } from '@/crm/api'
import { renderWithProviders } from '@/test/render'
import { Column, type DropTarget } from './Column'

function deal(id: number, changes: Partial<Deal> = {}): Deal {
  return {
    id,
    name: `Deal ${id}`,
    organization_id: 1,
    organization_name: 'Northwind Ltd',
    contact_id: 7,
    contact_name: 'Ada Lovelace',
    stage: 'proposal',
    furthest_stage: 'proposal',
    value_usd: 10_000,
    term_months: 12,
    tcv: 10_000,
    probability: 50,
    close_date: '2027-01-15',
    position: id,
    created_at: '2026-11-01T10:00:00',
    updated_at: '2026-11-02T09:00:00Z',
    late: false,
    on_board: true,
    ...changes,
  }
}

type Props = {
  stage: Stage
  deals: Deal[]
  draggingId?: number | null
  target?: DropTarget | null
  onAdd?: (stage: Stage) => void
}

function renderColumn({ stage, deals, draggingId = null, target = null, onAdd = vi.fn() }: Props) {
  return renderWithProviders(
    <DndContext>
      <Column stage={stage} deals={deals} draggingId={draggingId} target={target} onAdd={onAdd} />
    </DndContext>,
  )
}

// The cards on show, in order, without the hidden one being dragged.
function shownCards(): string[] {
  return screen
    .getAllByTestId('deal-card')
    .filter((card) => !card.parentElement?.classList.contains('hidden'))
    .map((card) => card.getAttribute('data-deal-id') ?? '')
}

test('an open column shows its count, value and expected revenue', () => {
  renderColumn({
    stage: 'proposal',
    deals: [deal(1, { value_usd: 40_000 }), deal(2, { value_usd: 20_000, probability: 25 })],
  })
  const column = screen.getByRole('region', { name: 'Proposal' })
  expect(within(column).getByRole('heading', { name: 'Proposal' })).toBeInTheDocument()
  expect(screen.getByTestId('column-proposal-count')).toHaveTextContent('2')
  expect(screen.getByTestId('column-proposal-value')).toHaveTextContent('$60K')
  expect(screen.getByTestId('column-proposal-expected')).toHaveTextContent('$25K')
  expect(shownCards()).toEqual(['1', '2'])
  expect(within(column).queryByRole('link', { name: 'View all in Deals' })).not.toBeInTheDocument()
})

test('a closed column shows its last 90 days and links to the Deals table', () => {
  renderColumn({ stage: 'won', deals: [deal(1, { stage: 'won', value_usd: 48_000 })] })
  expect(screen.getByText('Last 90 days')).toBeInTheDocument()
  expect(screen.getByTestId('column-won-value')).toHaveTextContent('$48,000')
  expect(screen.queryByTestId('column-won-expected')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'View all in Deals' })).toHaveAttribute(
    'href',
    '/deals?stage=won',
  )
})

test('an empty column invites adding or dragging a deal', () => {
  renderColumn({ stage: 'new', deals: [] })
  expect(screen.getByText('No deals in this stage yet. Add one or drag one here.')).toBeVisible()
  expect(screen.getByTestId('column-new-count')).toHaveTextContent('0')
})

test('Add deal asks for a deal in this stage', async () => {
  const user = userEvent.setup()
  const onAdd = vi.fn()
  renderColumn({ stage: 'qualified', deals: [], onAdd })
  await user.click(screen.getByRole('button', { name: 'Add deal' }))
  expect(onAdd).toHaveBeenCalledWith('qualified')
})

test('the drop line shows where a dragged card will land', () => {
  renderColumn({
    stage: 'proposal',
    deals: [deal(1), deal(2), deal(3)],
    target: { stage: 'proposal', index: 1 },
  })
  const line = screen.getByTestId('drop-line')
  const cards = screen.getAllByTestId('deal-card')
  expect(cards[0].compareDocumentPosition(line)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  expect(cards[1].compareDocumentPosition(line)).toBe(Node.DOCUMENT_POSITION_PRECEDING)
})

test('a drop past the last card puts the line at the end', () => {
  renderColumn({
    stage: 'proposal',
    deals: [deal(1), deal(2)],
    target: { stage: 'proposal', index: 2 },
  })
  const line = screen.getByTestId('drop-line')
  for (const card of screen.getAllByTestId('deal-card'))
    expect(card.compareDocumentPosition(line)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
})

test('a drop aimed at another column shows no line here', () => {
  renderColumn({ stage: 'proposal', deals: [deal(1)], target: { stage: 'new', index: 0 } })
  expect(screen.queryByTestId('drop-line')).not.toBeInTheDocument()
})

test('the card being dragged is kept hidden and dimmed at the end of its column', () => {
  renderColumn({
    stage: 'proposal',
    deals: [deal(1), deal(2), deal(3)],
    draggingId: 1,
    target: { stage: 'proposal', index: 0 },
  })
  expect(shownCards()).toEqual(['2', '3'])
  const dragged = screen.getAllByTestId('deal-card').at(-1)
  expect(dragged).toHaveAttribute('data-deal-id', '1')
  expect(dragged).toHaveClass('opacity-40')
  expect(dragged?.parentElement).toHaveClass('hidden')
  // The line counts the cards without the dragged one, so index 0 is before card 2.
  const line = screen.getByTestId('drop-line')
  expect(line.compareDocumentPosition(screen.getByText('Deal 2'))).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  )
})
