import { addMonths, endOfMonth, format, isSameYear, startOfMonth, subDays } from 'date-fns'

export type PeriodKind = 'month' | 'quarter' | 'half' | 'year'
export type RollingDays = 30 | 90 | 180 | 365

export const PERIOD_KINDS: { kind: PeriodKind; label: string }[] = [
  { kind: 'month', label: 'Month' },
  { kind: 'quarter', label: 'Quarter' },
  { kind: 'half', label: 'Half-year' },
  { kind: 'year', label: 'Year' },
]
export const ROLLING_DAYS: RollingDays[] = [30, 90, 180, 365]

export type Period = { start: Date; end: Date }

const MONTHS_IN: Record<PeriodKind, number> = { month: 1, quarter: 3, half: 6, year: 12 }

/** The calendar month, quarter, half-year or year that contains a day. */
export function periodContaining(kind: PeriodKind, day: Date): Period {
  const length = MONTHS_IN[kind]
  const firstMonth = Math.floor(day.getMonth() / length) * length
  const start = new Date(day.getFullYear(), firstMonth, 1)
  return { start, end: endOfMonth(addMonths(start, length - 1)) }
}

/** The period of the same length before (-1) or after (+1) this one. */
export function stepPeriod(kind: PeriodKind, period: Period, direction: -1 | 1): Period {
  return periodContaining(kind, addMonths(startOfMonth(period.start), direction * MONTHS_IN[kind]))
}

/** Next stops at the current period. */
export function canStepForward(kind: PeriodKind, period: Period, today: Date): boolean {
  return period.start < periodContaining(kind, today).start
}

/** The last number of days, ending today and including it. */
export function rollingPeriod(days: RollingDays, today: Date): Period {
  const end = startOfDay(today)
  return { start: subDays(end, days - 1), end }
}

/** The period in words, such as "1 October – 31 December 2026". */
export function describePeriod({ start, end }: Period): string {
  const startFormat = isSameYear(start, end) ? 'd MMMM' : 'd MMMM yyyy'
  return `${format(start, startFormat)} – ${format(end, 'd MMMM yyyy')}`
}

/** A date as the API's YYYY-MM-DD. */
export function isoDate(day: Date): string {
  return format(day, 'yyyy-MM-dd')
}

/** A YYYY-MM-DD from the API as a local date. */
export function parseIsoDate(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function startOfDay(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate())
}

/** Whole days from one date to another, ignoring the time of day. */
export function daysFrom(from: Date, to: Date): number {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86_400_000)
}
