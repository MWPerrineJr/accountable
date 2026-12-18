import { describe, expect, test } from 'vitest'
import type { Deal, Stage } from '@/crm/api'
import { boardColumns, boardTotals, columnTotals, moveDeal } from './pipeline'

const TODAY = new Date(2026, 11, 9)

function deal(id: number, stage: Stage, position: number, extra: Partial<Deal> = {}): Deal {
  return {
    id,
    name: `Deal ${id}`,
    organization_id: 1,
    organization_name: 'Acme',
    contact_id: 1,
    contact_name: 'Ann',
    stage,
    furthest_stage: stage,
    value_usd: 10_000,
    term_months: 12,
    tcv: 10_000,
    probability: { new: 10, qualified: 25, proposal: 50, negotiation: 75, won: 100, lost: 0 }[
      stage
    ],
    close_date: '2027-01-15',
    position,
    created_at: '2026-11-01T10:00:00',
    updated_at: '2026-11-02T09:00:00Z',
    late: false,
    on_board: true,
    ...extra,
  }
}

const ids = (deals: Deal[]) => deals.map((d) => d.id)

describe('totals', () => {
  test('board and column totals and expected revenue', () => {
    const deals = [
      deal(1, 'new', 0, { value_usd: 20_000 }),
      deal(2, 'proposal', 0, { value_usd: 40_000 }),
      deal(3, 'proposal', 1, { value_usd: 10_000, probability: 65 }),
      deal(4, 'won', 0, { value_usd: 99_000 }),
      deal(5, 'lost', 0, { value_usd: 50_000 }),
    ]
    expect(boardTotals(deals)).toEqual({ openCount: 3, openValue: 70_000, expected: 28_500 })
    const columns = boardColumns(deals)
    expect(columnTotals(columns.proposal)).toEqual({ count: 2, value: 50_000, expected: 26_500 })
    expect(columnTotals(columns.won)).toEqual({ count: 1, value: 99_000, expected: 99_000 })
  })

  test('columns show only deals on the board, in place order', () => {
    const deals = [deal(1, 'won', 1), deal(2, 'won', 0), deal(3, 'won', 2, { on_board: false })]
    expect(ids(boardColumns(deals).won)).toEqual([2, 1])
  })
})

describe('moveDeal', () => {
  const start = [
    deal(1, 'new', 0),
    deal(2, 'new', 1),
    deal(3, 'new', 2),
    deal(4, 'qualified', 0),
    deal(5, 'qualified', 1, { probability: 40 }),
  ]

  test('within a column changes only the place', () => {
    const after = moveDeal(start, 1, 'new', 2, TODAY)
    expect(ids(boardColumns(after).new)).toEqual([2, 3, 1])
    expect(after.find((d) => d.id === 1)?.probability).toBe(10)
  })

  test('to another column changes stage, probability and place, and renumbers both', () => {
    const after = moveDeal(start, 2, 'qualified', 1, TODAY)
    const columns = boardColumns(after)
    expect(ids(columns.new)).toEqual([1, 3])
    expect(columns.new.map((d) => d.position)).toEqual([0, 1])
    expect(ids(columns.qualified)).toEqual([4, 2, 5])
    expect(columns.qualified.map((d) => d.position)).toEqual([0, 1, 2])
    expect(after.find((d) => d.id === 2)).toMatchObject({ stage: 'qualified', probability: 25 })
  })

  test('the moved totals change at once, and Won leaves the open totals', () => {
    expect(boardTotals(start).openCount).toBe(5)
    const after = moveDeal(start, 3, 'won', 0, TODAY)
    expect(boardTotals(after)).toEqual({ openCount: 4, openValue: 40_000, expected: 8_500 })
    expect(columnTotals(boardColumns(after).won).value).toBe(10_000)
  })

  test('closing with a future date closes today and is no longer late', () => {
    const late = [deal(1, 'proposal', 0, { close_date: '2027-03-01', late: false })]
    expect(moveDeal(late, 1, 'won', 0, TODAY)[0]).toMatchObject({
      close_date: '2026-12-09',
      probability: 100,
      late: false,
    })
    const past = [deal(1, 'proposal', 0, { close_date: '2026-11-01', late: true })]
    expect(moveDeal(past, 1, 'lost', 0, TODAY)[0]).toMatchObject({
      close_date: '2026-11-01',
      late: false,
    })
  })

  test('the index counts only the deals the board shows', () => {
    const deals = [
      deal(1, 'won', 0, { on_board: false }),
      deal(2, 'won', 1),
      deal(3, 'won', 2),
      deal(4, 'negotiation', 0),
    ]
    const after = moveDeal(deals, 4, 'won', 1, TODAY)
    expect(ids(boardColumns(after).won)).toEqual([2, 4, 3])
    expect(after.find((d) => d.id === 1)?.position).toBe(3)
  })

  test('leaves the list it was given alone', () => {
    const copy = structuredClone(start)
    moveDeal(start, 1, 'qualified', 0, TODAY)
    expect(start).toEqual(copy)
  })
})
