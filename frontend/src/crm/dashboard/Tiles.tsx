import { format } from 'date-fns'
import type { Dashboard } from '@/crm/api'
import { formatMoney, formatMoneyShort } from '@/lib/money'
import { parseIsoDate } from '@/lib/periods'
import { plural } from '@/lib/format'
import { cn } from '@/lib/utils'

type TileProps = {
  id: string
  label: string
  figure: string
  /** The full amount, shown on hover when the figure is shortened. */
  full?: string
  note: string
  alert?: boolean
}

function Tile({ id, label, figure, full, note, alert = false }: TileProps) {
  return (
    <div className="rounded-[14px] bg-panel p-5" data-testid={`tile-${id}`}>
      <p className="text-xs font-medium text-muted-text">{label}</p>
      <p
        className={cn(
          'num mt-2.5 text-[28px] leading-tight font-medium tracking-[-0.02em]',
          alert && 'text-alert-text',
        )}
        title={full}
        data-testid={`tile-${id}-figure`}
      >
        {figure}
      </p>
      <p className="mt-1.5 text-xs text-muted-text">{note}</p>
    </div>
  )
}

function money(amount: number): Pick<TileProps, 'figure' | 'full'> {
  return { figure: formatMoneyShort(amount), full: formatMoney(amount) }
}

export function Tiles({ dashboard }: { dashboard: Dashboard }) {
  const tiles = dashboard.tiles
  const today = parseIsoDate(dashboard.today)
  const closed = tiles.won_last_90_days + tiles.lost_last_90_days
  return (
    <div className="mb-6 grid grid-cols-3 gap-4 xl:grid-cols-6">
      <Tile
        id="won-this-month"
        label="Revenue won this month"
        {...money(tiles.won_this_month)}
        note={`${format(today, 'MMMM')}, in progress`}
      />
      <Tile
        id="won-last-12-months"
        label="Revenue won, last 12 months"
        {...money(tiles.won_last_12_months)}
        note={`${plural(tiles.deals_won_last_12_months, 'deal')} won`}
      />
      <Tile
        id="open-pipeline"
        label="Open pipeline"
        {...money(tiles.open_pipeline)}
        note={plural(tiles.open_deals, 'open deal')}
      />
      <Tile
        id="expected-revenue"
        label="Expected revenue"
        {...money(tiles.expected_revenue)}
        note="Value × probability"
      />
      <Tile
        id="win-rate"
        label="Win rate, last 90 days"
        figure={tiles.win_rate === null ? '–' : `${tiles.win_rate}%`}
        note={
          closed
            ? `${tiles.won_last_90_days} won, ${tiles.lost_last_90_days} lost`
            : 'No deals closed'
        }
      />
      <Tile
        id="overdue"
        label="Overdue follow-ups"
        figure={String(tiles.overdue_follow_ups)}
        note={
          tiles.oldest_overdue
            ? `Oldest due ${format(parseIsoDate(tiles.oldest_overdue), 'd MMM')}`
            : 'All caught up'
        }
        alert={tiles.overdue_follow_ups > 0}
      />
    </div>
  )
}
