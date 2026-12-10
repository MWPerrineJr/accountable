import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { describeDue, formatDate, formatUtcDate, formatWhen, nowForInput, plural } from './format'

// Wednesday 9 December 2026, just after noon, local time.
const NOW = new Date(2026, 11, 9, 12, 0, 30)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

describe('formatDate', () => {
  test('a date from the API', () => {
    expect(formatDate('2027-01-15')).toBe('15 Jan 2027')
    expect(formatDate('2026-12-09T08:00:00')).toBe('9 Dec 2026')
  })
})

describe('formatWhen', () => {
  test('under a minute ago', () => {
    expect(formatWhen('2026-12-09T12:00:00')).toBe('Just now')
  })

  test('earlier today', () => {
    expect(formatWhen('2026-12-09T11:28:30')).toBe('32 minutes ago')
    expect(formatWhen('2026-12-09T09:00:00')).toBe('3 hours ago')
  })

  test('yesterday', () => {
    expect(formatWhen('2026-12-08T23:59:00')).toBe('Yesterday')
  })

  test('before yesterday, the date', () => {
    expect(formatWhen('2026-12-03T10:00:00')).toBe('3 Dec 2026')
  })

  test('in the future, the date and time', () => {
    expect(formatWhen('2026-12-09T15:45:00')).toBe('9 Dec 2026, 15:45')
  })

  test('against a given now', () => {
    expect(formatWhen('2026-11-30T10:00:00', new Date(2026, 10, 29))).toBe('30 Nov 2026, 10:00')
  })
})

describe('describeDue', () => {
  test('late', () => {
    expect(describeDue('2026-12-02')).toBe('7 days late')
    expect(describeDue('2026-12-08')).toBe('1 day late')
  })

  test('today and tomorrow', () => {
    expect(describeDue('2026-12-09')).toBe('Today')
    expect(describeDue('2026-12-10')).toBe('Tomorrow')
  })

  test('later, the day and date', () => {
    expect(describeDue('2026-12-11')).toBe('Fri 11 Dec')
    expect(describeDue('2026-12-11', new Date(2026, 11, 10))).toBe('Tomorrow')
  })
})

describe('plural', () => {
  test('one and many', () => {
    expect(plural(1, 'deal')).toBe('1 deal')
    expect(plural(4, 'deal')).toBe('4 deals')
    expect(plural(0, 'deal')).toBe('0 deals')
  })

  test('an irregular plural and a large count', () => {
    expect(plural(1, 'activity', 'activities')).toBe('1 activity')
    expect(plural(1200, 'activity', 'activities')).toBe(`${(1200).toLocaleString()} activities`)
  })
})

test('nowForInput is the local time to the minute', () => {
  expect(nowForInput()).toBe('2026-12-09T12:00')
})

describe('formatUtcDate', () => {
  test('with or without the Z', () => {
    expect(formatUtcDate('2027-01-15T12:00:00')).toBe('15 Jan 2027')
    expect(formatUtcDate('2027-01-15T12:00:00Z')).toBe('15 Jan 2027')
  })
})
