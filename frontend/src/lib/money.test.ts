import { describe, expect, test } from 'vitest'
import { formatMoney, formatMoneyShort } from './money'

describe('formatMoney', () => {
  test('full dollars with commas', () => {
    expect(formatMoney(48000)).toBe('$48,000')
    expect(formatMoney(1440000)).toBe('$1,440,000')
    expect(formatMoney(950)).toBe('$950')
    expect(formatMoney(1234.6)).toBe('$1,235')
  })

  test('zero', () => {
    expect(formatMoney(0)).toBe('$0')
    expect(formatMoneyShort(0)).toBe('$0')
  })
})

describe('formatMoneyShort', () => {
  test('short forms', () => {
    expect(formatMoneyShort(950)).toBe('$950')
    expect(formatMoneyShort(6500)).toBe('$6.5K')
    expect(formatMoneyShort(6000)).toBe('$6K')
    expect(formatMoneyShort(48000)).toBe('$48K')
    expect(formatMoneyShort(412300)).toBe('$412K')
    expect(formatMoneyShort(1200000)).toBe('$1.2M')
    expect(formatMoneyShort(1440000)).toBe('$1.44M')
    expect(formatMoneyShort(2000000)).toBe('$2M')
  })

  test('just under a million goes up to millions', () => {
    expect(formatMoneyShort(999_600)).toBe('$1M')
  })
})
