import { useSortable } from '@dnd-kit/sortable'
import { Link } from 'react-router'
import type { Deal } from '@/crm/api'
import { formatDate } from '@/lib/format'
import { formatMoney } from '@/lib/money'
import { stageStyle } from '@/crm/lib/stages'
import { cn } from '@/lib/utils'

function initials(name: string): string {
  return name
    .split(/[\s&]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

/** What a card shows: initials, name, organization, ACV, and chips for probability and close date. */
export function CardBody({ deal, lifted = false }: { deal: Deal; lifted?: boolean }) {
  const style = stageStyle(deal.stage)
  return (
    <div
      className={cn(
        'rounded-xl bg-panel p-3.5 shadow-soft transition-shadow',
        lifted && '-rotate-[1.5deg] shadow-lift ring-1 ring-lift-edge',
      )}
    >
      <div className="flex items-center gap-2.5">
        <span
          className="grid size-[30px] shrink-0 place-items-center rounded-[9px] text-[11px] font-bold"
          // 18.04% is the 2E alpha the tint had as a hex suffix, which a token can't take.
          style={{
            background: `color-mix(in srgb, ${style.color} 18.04%, transparent)`,
            color: style.text,
          }}
          aria-hidden
        >
          {initials(deal.organization_name)}
        </span>
        <div className="min-w-0">
          <Link
            to={`/deals/${deal.id}`}
            className="block truncate text-[13.5px] leading-tight font-semibold hover:underline"
            draggable={false}
          >
            {deal.name}
          </Link>
          <p className="truncate text-xs text-muted-text">{deal.organization_name}</p>
        </div>
      </div>
      <p className="num mt-3 mb-2.5 text-lg font-medium tracking-[-0.02em]">
        {formatMoney(deal.value_usd)}
      </p>
      <div className="flex flex-wrap gap-1.5 text-[11.5px] font-medium">
        <span className="num rounded-[7px] bg-page px-2 py-0.5 text-muted-text">
          {deal.probability}%
        </span>
        {deal.late && (
          <span className="rounded-[7px] bg-raspberry px-2 py-0.5 font-semibold text-white">
            Late
          </span>
        )}
        <span
          className={cn(
            'rounded-[7px] px-2 py-0.5',
            deal.late ? 'bg-alert-tint font-semibold text-alert-text' : 'bg-page text-muted-text',
          )}
        >
          {formatDate(deal.close_date)}
        </span>
      </div>
    </div>
  )
}

/**
 * A card on the board. It doesn't slide out of the way while another card is dragged: a
 * Cerulean line shows where the dragged card will land instead.
 */
export function DealCard({ deal, dimmed }: { deal: Deal; dimmed: boolean }) {
  const { setNodeRef, attributes, listeners } = useSortable({
    id: deal.id,
    data: { stage: deal.stage },
  })
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-roledescription="Deal card"
      aria-label={`${deal.name}, ${formatMoney(deal.value_usd)}, ${deal.probability}%`}
      data-testid="deal-card"
      data-deal-id={deal.id}
      className={cn(
        'cursor-grab touch-none rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-cerulean',
        dimmed && 'opacity-40',
      )}
    >
      <CardBody deal={deal} />
    </div>
  )
}
