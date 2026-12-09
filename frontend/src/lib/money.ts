const fullDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

/** Whole US dollars with commas, such as $48,000. */
export function formatMoney(amount: number): string {
  return fullDollars.format(Math.round(amount))
}

function trimmed(value: number, decimals: number): string {
  return value.toFixed(decimals).replace(/\.?0+$/, '')
}

/** A short form for tiles and axes, such as $950, $6.5K, $48K or $1.2M. */
export function formatMoneyShort(amount: number): string {
  const sign = amount < 0 ? '-' : ''
  const size = Math.abs(amount)
  if (size < 1_000) return `${sign}$${Math.round(size)}`
  const thousands = size / 1_000
  const roundedThousands = thousands < 10 ? Number(thousands.toFixed(1)) : Math.round(thousands)
  if (roundedThousands < 1_000) return `${sign}$${trimmed(roundedThousands, 1)}K`
  return `${sign}$${trimmed(size / 1_000_000, 2)}M`
}
