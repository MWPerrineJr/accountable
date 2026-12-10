import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  canStepForward,
  describePeriod,
  isoDate,
  periodContaining,
  rollingPeriod,
  stepPeriod,
} from './periods'

const TODAY = new Date(2026, 11, 9)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(TODAY)
})
afterEach(() => vi.useRealTimers())

const asText = ({ start, end }: { start: Date; end: Date }) => `${isoDate(start)}..${isoDate(end)}`

describe('periodContaining', () => {
  test('quarter, month, half-year and year', () => {
    expect(asText(periodContaining('quarter', TODAY))).toBe('2026-10-01..2026-12-31')
    expect(asText(periodContaining('month', TODAY))).toBe('2026-12-01..2026-12-31')
    expect(asText(periodContaining('half', TODAY))).toBe('2026-07-01..2026-12-31')
    expect(asText(periodContaining('year', TODAY))).toBe('2026-01-01..2026-12-31')
    expect(asText(periodContaining('quarter', new Date(2026, 1, 28)))).toBe(
      '2026-01-01..2026-03-31',
    )
    expect(asText(periodContaining('half', new Date(2026, 5, 30)))).toBe('2026-01-01..2026-06-30')
  })

  test('February in a leap year', () => {
    expect(asText(periodContaining('month', new Date(2028, 1, 10)))).toBe('2028-02-01..2028-02-29')
  })
})

describe('stepping', () => {
  test('back across a year end', () => {
    const q1 = periodContaining('quarter', new Date(2026, 1, 1))
    expect(asText(stepPeriod('quarter', q1, -1))).toBe('2025-10-01..2025-12-31')
    const january = periodContaining('month', new Date(2026, 0, 15))
    expect(asText(stepPeriod('month', january, -1))).toBe('2025-12-01..2025-12-31')
    const h1 = periodContaining('half', new Date(2026, 2, 1))
    expect(asText(stepPeriod('half', h1, -1))).toBe('2025-07-01..2025-12-31')
    const thisYear = periodContaining('year', TODAY)
    expect(asText(stepPeriod('year', thisYear, -1))).toBe('2025-01-01..2025-12-31')
  })

  test('forward again', () => {
    const previous = stepPeriod('quarter', periodContaining('quarter', TODAY), -1)
    expect(asText(stepPeriod('quarter', previous, 1))).toBe('2026-10-01..2026-12-31')
  })

  test('Next stops at the current period', () => {
    const current = periodContaining('quarter', TODAY)
    expect(canStepForward('quarter', current, TODAY)).toBe(false)
    expect(canStepForward('quarter', stepPeriod('quarter', current, -1), TODAY)).toBe(true)
  })
})

describe('rolling periods', () => {
  test.each([
    [30, '2026-11-10'],
    [90, '2026-09-11'],
    [180, '2026-06-13'],
    [365, '2025-12-10'],
  ] as const)('the last %i days end today', (days, start) => {
    expect(asText(rollingPeriod(days, new Date()))).toBe(`${start}..2026-12-09`)
  })
})

describe('describePeriod', () => {
  test('in words', () => {
    expect(describePeriod(periodContaining('quarter', TODAY))).toBe('1 October – 31 December 2026')
    expect(describePeriod(rollingPeriod(30, TODAY))).toBe('10 November – 9 December 2026')
    expect(describePeriod(rollingPeriod(365, TODAY))).toBe('10 December 2025 – 9 December 2026')
  })
})
