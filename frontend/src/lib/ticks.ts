// Step sizes, times a power of ten, that make round axis labels such as $50K or $250K.
const MONEY_STEPS = [1, 2, 2.5, 5, 10]
// Counts have no half-steps, so 2.5 is left out.
const COUNT_STEPS = [1, 2, 5, 10]

/**
 * Round axis ticks from 0, such as 0, 50K, 100K, 150K, rather than Recharts' own 0, 90K, 180K.
 * Gives about `gaps` steps, enough to reach `highest`, or undefined when there's nothing to show.
 */
export function roundTicks(highest: number, gaps: number, counts = false): number[] | undefined {
  if (highest <= 0) return undefined
  const rough = highest / gaps
  const power = 10 ** Math.floor(Math.log10(rough))
  const multiple = (counts ? COUNT_STEPS : MONEY_STEPS).find((step) => step * power >= rough) ?? 10
  const step = Math.max(multiple * power, counts ? 1 : 0)
  const last = Math.ceil(highest / step)
  return Array.from({ length: last + 1 }, (_, i) => i * step)
}
