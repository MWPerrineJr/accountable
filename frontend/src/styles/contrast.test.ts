import { describe, expect, test } from 'vitest'
import css from './index.css?raw'

// Text contrast in both modes (R25, Concerns 7 and 10), read from index.css so the colors
// still live in one place. Small text needs 4.5:1. The exceptions in Concern 7 are kept as
// they were before dark mode, and are held to 3:1 so they can't get worse.
const SMALL_TEXT = 4.5
const EXCEPTION = 3

type Rgb = [number, number, number]
type Mode = 'light' | 'dark'

function tokensIn(block: string): Record<string, string> {
  const tokens: Record<string, string> = {}
  for (const [, name, hex] of block.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6})/g)) {
    tokens[name] = hex
  }
  return tokens
}

function blockAfter(start: string): string {
  const from = css.indexOf(start)
  if (from < 0) throw new Error(`index.css has no "${start}" block`)
  return css.slice(from, css.indexOf('}', from))
}

const LIGHT = tokensIn(blockAfter('@theme static {'))
const TOKENS: Record<Mode, Record<string, string>> = {
  light: LIGHT,
  dark: { ...LIGHT, ...tokensIn(blockAfter('.dark {')) },
}

function rgb(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((value) => {
    const c = value / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function ratio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** A color laid over another at a share, as `bg-marigold/30` or the cards' 18% tint. */
function over(top: Rgb, share: number, under: Rgb): Rgb {
  return top.map((value, i) => value * share + under[i] * (1 - share)) as Rgb
}

const WHITE: Rgb = [255, 255, 255]
// DealCard's initials sit on the stage color at 18.04% (the old `2E` suffix).
const INITIALS_TINT = 46 / 255

type Pair = { name: string; text: Rgb; background: Rgb }

function pairs(mode: Mode): Pair[] {
  const c = (name: string): Rgb => {
    const hex = TOKENS[mode][name]
    if (!hex) throw new Error(`no --color-${name} in index.css`)
    return rgb(hex)
  }
  const panel = c('panel')
  const page = c('page')
  return [
    ...['ink', 'muted-text', 'alert-text', 'green-text', 'qualified-text', 'proposal-text'].flatMap(
      (text) => [
        { name: `${text} on page`, text: c(text), background: page },
        { name: `${text} on panel`, text: c(text), background: panel },
      ],
    ),
    { name: 'info-text on panel', text: c('info-text'), background: panel },
    { name: 'alert-text on alert-tint', text: c('alert-text'), background: c('alert-tint') },
    { name: 'on-ink on ink', text: c('on-ink'), background: c('ink') },
    { name: 'ink on lost', text: c('ink'), background: c('lost') },
    { name: 'white on alert-badge', text: WHITE, background: c('alert-badge') },
    ...['sea-green', 'marigold', 'coral'].map((fill) => ({
      name: `on-bright on ${fill}`,
      text: c('on-bright'),
      background: c(fill),
    })),
    {
      name: 'qualified-on-tint on marigold/30',
      text: c('qualified-on-tint'),
      background: over(c('marigold'), 0.3, panel),
    },
    {
      name: 'green-text on sea-green/20',
      text: c('green-text'),
      background: over(c('sea-green'), 0.2, panel),
    },
    ...[
      ['green-text', 'sea-green'],
      ['qualified-text', 'marigold'],
      ['proposal-text', 'coral'],
      ['ink', 'ink'],
      ['muted-text', 'lost'],
    ].map(([text, fill]) => ({
      name: `initials: ${text} on ${fill} tint`,
      text: c(text),
      background: over(c(fill), INITIALS_TINT, panel),
    })),
  ]
}

/** Concern 7: kept as they were before dark mode, in the modes listed. */
function exceptions(mode: Mode): Pair[] {
  const c = (name: string) => rgb(TOKENS[mode][name])
  const both: Pair[] = [
    { name: 'white on cerulean', text: WHITE, background: c('cerulean') },
    { name: 'white on raspberry', text: WHITE, background: c('raspberry') },
  ]
  const lightOnly: Pair[] = [
    { name: 'info-text on page', text: c('info-text'), background: c('page') },
    {
      name: 'initials: info-text on cerulean tint',
      text: c('info-text'),
      background: over(c('cerulean'), INITIALS_TINT, c('panel')),
    },
  ]
  return mode === 'light' ? [...both, ...lightOnly] : both
}

describe.each<Mode>(['light', 'dark'])('%s mode', (mode) => {
  test.each(pairs(mode))('$name reaches 4.5:1', ({ text, background }) => {
    expect(ratio(text, background)).toBeGreaterThanOrEqual(SMALL_TEXT)
  })

  test.each(exceptions(mode))('exception: $name reaches 3:1', ({ text, background }) => {
    expect(ratio(text, background)).toBeGreaterThanOrEqual(EXCEPTION)
  })
})

describe('dark mode has its own values', () => {
  test('the brand surfaces and ink', () => {
    expect(TOKENS.dark).toMatchObject({ page: '#04232e', panel: '#000000', ink: '#cdd8db' })
  })

  test('the dark pairs that would fail with light values pass', () => {
    // Info text on page fails in light mode only; in dark it has to reach 4.5:1.
    const dark = TOKENS.dark
    expect(ratio(rgb(dark['info-text']), rgb(dark.page))).toBeGreaterThanOrEqual(SMALL_TEXT)
  })
})
