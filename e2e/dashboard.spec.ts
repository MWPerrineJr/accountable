import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { getJson, logActivity, makeBook, unique } from './helpers'

type Dashboard = {
  tiles: {
    won_this_month: number
    won_last_12_months: number
    open_pipeline: number
    expected_revenue: number
    win_rate: number | null
    overdue_follow_ups: number
  }
  months: unknown[]
  pipeline_by_stage: unknown[]
}

function dollars(amount: number): string {
  return `$${amount.toLocaleString('en-US')}`
}

function iso(day: Date): string {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}

function daysFromToday(days: number): string {
  const day = new Date()
  day.setDate(day.getDate() + days)
  return iso(day)
}

/** A tile's full amount, from its hover text. */
function fullAmount(page: Page, tile: string) {
  return page.getByTestId(`tile-${tile}-figure`)
}

async function expectTilesMatch(page: Page, tiles: Dashboard['tiles']) {
  await expect(fullAmount(page, 'won-this-month')).toHaveAttribute(
    'title',
    dollars(tiles.won_this_month),
  )
  await expect(fullAmount(page, 'won-last-12-months')).toHaveAttribute(
    'title',
    dollars(tiles.won_last_12_months),
  )
  await expect(fullAmount(page, 'open-pipeline')).toHaveAttribute(
    'title',
    dollars(tiles.open_pipeline),
  )
  await expect(fullAmount(page, 'expected-revenue')).toHaveAttribute(
    'title',
    dollars(tiles.expected_revenue),
  )
  await expect(page.getByTestId('tile-win-rate-figure')).toHaveText(
    tiles.win_rate === null ? '–' : `${tiles.win_rate}%`,
  )
  await expect(page.getByTestId('tile-overdue-figure')).toHaveText(String(tiles.overdue_follow_ups))
}

/** Open a follow-up group in full, so a row past the first few can be found. */
async function group(page: Page, name: 'Overdue' | 'Upcoming') {
  const region = page.getByRole('region', { name })
  // count() doesn't wait, so wait for the dashboard to load first: before then there's
  // no "Show N more" button to find, and a row past the first few stays hidden.
  await expect(region).toBeVisible()
  const more = region.getByRole('button', { name: /^Show \d+ more/ })
  if (await more.count()) await more.click()
  return region
}

test('the tiles match /api/dashboard', async ({ page, request }) => {
  await page.goto('/')
  const dashboard = await getJson<Dashboard>(request, '/dashboard')
  await expectTilesMatch(page, dashboard.tiles)
  const overdue = page.getByTestId('tile-overdue-figure')
  if (dashboard.tiles.overdue_follow_ups > 0)
    await expect(overdue).toHaveCSS('color', 'rgb(201, 32, 74)')
})

test('marking a deal Won changes revenue won and the tiles', async ({ page, request }) => {
  const name = unique('Winner deal')
  const { dealId } = await makeBook(
    request,
    { deal: name },
    { stage: 'negotiation', value_usd: 40_000 },
  )
  await page.goto('/')
  const before = (await getJson<Dashboard>(request, '/dashboard')).tiles
  await expectTilesMatch(page, before)

  await page.goto(`/deals/${dealId}`)
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByRole('dialog').getByLabel('Stage').click()
  await page.getByRole('option', { name: 'Won' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('deal-stage')).toHaveText('Won')

  await page.getByRole('link', { name: 'Dashboard' }).click()
  const after = (await getJson<Dashboard>(request, '/dashboard')).tiles
  expect(after.won_this_month).toBe(before.won_this_month + 40_000)
  expect(after.won_last_12_months).toBe(before.won_last_12_months + 40_000)
  expect(after.open_pipeline).toBe(before.open_pipeline - 40_000)
  expect(after.expected_revenue).toBe(before.expected_revenue - 30_000)
  await expectTilesMatch(page, after)
})

test('a new follow-up shows under Upcoming, an old one under Overdue, and ticking one removes it', async ({
  page,
  request,
}) => {
  const { contactId, dealId } = await makeBook(request)
  const soon = unique('Call back soon')
  const old = unique('Long overdue chase')
  await logActivity(request, {
    contact_id: contactId,
    description: soon,
    follow_up_date: daysFromToday(3),
  })
  await logActivity(request, {
    deal_id: dealId,
    description: old,
    follow_up_date: daysFromToday(-40),
  })
  await page.goto('/')

  const upcoming = await group(page, 'Upcoming')
  await expect(upcoming.getByTestId('follow-up').filter({ hasText: soon })).toHaveCount(1)
  const overdue = await group(page, 'Overdue')
  const oldRow = overdue.getByTestId('follow-up').filter({ hasText: old })
  await expect(oldRow).toContainText('40 days late')
  const overdueCount = Number(await page.getByTestId('tile-overdue-figure').innerText())

  await oldRow.getByRole('checkbox', { name: `Done: ${old}` }).click()
  await expect(oldRow).toHaveCount(0)
  await expect(page.getByTestId('tile-overdue-figure')).toHaveText(String(overdueCount - 1))
  await expect
    .poll(async () => (await getJson<Dashboard>(request, '/dashboard')).tiles.overdue_follow_ups)
    .toBe(overdueCount - 1)

  await page.reload()
  // It stays in Recent activity, as it was logged just now, but not among the follow-ups.
  await expect((await group(page, 'Overdue')).getByText(old)).toHaveCount(0)
})

test('the charts, the funnel and the pipeline visual are there', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('revenue-chart').locator('.recharts-area-curve')).toHaveCount(1)
  await expect(page.getByTestId('revenue-chart').getByText('In progress')).toBeVisible()
  await expect(page.getByTestId('deals-won-chart').locator('.recharts-bar-rectangle')).toHaveCount(
    12,
  )
  await expect(
    page.getByTestId('deals-won-chart').locator('[fill="url(#in-progress-hatch)"]'),
  ).toHaveCount(1)
  await expect(
    page.getByTestId('pipeline-by-stage').locator('.recharts-bar-rectangle'),
  ).toHaveCount(8)
  for (const stage of ['New', 'Qualified', 'Proposal', 'Negotiation']) {
    await expect(
      page.getByTestId('pipeline-by-stage').getByText(stage, { exact: true }),
    ).toBeVisible()
  }
  await expect(page.getByTestId('funnel-won-count')).toBeVisible()
  await expect(page.getByTestId('recent-activity')).toHaveCount(10)
})
