import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { Plus } from 'lucide-react'
import { Fragment } from 'react'
import { Link } from 'react-router'
import type { Deal, Stage } from '@/crm/api'
import { columnTotals } from '@/crm/lib/pipeline'
import { formatMoney, formatMoneyShort } from '@/lib/money'
import { isOpen, stageStyle } from '@/crm/lib/stages'
import { DealCard } from './DealCard'

/** Where a dragged card will land: a column and a place in it. */
export type DropTarget = { stage: Stage; index: number }

function DropLine() {
  return <div className="mx-2 mb-2.5 h-1.5 rounded-full bg-cerulean" data-testid="drop-line" />
}

export function Column({
  stage,
  deals,
  draggingId,
  target,
  onAdd,
}: {
  stage: Stage
  deals: Deal[]
  draggingId: number | null
  target: DropTarget | null
  onAdd: (stage: Stage) => void
}) {
  const style = stageStyle(stage)
  const totals = columnTotals(deals)
  const { setNodeRef } = useDroppable({ id: `column:${stage}`, data: { stage } })
  // The line's place counts the cards without the one being dragged, as the drop does.
  const others = deals.filter((d) => d.id !== draggingId)
  const lineAt = target?.stage === stage ? target.index : -1

  return (
    <section
      ref={setNodeRef}
      className="flex min-w-0 flex-col"
      data-testid={`column-${stage}`}
      aria-label={style.label}
    >
      <div
        className="flex items-center justify-between rounded-xl px-3.5 py-3"
        style={{ background: style.color, color: style.ink }}
      >
        <h2 className="font-bold">{style.label}</h2>
        <span className="num text-[13px] font-semibold" data-testid={`column-${stage}-count`}>
          {totals.count}
        </span>
      </div>
      <div className="flex justify-between px-1 pt-2.5 pb-3 text-xs text-muted-text">
        {isOpen(stage) ? (
          <>
            <span>
              Value{' '}
              <b className="num font-medium text-ink" data-testid={`column-${stage}-value`}>
                {formatMoneyShort(totals.value)}
              </b>
            </span>
            <span>
              Expected{' '}
              <b className="num font-medium text-ink" data-testid={`column-${stage}-expected`}>
                {formatMoneyShort(totals.expected)}
              </b>
            </span>
          </>
        ) : (
          <>
            <span>Last 90 days</span>
            <b className="num font-medium text-ink" data-testid={`column-${stage}-value`}>
              {formatMoney(totals.value)}
            </b>
          </>
        )}
      </div>
      <button
        type="button"
        onClick={() => onAdd(stage)}
        className="mb-2.5 flex items-center justify-center gap-1 rounded-xl bg-panel/55 p-2.5 text-[12.5px] font-semibold text-muted-text hover:bg-panel hover:text-ink"
      >
        <Plus className="size-3.5" /> Add deal
      </button>
      <SortableContext items={deals.map((d) => d.id)} strategy={verticalListSortingStrategy}>
        <div className="flex min-h-24 flex-1 flex-col gap-2.5 pb-2">
          {others.map((deal, index) => (
            <Fragment key={deal.id}>
              {lineAt === index && <DropLine />}
              <DealCard deal={deal} dimmed={false} />
            </Fragment>
          ))}
          {lineAt >= others.length && <DropLine />}
          {deals
            .filter((d) => d.id === draggingId)
            .map((deal) => (
              // The dragged card keeps its node for dnd-kit, out of the way at the end.
              <div key={deal.id} className="hidden">
                <DealCard deal={deal} dimmed />
              </div>
            ))}
          {deals.length === 0 && (
            <p className="px-2 py-6 text-center font-serif text-base text-muted-text italic">
              No deals in this stage yet. Add one or drag one here.
            </p>
          )}
        </div>
      </SortableContext>
      {!isOpen(stage) && (
        <Link
          to={`/deals?stage=${stage}`}
          className="p-1.5 text-center text-xs font-semibold text-info-text hover:underline"
        >
          View all in Deals
        </Link>
      )}
    </section>
  )
}
