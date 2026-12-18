import { format } from 'date-fns'
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
  type TooltipValueType,
} from 'recharts'
import type { MonthWon, StagePipeline } from '@/crm/api'
import { Panel } from '@/components/PageHeader'
import { formatMoney, formatMoneyShort } from '@/lib/money'
import { stageStyle } from '@/crm/lib/stages'
import { roundTicks } from '@/lib/ticks'

// Tokens, not hex, so the charts follow light and dark mode. SVG fill and stroke take var().
const INK = 'var(--color-ink)'
const MUTED = 'var(--color-muted-text)'
const LINES = 'var(--color-lines)'
const SEA_GREEN = 'var(--color-sea-green)'
const PANEL = 'var(--color-panel)'
const CERULEAN = 'var(--color-cerulean)'
// Faint fills are stronger in dark mode, where a faint color on black turns muddy.
const AREA_OPACITY = 'var(--chart-area-opacity)'
const VALUE_OPACITY = 'var(--chart-value-opacity)'
const AXIS_TICK = { fontSize: 11, fill: MUTED, fontFamily: 'JetBrains Mono' }
const LABEL_TICK = { fontSize: 11, fill: MUTED }

function monthOf(month: string): Date {
  const [year, number] = month.split('-').map(Number)
  return new Date(year, number - 1, 1)
}

function Legend({ items }: { items: { label: string; swatch: React.CSSProperties }[] }) {
  return (
    <div className="flex items-center gap-3.5 text-xs text-muted-text">
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-[3px]" style={item.swatch} />
          {item.label}
        </span>
      ))}
    </div>
  )
}

type RevenuePoint = MonthWon & {
  label: string
  done: number | null
  recent: number | null
  /** A low point puts "In progress" beside it, clear of the month names. */
  labelBeside: boolean
}

// Below this share of the highest month, a point sits too near the axis for a label under it.
const LOW_POINT_SHARE = 0.2

/** The hover label: the month's name and full amount on a small Ink tag. */
function RevenueTag({ active, payload }: TooltipContentProps<TooltipValueType, string | number>) {
  const point = payload?.[0]?.payload as RevenuePoint | undefined
  if (!active || !point) return null
  return (
    <div className="rounded-lg bg-ink px-3 py-1.5 text-center text-on-ink">
      <p className="text-[11px]">{format(monthOf(point.month), 'MMMM')}</p>
      <p className="num text-xs font-semibold">{formatMoney(point.revenue)}</p>
    </div>
  )
}

/** The in-progress month's point: hollow, with "In progress" under it. */
function InProgressDot(props: { cx?: number; cy?: number; payload?: RevenuePoint }) {
  const { cx, cy, payload } = props
  if (cx === undefined || cy === undefined || !payload?.in_progress) return null
  return (
    <g>
      <circle cx={cx} cy={cy} r={5} fill={PANEL} stroke={INK} strokeWidth={2.5} />
      <text
        x={payload.labelBeside ? cx - 12 : cx}
        y={payload.labelBeside ? cy + 4 : cy + 22}
        textAnchor={payload.labelBeside ? 'end' : 'middle'}
        fontSize={11}
        fill={INK}
        fontWeight={500}
      >
        In progress
      </text>
    </g>
  )
}

export function RevenueChart({ months }: { months: MonthWon[] }) {
  const last = months.length - 1
  const highest = Math.max(...months.map((m) => m.revenue))
  const ticks = roundTicks(highest, 5)
  // Finished months are a solid line over a faint fill; the step into this month is dashed.
  const data: RevenuePoint[] = months.map((m, i) => ({
    ...m,
    label: format(monthOf(m.month), 'MMM'),
    done: m.in_progress ? null : m.revenue,
    recent: i >= last - 1 ? m.revenue : null,
    labelBeside: m.revenue < highest * LOW_POINT_SHARE,
  }))
  return (
    <Panel
      title="Revenue won"
      subtitle="Annual contract value of deals won, by month"
      actions={
        <Legend
          items={[
            { label: 'Revenue won', swatch: { background: INK } },
            {
              label: 'In progress',
              swatch: {
                background: PANEL,
                outline: `2px solid ${INK}`,
                outlineOffset: -2,
                borderRadius: '50%',
              },
            },
          ]}
        />
      }
    >
      <div className="h-[260px]" data-testid="revenue-chart">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 16, right: 36, bottom: 4, left: 0 }}>
            <CartesianGrid vertical={false} stroke={LINES} />
            <XAxis
              dataKey="label"
              tick={LABEL_TICK}
              tickLine={false}
              axisLine={false}
              interval={0}
            />
            <YAxis
              tickFormatter={formatMoneyShort}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={56}
              ticks={ticks}
              domain={[0, ticks?.at(-1) ?? 'auto']}
            />
            <Tooltip content={RevenueTag} cursor={false} />
            <Area
              type="linear"
              dataKey="done"
              stroke={INK}
              strokeWidth={2.5}
              fill={SEA_GREEN}
              fillOpacity={AREA_OPACITY}
              dot={{ r: 3.5, fill: INK, strokeWidth: 0 }}
              activeDot={{ r: 5, fill: INK }}
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey="recent"
              stroke={INK}
              strokeWidth={2.5}
              strokeDasharray="5 5"
              dot={<InProgressDot />}
              activeDot={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  )
}

