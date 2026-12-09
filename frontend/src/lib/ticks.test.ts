import { describe, expect, it } from 'vitest'
import { roundTicks } from './ticks'

describe('roundTicks', () => {
  it('uses round money steps, as in the mockup', () => {
    expect(roundTicks(238_000, 5)).toEqual([0, 50_000, 100_000, 150_000, 200_000, 250_000])
    expect(roundTicks(355_000, 5)).toEqual([0, 100_000, 200_000, 300_000, 400_000])
    expect(roundTicks(1_300_000, 3)).toEqual([0, 500_000, 1_000_000, 1_500_000])
  })

  it('reaches the highest value', () => {
    for (const highest of [1, 7, 99, 1_234, 61_000, 1_890_000]) {
      const ticks = roundTicks(highest, 4)!
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(highest)
      expect(ticks[0]).toBe(0)
    }
  })

  it('keeps counts whole', () => {
    expect(roundTicks(9, 2, true)).toEqual([0, 5, 10])
    expect(roundTicks(5, 2, true)).toEqual([0, 5])
    expect(roundTicks(1, 2, true)).toEqual([0, 1])
    for (const highest of [1, 2, 3, 4, 5, 6, 7, 8, 9, 13]) {
      expect(roundTicks(highest, 2, true)!.every(Number.isInteger)).toBe(true)
    }
  })

  it('leaves an empty chart to Recharts', () => {
    expect(roundTicks(0, 5)).toBeUndefined()
  })
})
