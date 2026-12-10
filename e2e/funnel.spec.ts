import type { APIRequestContext, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { getJson } from './helpers'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const STAGE_LABELS: Record<string, string> = {
  new: 'New',
  qualified: 'Qualified',
  proposal: 'Proposal',
  negotiation: 'Negotiation',
  won: 'Won',
}

type FunnelRow = { stage: string; count: number; value: number; share_to_next: number | null }
type Funnel = { rows: FunnelRow[]; lost_count: number; lost_value: number }

function iso(day: Date): string {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}

function dollars(amount: number): string {
  return `$${amount.toLocaleString('en-US')}`
}

function deals(count: number): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'deal' : 'deals'}`
}

/** "1 October – 31 December 2026" as its two dates. */
function parsePeriod(text: string): { start: Date; end: Date } {
  const match = text.match(/^(\d+) (\w+)(?: (\d{4}))? – (\d+) (\w+) (\d{4})$/)
  if (!match) throw new Error(`Not a period: ${text}`)
  const [, startDay, startMonth, startYear, endDay, endMonth, endYear] = match
  return {
    start: new Date(Number(startYear ?? endYear), MONTHS.indexOf(startMonth), Number(startDay)),
    end: new Date(Number(endYear), MONTHS.indexOf(endMonth), Number(endDay)),
  }
}

function daysBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
}

/** Wait for the funnel to show a new period and finish loading it. */
async function changeTo(page: Page, action: () => Promise<void>): Promise<void> {
  const period = page.getByTestId('funnel-period')
  const before = await period.innerText()
  await action()
  await expect(period).not.toHaveText(before)
  await expect(page.getByTestId('funnel-rows')).toHaveAttribute('aria-busy', 'false')
}

/** The funnel on screen matches /api/funnel for the dates it shows, shares included. */
async function checkMatchesApi(page: Page, request: APIRequestContext) {
  await expect(page.getByTestId('funnel-rows')).toHaveAttribute('aria-busy', 'false')
  const { start, end } = parsePeriod(await page.getByTestId('funnel-period').innerText())
  const funnel = await getJson<Funnel>(request, `/funnel?from=${iso(start)}&to=${iso(end)}`)
  for (const [i, row] of funnel.rows.entries()) {
    await expect(page.getByTestId(`funnel-${row.stage}-count`)).toHaveText(String(row.count))
    await expect(page.getByTestId(`funnel-${row.stage}-label`)).toContainText(deals(row.count))
    await expect(page.getByTestId(`funnel-${row.stage}-value`)).toHaveText(dollars(row.value))
    const next = funnel.rows[i + 1]
    if (!next) continue
    const share = page.getByTestId(`funnel-${row.stage}-share`)
    if (row.count === 0) {
      await expect(share).toHaveText('None to go on yet')
    } else {
      expect(row.share_to_next).toBe(Math.round((100 * next.count) / row.count))
      await expect(share).toHaveText(`${row.share_to_next}% went on to ${STAGE_LABELS[next.stage]}`)
    }
  }
  await expect(page.getByTestId('funnel-lost')).toHaveText(
    `Lost after reaching a stage: ${deals(funnel.lost_count)} · ${dollars(funnel.lost_value)}`,
  )
  return { start, end }
}

test('opens on the current quarter and matches the API', async ({ page, request }) => {
  const today = new Date()
  const quarterStart = new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3, 1)
  const quarterEnd = new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3 + 3, 0)
  await page.goto('/')
  await expect(page.getByRole('radio', { name: 'Quarter' })).toHaveAttribute('aria-checked', 'true')
  const shown = await checkMatchesApi(page, request)
  expect(iso(shown.start)).toBe(iso(quarterStart))
  expect(iso(shown.end)).toBe(iso(quarterEnd))
  await expect(page.getByRole('button', { name: 'Next period' })).toBeDisabled()
})

test('month, half-year and year, with Previous and Next, match the API', async ({
  page,
  request,
}) => {
  const today = new Date()
  await page.goto('/')
  await checkMatchesApi(page, request)

  await changeTo(page, () => page.getByRole('radio', { name: 'Month' }).click())
  let shown = await checkMatchesApi(page, request)
  expect(iso(shown.start)).toBe(iso(new Date(today.getFullYear(), today.getMonth(), 1)))

  await changeTo(page, () => page.getByRole('button', { name: 'Previous period' }).click())
  shown = await checkMatchesApi(page, request)
  expect(iso(shown.start)).toBe(iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)))
  await changeTo(page, () => page.getByRole('button', { name: 'Previous period' }).click())
  shown = await checkMatchesApi(page, request)
  expect(iso(shown.start)).toBe(iso(new Date(today.getFullYear(), today.getMonth() - 2, 1)))
  await changeTo(page, () => page.getByRole('button', { name: 'Next period' }).click())
  shown = await checkMatchesApi(page, request)
  expect(iso(shown.start)).toBe(iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)))

  await changeTo(page, () => page.getByRole('radio', { name: 'Half-year' }).click())
  shown = await checkMatchesApi(page, request)
  expect(iso(shown.start)).toBe(iso(new Date(today.getFullYear(), today.getMonth() < 6 ? 0 : 6, 1)))
  await changeTo(page, () => page.getByRole('button', { name: 'Previous period' }).click())
  await checkMatchesApi(page, request)

  await changeTo(page, () => page.getByRole('radio', { name: 'Year', exact: true }).click())
  shown = await checkMatchesApi(page, request)
  expect(iso(shown.start)).toBe(`${today.getFullYear()}-01-01`)
  expect(iso(shown.end)).toBe(`${today.getFullYear()}-12-31`)
  await expect(page.getByRole('button', { name: 'Next period' })).toBeDisabled()
  await changeTo(page, () => page.getByRole('button', { name: 'Previous period' }).click())
  shown = await checkMatchesApi(page, request)
  expect(iso(shown.start)).toBe(`${today.getFullYear() - 1}-01-01`)
  await expect(page.getByRole('button', { name: 'Next period' })).toBeEnabled()
})

test('rolling 30, 90, 180 and 365 days end today and match the API', async ({ page, request }) => {
  const today = new Date()
  await page.goto('/')
  await changeTo(page, () => page.getByRole('switch', { name: 'Rolling' }).click())
  await expect(page.getByRole('button', { name: 'Previous period' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Next period' })).toHaveCount(0)
  await expect(page.getByRole('radio', { name: '90 days' })).toHaveAttribute('aria-checked', 'true')
  let shown = await checkMatchesApi(page, request)
  expect(iso(shown.end)).toBe(iso(today))
  expect(daysBetween(shown.start, shown.end)).toBe(90)

  for (const days of [30, 180, 365]) {
    await changeTo(page, () => page.getByRole('radio', { name: `${days} days` }).click())
    shown = await checkMatchesApi(page, request)
    expect(iso(shown.end)).toBe(iso(today))
    expect(daysBetween(shown.start, shown.end)).toBe(days)
  }
})