export function DealsWonChart({ months }: { months: MonthWon[] }) {
  const data = months.map((m) => ({ ...m, label: format(monthOf(m.month), 'MMMMM') }))
  const ticks = roundTicks(Math.max(...months.map((m) => m.deals)), 2, true)
  return (
    <Panel title="Deals won" subtitle="Number of deals won each month">
      <div className="h-[260px]" data-testid="deals-won-chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 18, right: 4, bottom: 4, left: -24 }}
            barCategoryGap="16%"
          >
            <defs>
              <pattern
                id="in-progress-hatch"
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="6" height="6" fill={PANEL} />
                <line x1="0" y1="0" x2="0" y2="6" stroke={INK} strokeWidth="2" opacity=".35" />
              </pattern>
            </defs>
            <CartesianGrid vertical={false} stroke={LINES} />
            <XAxis
              dataKey="label"
              tick={LABEL_TICK}
              tickLine={false}
              axisLine={false}
              interval={0}
            />
            <YAxis
              allowDecimals={false}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              ticks={ticks}
              domain={[0, ticks?.at(-1) ?? 'auto']}
            />
            <Bar dataKey="deals" radius={5} isAnimationActive={false}>
              {data.map((m) => (
                <Cell
                  key={m.month}
                  fill={m.in_progress ? 'url(#in-progress-hatch)' : INK}
                  stroke={m.in_progress ? INK : undefined}
                  strokeWidth={m.in_progress ? 1.5 : 0}
                  strokeDasharray={m.in_progress ? '3 3' : undefined}
                />
              ))}
              <LabelList
                dataKey="deals"
                position="top"
                fontSize={11}
                fontWeight={600}
                fill={INK}
                fontFamily="JetBrains Mono"
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  )
}

export function PipelineByStage({ stages }: { stages: StagePipeline[] }) {
  const data = stages.map((s) => ({ ...s, label: stageStyle(s.stage).label }))
  const short = (value: unknown) => formatMoneyShort(Number(value))
  const ticks = roundTicks(Math.max(...stages.map((s) => s.value)), 3)
  return (
    <Panel
      title="Open pipeline by stage"
      subtitle="Value and expected revenue"
      className="flex h-full flex-col"
      actions={
        <Legend
          items={[
            { label: 'Value', swatch: { background: CERULEAN, opacity: VALUE_OPACITY } },
            { label: 'Expected', swatch: { background: CERULEAN } },
          ]}
        />
      }
    >
      {/* Sized by the row, so the panel ends level with the funnel beside it. */}
      <div className="relative min-h-72 flex-1" data-testid="pipeline-by-stage">
        <div className="absolute inset-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 20, right: 4, bottom: 4, left: 0 }} barGap={4}>
              <CartesianGrid vertical={false} stroke={LINES} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: INK, fontWeight: 600 }}
                tickLine={false}
                axisLine={false}
                interval={0}
              />
              <YAxis
                tickFormatter={formatMoneyShort}
                tick={AXIS_TICK}
                tickLine={false}
                axisLine={false}
                width={52}
                ticks={ticks}
                domain={[0, ticks?.at(-1) ?? 'auto']}
              />
              <Bar
                dataKey="value"
                name="Value"
                radius={5}
                maxBarSize={30}
                isAnimationActive={false}
              >
                {data.map((s) => (
                  <Cell
                    key={s.stage}
                    fill={stageStyle(s.stage).color}
                    fillOpacity={VALUE_OPACITY}
                  />
                ))}
                <LabelList
                  dataKey="value"
                  position="top"
                  formatter={short}
                  fontSize={10.5}
                  fill={INK}
                  fontFamily="JetBrains Mono"
                />
              </Bar>
              <Bar
                dataKey="expected"
                name="Expected"
                radius={5}
                maxBarSize={30}
                isAnimationActive={false}
              >
                {data.map((s) => (
                  <Cell key={s.stage} fill={stageStyle(s.stage).color} />
                ))}
                <LabelList
                  dataKey="expected"
                  position="top"
                  formatter={short}
                  fontSize={10.5}
                  fontWeight={600}
                  fill={INK}
                  fontFamily="JetBrains Mono"
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </Panel>
  )
}
