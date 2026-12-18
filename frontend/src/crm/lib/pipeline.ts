import type { Deal, Stage } from '@/crm/api'
import { isoDate } from '@/lib/periods'
import { CLOSED_STAGES, DEFAULT_PROBABILITY, isOpen, STAGES } from './stages'

export type ColumnTotals = { count: number; value: number; expected: number }
export type BoardTotals = { openCount: number; openValue: number; expected: number }

export function expectedRevenue(deal: Pick<Deal, 'value_usd' | 'probability'>): number {
  return (deal.value_usd * deal.probability) / 100
}

function byPlace(a: Deal, b: Deal): number {
  return a.position - b.position || a.id - b.id
}

/** The deals each column shows, in place order. Won and Lost only show the last 90 days. */
export function boardColumns(deals: Deal[]): Record<Stage, Deal[]> {
  const columns = Object.fromEntries(STAGES.map((s) => [s.key, [] as Deal[]])) as Record<
    Stage,
    Deal[]
  >
  for (const deal of deals) if (deal.on_board) columns[deal.stage].push(deal)
  for (const stage of Object.keys(columns) as Stage[]) columns[stage].sort(byPlace)
  return columns
}

export function columnTotals(deals: Deal[]): ColumnTotals {
  return {
    count: deals.length,
    value: deals.reduce((sum, d) => sum + d.value_usd, 0),
    expected: Math.round(deals.reduce((sum, d) => sum + expectedRevenue(d), 0)),
  }
}

/** The board header's figures: every open deal. Won and Lost aren't part of them. */
export function boardTotals(deals: Deal[]): BoardTotals {
  const open = deals.filter((d) => isOpen(d.stage))
  const totals = columnTotals(open)
  return { openCount: totals.count, openValue: totals.value, expected: totals.expected }
}

/**
 * The deals as they'll be after a move, to show it before the save finishes. Mirrors the
 * backend: a new stage takes its default probability, closing with a future date closes
 * today, and the column is renumbered with the deal at the index among the shown deals.
 */
export function moveDeal(
  deals: Deal[],
  id: number,
  stage: Stage,
  index: number,
  today: Date,
): Deal[] {
  const moving = deals.find((d) => d.id === id)
  if (!moving) return deals
  const todayIso = isoDate(today)
  let moved: Deal = { ...moving, stage, on_board: true }
  if (stage !== moving.stage) {
    moved = { ...moved, probability: DEFAULT_PROBABILITY[stage] }
    if (CLOSED_STAGES.includes(stage)) {
      moved = {
        ...moved,
        late: false,
        close_date: moved.close_date > todayIso ? todayIso : moved.close_date,
      }
    }
  }
  const column = deals.filter((d) => d.stage === stage && d.id !== id).sort(byPlace)
  const shown = column.filter((d) => d.on_board)
  const hidden = column.filter((d) => !d.on_board)
  shown.splice(Math.min(index, shown.length), 0, moved)
  const positions = new Map([...shown, ...hidden].map((d, position) => [d.id, position]))
  if (stage !== moving.stage) {
    deals
      .filter((d) => d.stage === moving.stage && d.id !== id)
      .sort(byPlace)
      .forEach((d, position) => positions.set(d.id, position))
  }
  return deals.map((d) => {
    const deal = d.id === id ? moved : d
    const position = positions.get(d.id)
    return position === undefined ? deal : { ...deal, position }
  })
}
