import { Link } from 'react-router'
import type { Deal } from '@/crm/api'
import { LateBadge, StageBadge } from '@/crm/components/Badges'
import { EmptyState } from '@/components/EmptyState'
import { formatDate } from '@/lib/format'
import { formatMoney } from '@/lib/money'

/** A record page's deals: name, stage, ACV and close date. */
export function DealList({ deals, empty }: { deals: Deal[]; empty: string }) {
  if (deals.length === 0) return <EmptyState>{empty}</EmptyState>
  return (
    <ul className="divide-y divide-lines" aria-label="Deals">
      {deals.map((deal) => (
        <li key={deal.id} className="flex items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <Link to={`/deals/${deal.id}`} className="font-medium hover:underline">
              {deal.name}
            </Link>
            <p className="text-xs text-muted-text">
              {deal.contact_name} · {deal.organization_name}
            </p>
          </div>
          <StageBadge stage={deal.stage} />
          <span className="num w-24 text-right">{formatMoney(deal.value_usd)}</span>
          <span className="num flex w-36 items-center justify-end gap-2 text-xs text-muted-text">
            {deal.late && <LateBadge />}
            {formatDate(deal.close_date)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** A label and its value in a details panel. */
export function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs font-medium text-muted-text">{label}</dt>
      <dd className="break-words">{children || <span className="text-muted-text">–</span>}</dd>
    </div>
  )
}
