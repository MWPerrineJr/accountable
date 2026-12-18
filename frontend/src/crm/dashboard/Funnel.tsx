import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Fragment, useId, useState } from 'react'
import { crmApi, type Funnel as FunnelData } from '@/crm/api'
import { Panel } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Switch } from '@/components/ui/switch'
import { formatMoney } from '@/lib/money'
import {
  canStepForward,
  describePeriod,
  isoDate,
  PERIOD_KINDS,
  periodContaining,
  ROLLING_DAYS,
  rollingPeriod,
  stepPeriod,
  type Period,
  type PeriodKind,
  type RollingDays,
} from '@/lib/periods'
import { plural } from '@/lib/format'
import { stageStyle } from '@/crm/lib/stages'

// The narrowest bar, so a small count still has room for its number.
const MIN_BAR_PERCENT = 22

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-7 place-items-center rounded-full bg-page text-ink hover:bg-lines disabled:text-subtle disabled:hover:bg-page"
    >
      {children}
    </button>
  )
}

function Rows({ funnel }: { funnel: FunnelData }) {
  const top = funnel.rows[0]?.count ?? 0
  const won = funnel.rows[funnel.rows.length - 1]
  return (
    <>
      <div className="grid grid-cols-[170px_1fr_120px] items-center">
        {funnel.rows.map((row, i) => {
          const style = stageStyle(row.stage)
          const next = funnel.rows[i + 1]
          const width = MIN_BAR_PERCENT + (100 - MIN_BAR_PERCENT) * (top ? row.count / top : 0)
          return (
            <Fragment key={row.stage}>
              <div className="col-start-1 font-semibold" data-testid={`funnel-${row.stage}-label`}>
                {style.label}
                <span className="num mt-0.5 block text-xs font-normal text-muted-text">
                  {plural(row.count, 'deal')}
                </span>
              </div>
              <div>
                <div
                  className="num mx-auto flex h-10 items-center justify-center rounded-lg text-sm font-semibold"
                  style={{ width: `${width}%`, background: style.color, color: style.ink }}
                  data-testid={`funnel-${row.stage}-count`}
                >
                  {row.count}
                </div>
              </div>
              <div className="num text-right" data-testid={`funnel-${row.stage}-value`}>
                {formatMoney(row.value)}
              </div>
              {next && (
                <p
                  className="col-start-2 py-1.5 text-center text-xs font-medium text-muted-text"
                  data-testid={`funnel-${row.stage}-share`}
                >
                  {row.share_to_next === null ? (
                    'None to go on yet'
                  ) : (
                    <>
                      <b className="num font-semibold text-ink">{row.share_to_next}%</b> went on to{' '}
                      {stageStyle(next.stage).label}
                    </>
                  )}
                </p>
              )}
            </Fragment>
          )
        })}
      </div>
      <div className="mt-3.5 flex justify-between pt-3.5 text-[13px] text-muted-text">
        <span data-testid="funnel-lost">
          Lost after reaching a stage:{' '}
          <b className="num font-medium text-ink">{plural(funnel.lost_count, 'deal')}</b> ·{' '}
          <b className="num font-medium text-ink">{formatMoney(funnel.lost_value)}</b>
        </span>
        <span>
          <b className="num font-medium text-ink">
            {won?.count ?? 0} of {top}
          </b>{' '}
          won so far
        </span>
      </div>
    </>
  )
}

/** The sales funnel for deals created in a period (R15), with its period controls. */
export function Funnel({ today }: { today: Date }) {
  const [rolling, setRolling] = useState(false)
  const [kind, setKind] = useState<PeriodKind>('quarter')
  const [period, setPeriod] = useState<Period>(() => periodContaining('quarter', today))
  const [days, setDays] = useState<RollingDays>(90)
  const rollingId = useId()
  const shown = rolling ? rollingPeriod(days, today) : period
  const funnel = useQuery({
    queryKey: ['funnel', isoDate(shown.start), isoDate(shown.end)],
    queryFn: () => crmApi.funnel(shown.start, shown.end),
    placeholderData: keepPreviousData,
  })

  function chooseKind(next: PeriodKind) {
    setKind(next)
    setPeriod(periodContaining(next, today))
  }

  const controls = (
    <div className="flex items-center gap-2.5">
      {rolling ? (
        <Segmented
          label="Period"
          value={days}
          onChange={setDays}
          options={ROLLING_DAYS.map((d) => ({ value: d, label: `${d} days` }))}
        />
      ) : (
        <>
          <Segmented
            label="Period"
            value={kind}
            onChange={chooseKind}
            options={PERIOD_KINDS.map((p) => ({ value: p.kind, label: p.label }))}
          />
          <StepButton
            label="Previous period"
            onClick={() => setPeriod(stepPeriod(kind, period, -1))}
          >
            <ChevronLeft className="size-4" />
          </StepButton>
          <StepButton
            label="Next period"
            disabled={!canStepForward(kind, period, today)}
            onClick={() => setPeriod(stepPeriod(kind, period, 1))}
          >
            <ChevronRight className="size-4" />
          </StepButton>
        </>
      )}
      <label
        htmlFor={rollingId}
        className="flex items-center gap-2 text-xs font-medium text-muted-text"
      >
        <Switch
          id={rollingId}
          checked={rolling}
          onCheckedChange={setRolling}
          aria-label="Rolling"
        />
        Rolling
      </label>
    </div>
  )

  return (
    <Panel
      title="Sales funnel"
      subtitle={
        <>
          Deals created <span data-testid="funnel-period">{describePeriod(shown)}</span>, and how
          far they got
        </>
      }
      actions={controls}
    >
      {funnel.data ? (
        <div
          className={funnel.isPlaceholderData ? 'opacity-60' : undefined}
          aria-busy={funnel.isFetching}
          data-testid="funnel-rows"
        >
          <Rows funnel={funnel.data} />
        </div>
      ) : (
        <p className="py-16 text-center text-muted-text" role={funnel.error ? 'alert' : 'status'}>
          {funnel.error ? funnel.error.message : 'Loading…'}
        </p>
      )}
    </Panel>
  )
}
