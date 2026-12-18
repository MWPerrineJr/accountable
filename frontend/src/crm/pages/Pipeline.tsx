import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { crmApi, useMoveDeal, type Deal, type Stage } from '@/crm/api'
import { Loading } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { DealForm } from '@/crm/forms/DealForm'
import { plural } from '@/lib/format'
import { formatMoney } from '@/lib/money'
import { boardColumns, boardTotals } from '@/crm/lib/pipeline'
import { STAGES } from '@/crm/lib/stages'
import { Column, type DropTarget } from '@/crm/pipeline/Column'
import { CardBody } from '@/crm/pipeline/DealCard'

const COLUMN_PREFIX = 'column:'

// Cards win over the column around them, so a drop lands next to the card under the pointer.
const collisions: CollisionDetection = (args) => {
  const within = pointerWithin(args)
  const cards = within.filter((c) => !String(c.id).startsWith(COLUMN_PREFIX))
  if (cards.length) return cards
  return within.length ? within : rectIntersection(args)
}

/** Where the dragged card would land, from what it's over and whether it's above its middle. */
function dropTarget(
  event: DragMoveEvent,
  columns: Record<Stage, Deal[]>,
  stageOf: Map<number, Stage>,
): DropTarget | null {
  const { active, over } = event
  if (!over) return null
  const overId = String(over.id)
  if (overId.startsWith(COLUMN_PREFIX)) {
    const stage = overId.slice(COLUMN_PREFIX.length) as Stage
    const others = columns[stage].filter((d) => d.id !== active.id)
    return { stage, index: others.length }
  }
  const stage = stageOf.get(Number(over.id))
  if (!stage) return null
  const others = columns[stage].filter((d) => d.id !== active.id)
  const overIndex = others.findIndex((d) => d.id === Number(over.id))
  const dragged = active.rect.current.translated
  const below = dragged
    ? dragged.top + dragged.height / 2 > over.rect.top + over.rect.height / 2
    : false
  return { stage, index: overIndex + (below ? 1 : 0) }
}

export default function Pipeline() {
  const deals = useQuery({ queryKey: ['deals'], queryFn: crmApi.deals })
  const move = useMoveDeal()
  const [dragging, setDragging] = useState<Deal | null>(null)
  // The deals as they were when a drag began. A teammate's change waits until it ends (R30).
  const [held, setHeld] = useState<Deal[]>()
  const shown = held ?? deals.data
  const [target, setTarget] = useState<DropTarget | null>(null)
  const [addingTo, setAddingTo] = useState<Stage | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  // Every figure is worked out from the cached deals, so they change the moment a card drops.
  const columns = useMemo(() => boardColumns(shown ?? []), [shown])
  const totals = useMemo(() => boardTotals(shown ?? []), [shown])
  const stageOf = useMemo(
    () => new Map((shown ?? []).map((d) => [d.id, d.stage] as const)),
    [shown],
  )

  function start(event: DragStartEvent) {
    setHeld(deals.data)
    setDragging(deals.data?.find((d) => d.id === event.active.id) ?? null)
  }

  function endDrag() {
    setHeld(undefined)
    setDragging(null)
    setTarget(null)
  }

  function track(event: DragMoveEvent) {
    const next = dropTarget(event, columns, stageOf)
    setTarget((current) =>
      current?.stage === next?.stage && current?.index === next?.index ? current : next,
    )
  }

  function drop(event: DragEndEvent) {
    const deal = dragging
    const landing = dropTarget(event, columns, stageOf)
    endDrag()
    if (!deal || !landing) return
    // Landing where it started, counted without itself, is no move at all.
    const startedAt = columns[deal.stage].findIndex((d) => d.id === deal.id)
    if (landing.stage === deal.stage && landing.index === startedAt) return
    move.mutate({ id: deal.id, stage: landing.stage, index: landing.index })
  }

  if (!shown) return <Loading error={deals.error} />

  return (
    <>
      <PageHeader title="Pipeline" subtitle={plural(totals.openCount, 'open deal')}>
        <div className="flex items-end gap-9">
          <div>
            <p className="text-xs font-medium text-muted-text">Open pipeline</p>
            <p className="num text-2xl font-medium" data-testid="board-open-value">
              {formatMoney(totals.openValue)}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-text">Expected revenue</p>
            <p className="num text-2xl font-medium" data-testid="board-expected">
              {formatMoney(totals.expected)}
            </p>
          </div>
        </div>
      </PageHeader>
      <DndContext
        sensors={sensors}
        collisionDetection={collisions}
        onDragStart={start}
        onDragMove={track}
        onDragEnd={drop}
        onDragCancel={endDrag}
      >
        <div className="-mx-2 overflow-x-auto px-2 pb-2" data-testid="board">
          <div className="grid min-w-[1290px] grid-cols-6 items-start gap-3.5">
            {STAGES.map((stage) => (
              <Column
                key={stage.key}
                stage={stage.key}
                deals={columns[stage.key]}
                draggingId={dragging?.id ?? null}
                target={target}
                onAdd={setAddingTo}
              />
            ))}
          </div>
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging && <CardBody deal={dragging} lifted />}
        </DragOverlay>
      </DndContext>
      <DealForm
        open={addingTo !== null}
        onOpenChange={(open) => !open && setAddingTo(null)}
        stage={addingTo ?? undefined}
      />
    </>
  )
}
