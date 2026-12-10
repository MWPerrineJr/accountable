import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  drag,
  getJson,
  makeBook,
  makeContact,
  makeDeal,
  makeOrganization,
  pick,
  row,
  search,
  unique,
} from './helpers'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function column(page: Page, stage: string): Locator {
  return page.getByTestId(`column-${stage}`)
}

function card(page: Page, dealId: number): Locator {
  return page.locator(`[data-deal-id="${dealId}"]`)
}

function cards(page: Page, stage: string): Locator {
  return column(page, stage).getByTestId('deal-card')
}

/** A point in the top quarter of a card, so a drop there lands just above it. */
async function above(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox()
  if (!box) throw new Error('No card to drop above')
  return { x: box.x + box.width / 2, y: box.y + box.height * 0.25 }
}

/** "$2,502,000" as 2502000. */
async function dollars(locator: Locator): Promise<number> {
  return Number((await locator.innerText()).replace(/[^\d]/g, ''))
}

test('drag between columns changes stage and probability, and the Deals table shows both', async ({
  page,
  request,
}) => {
  const name = unique('Across deal')
  const { dealId } = await makeBook(request, { deal: name }, { stage: 'new' })
  await page.goto('/pipeline')
  await expect(card(page, dealId)).toContainText('10%')

  await drag(page, card(page, dealId), await above(cards(page, 'proposal').first()))
  await expect(cards(page, 'proposal').first()).toHaveAttribute('data-deal-id', String(dealId))
  await expect(card(page, dealId)).toContainText('50%')

  await page.goto('/deals')
  await search(page, 'Search deals', name)
  await expect(row(page, name)).toContainText('Proposal')
  await expect(row(page, name)).toContainText('50%')
})

test('drag within a column keeps its place after a refresh', async ({ page, request }) => {
  const organizationId = await makeOrganization(request)
  const contactId = await makeContact(request, organizationId)
  const lower = await makeDeal(request, organizationId, contactId, { stage: 'qualified' })
  const upper = await makeDeal(request, organizationId, contactId, { stage: 'qualified' })
  await page.goto('/pipeline')
  await expect(cards(page, 'qualified').nth(0)).toHaveAttribute('data-deal-id', String(upper))
  await expect(cards(page, 'qualified').nth(1)).toHaveAttribute('data-deal-id', String(lower))

  const saved = page.waitForResponse((r) => r.url().includes(`/api/deals/${lower}/move`))
  await drag(page, card(page, lower), await above(card(page, upper)))
  expect((await saved).ok()).toBeTruthy()

  await page.reload()
  await expect(cards(page, 'qualified').nth(0)).toHaveAttribute('data-deal-id', String(lower))
  await expect(cards(page, 'qualified').nth(1)).toHaveAttribute('data-deal-id', String(upper))
})

test('with the save held back, the board and column totals have already changed', async ({
  page,
  request,
}) => {
  const { dealId } = await makeBook(request, {}, { stage: 'new', value_usd: 10_000 })
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/deals/*/move', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/pipeline')
  await expect(card(page, dealId)).toBeVisible()
  const openValue = await dollars(page.getByTestId('board-open-value'))
  const expected = await dollars(page.getByTestId('board-expected'))
  const newCount = Number(await page.getByTestId('column-new-count').innerText())
  const wonCount = Number(await page.getByTestId('column-won-count').innerText())

  await drag(page, card(page, dealId), await above(cards(page, 'won').first()))

  // Nothing has been saved yet.
  await expect(page.getByTestId('board-open-value')).toHaveText(
    `$${(openValue - 10_000).toLocaleString('en-US')}`,
  )
  await expect(page.getByTestId('board-expected')).toHaveText(
    `$${(expected - 1_000).toLocaleString('en-US')}`,
  )
  await expect(page.getByTestId('column-new-count')).toHaveText(String(newCount - 1))
  await expect(page.getByTestId('column-won-count')).toHaveText(String(wonCount + 1))
  expect((await getJson<{ stage: string }>(request, `/deals/${dealId}`)).stage).toBe('new')

  const saved = page.waitForResponse((r) => r.url().includes(`/api/deals/${dealId}/move`))
  release()
  expect((await saved).ok()).toBeTruthy()
  expect((await getJson<{ stage: string }>(request, `/deals/${dealId}`)).stage).toBe('won')
})

test.describe('a failed save', () => {
  test.use({ allowedErrors: [/status of 500/] })

  test('puts the card back with a message', async ({ page, request }) => {
    const { dealId } = await makeBook(request, {}, { stage: 'new' })
    await page.route('**/api/deals/*/move', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: '{"detail":"Server error"}',
      }),
    )
    await page.goto('/pipeline')
    await drag(page, card(page, dealId), await above(cards(page, 'negotiation').first()))
    await expect(
      page.getByText("Couldn't save the move, so the card is back where it was."),
    ).toBeVisible()
    await expect(cards(page, 'new').first()).toHaveAttribute('data-deal-id', String(dealId))
    await expect(card(page, dealId)).toContainText('10%')
  })
})

test('Add deal in a column starts at that stage, at the top', async ({ page, request }) => {
  const organization = unique('Column Co')
  const person = unique('Column Person')
  await makeContact(request, await makeOrganization(request, organization), person)
  const name = unique('Column deal')
  await page.goto('/pipeline')
  await column(page, 'proposal').getByRole('button', { name: 'Add deal' }).click()
  // The pickers open as dialogs too, so the form is found by its title.
  const dialog = page.getByRole('dialog', { name: 'Add deal' })
  await expect(dialog.getByLabel('Stage')).toHaveText('Proposal')
  await expect(dialog.getByLabel('Probability of close')).toHaveValue('50')
  await dialog.getByLabel('Name').fill(name)
  await pick(page, 'Organization', organization)
  await pick(page, 'Main contact', person)
  await dialog.getByLabel('ACV').fill('12000')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  await expect(cards(page, 'proposal').first()).toContainText(name)
})

test('late cards stand out', async ({ page, request }) => {
  const { dealId } = await makeBook(request, {}, { stage: 'new', close_date: '2020-01-15' })
  const onTime = await makeBook(request, {}, { stage: 'new', close_date: '2030-01-15' })
  await page.goto('/pipeline')
  const badge = card(page, dealId).getByText('Late', { exact: true })
  await expect(badge).toHaveCSS('background-color', 'rgb(239, 71, 111)')
  await expect(card(page, dealId).getByText('15 Jan 2020')).toHaveCSS('color', 'rgb(201, 32, 74)')
  await expect(card(page, onTime.dealId).getByText('Late', { exact: true })).toHaveCount(0)
})

test('Won with a future close date gets today', async ({ page, request }) => {
  const { dealId } = await makeBook(request, {}, { stage: 'negotiation', close_date: '2030-01-15' })
  const now = new Date()
  const today = `${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`
  await page.goto('/pipeline')
  await expect(card(page, dealId)).toContainText('15 Jan 2030')
  await drag(page, card(page, dealId), await above(cards(page, 'won').first()))
  await expect(cards(page, 'won').first()).toHaveAttribute('data-deal-id', String(dealId))
  await expect(card(page, dealId)).toContainText(today)
  await expect(card(page, dealId)).toContainText('100%')
  await expect
    .poll(
      async () => (await getJson<{ close_date: string }>(request, `/deals/${dealId}`)).close_date,
    )
    .toBe(now.toLocaleDateString('en-CA'))
})
