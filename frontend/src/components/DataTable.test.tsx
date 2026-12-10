import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, test, vi } from 'vitest'
import { DataTable, type Column } from './DataTable'

type Row = { id: number; name: string; city: string; value: number; stage: number }
type Props = ComponentProps<typeof DataTable<Row>>

const COLUMNS: Column<Row>[] = [
  { id: 'name', header: 'Name', value: (r) => r.name },
  { id: 'city', header: 'City', value: (r) => r.city, className: 'city-cell' },
  {
    id: 'value',
    header: 'Value',
    value: (r) => r.value,
    cell: (r) => `€${r.value.toLocaleString()}`,
    numeric: true,
  },
  {
    id: 'stage',
    header: 'Stage',
    value: (r) => ['New', 'Won', 'Lost'][r.stage],
    sortValue: (r) => r.stage,
  },
]

const ROWS: Row[] = [
  { id: 1, name: 'Bravo', city: 'Leeds', value: 900, stage: 2 },
  { id: 2, name: 'alpha', city: 'York', value: 12000, stage: 0 },
  { id: 3, name: 'Charlie', city: 'Bath', value: 300, stage: 1 },
]

function show(extra: Partial<Props> = {}) {
  const handlers = { onOpen: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() }
  const props: Props = {
    rows: ROWS,
    columns: COLUMNS,
    search: '',
    label: 'Things',
    empty: 'Nothing matches.',
    ...handlers,
    ...extra,
  }
  const result = render(<DataTable {...props} />)
  const rerender = (more: Partial<Props>) => result.rerender(<DataTable {...props} {...more} />)
  return { ...handlers, rerender }
}

/** The first column of each body row, top to bottom. */
function firstColumn(): string[] {
  const table = screen.getByRole('table', { name: 'Things' })
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent ?? '')
}

describe('DataTable', () => {
  test('every row and column, with cells as given', () => {
    show()
    expect(firstColumn()).toEqual(['Bravo', 'alpha', 'Charlie'])
    expect(screen.getByText('€12,000')).toBeInTheDocument()
    expect(screen.getByText('Leeds')).toHaveClass('city-cell')
    expect(screen.getByText('Showing 1–3 of 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()
  })

  test('a heading sorts, and a second click reverses', async () => {
    show()
    const heading = screen.getByRole('columnheader', { name: 'Name' })
    await userEvent.click(within(heading).getByRole('button'))
    expect(heading).toHaveAttribute('aria-sort', 'ascending')
    expect(firstColumn()).toEqual(['alpha', 'Bravo', 'Charlie'])
    await userEvent.click(within(heading).getByRole('button'))
    expect(heading).toHaveAttribute('aria-sort', 'descending')
    expect(firstColumn()).toEqual(['Charlie', 'Bravo', 'alpha'])
  })

  test('numbers sort as numbers, largest first', async () => {
    show()
    const heading = screen.getByRole('columnheader', { name: 'Value' })
    await userEvent.click(within(heading).getByRole('button'))
    expect(heading).toHaveAttribute('aria-sort', 'descending')
    expect(firstColumn()).toEqual(['alpha', 'Bravo', 'Charlie'])
    await userEvent.click(within(heading).getByRole('button'))
    expect(heading).toHaveAttribute('aria-sort', 'ascending')
    expect(firstColumn()).toEqual(['Charlie', 'Bravo', 'alpha'])
  })

  test('a column can sort by something other than what it shows', async () => {
    show()
    await userEvent.click(screen.getByRole('button', { name: 'Stage' }))
    expect(firstColumn()).toEqual(['alpha', 'Charlie', 'Bravo'])
  })

  test('search matches any text column, not numbers', () => {
    const { rerender } = show({ search: 'york' })
    expect(firstColumn()).toEqual(['alpha'])
    expect(screen.getByText('Showing 1–1 of 1')).toBeInTheDocument()
    rerender({ search: '300' })
    expect(screen.getAllByRole('row')).toHaveLength(1)
    expect(screen.getByText('Nothing matches.')).toBeInTheDocument()
    expect(screen.getByText('Showing 0')).toBeInTheDocument()
  })

  test('clicking a row opens it', async () => {
    const { onOpen } = show()
    await userEvent.click(screen.getByText('Charlie'))
    expect(onOpen).toHaveBeenCalledWith(ROWS[2])
  })

  test('Edit and Delete from the row menu, without opening the row', async () => {
    const { onOpen, onEdit, onDelete } = show()
    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 2' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    expect(onEdit).toHaveBeenCalledWith(ROWS[1])

    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 3' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    expect(onDelete).toHaveBeenCalledWith(ROWS[2])
    expect(onOpen).not.toHaveBeenCalled()
  })

  test('rows can carry their own class', () => {
    show({ rowClassName: (row) => (row.stage === 2 ? 'lost-row' : '') })
    expect(screen.getByText('Bravo').closest('tr')).toHaveClass('lost-row')
    expect(screen.getByText('alpha').closest('tr')).not.toHaveClass('lost-row')
  })
})

describe('pages of 50', () => {
  const many: Row[] = Array.from({ length: 120 }, (_, i) => ({
    id: i + 1,
    name: `Row ${String(i + 1).padStart(3, '0')}`,
    city: i % 2 ? 'Leeds' : 'York',
    value: i,
    stage: 0,
  }))

  test('next and previous, and a new search goes back to the first page', async () => {
    const { rerender } = show({ rows: many })
    expect(screen.getByText('Showing 1–50 of 120')).toBeInTheDocument()
    expect(firstColumn()).toHaveLength(50)

    const next = screen.getByRole('button', { name: 'Next page' })
    await userEvent.click(next)
    expect(screen.getByText('Showing 51–100 of 120')).toBeInTheDocument()
    expect(firstColumn()[0]).toBe('Row 051')
    await userEvent.click(next)
    expect(screen.getByText('Showing 101–120 of 120')).toBeInTheDocument()
    expect(firstColumn()).toHaveLength(20)
    expect(next).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }))
    expect(screen.getByText('Showing 51–100 of 120')).toBeInTheDocument()

    rerender({ rows: many, search: 'leeds' })
    expect(screen.getByText('Showing 1–50 of 60')).toBeInTheDocument()
    expect(firstColumn()[0]).toBe('Row 002')
  })
})
