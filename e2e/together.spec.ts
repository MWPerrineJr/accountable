// Two people at once (R30, R31): each has a browser context of their own, on the same data.
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { makeBook, makeDeal, rowAction, search, unique } from './helpers'

// A change shows within 5 seconds, plus a little for the test itself.
const SHOWS = { timeout: 5_500 }

async function openTeammate(page: Page): Promise<Page> {
  const context = await page.context().browser()!.newContext()
  return context.newPage()
}

test('a deal renamed by one person shows for the other without a reload', async ({
  page,
  request,
}) => {
  const { dealId } = await makeBook(request)
  const teammate = await openTeammate(page)
  await page.goto(`/deals/${dealId}`)
  await teammate.goto(`/deals/${dealId}`)

  const renamed = unique('Renamed')
  await teammate.getByRole('button', { name: 'Edit' }).click()
  await teammate.getByLabel('Name *').fill(renamed)
  await teammate.getByRole('button', { name: 'Save' }).click()
  await expect(teammate.getByRole('heading', { level: 1, name: renamed })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: renamed })).toBeVisible(SHOWS)
  await teammate.context().close()
})

test.describe('saving over a teammate', () => {
  test.use({ allowedErrors: [/status of 409/] })
  test('is refused, with the typing left alone', async ({ page, request }) => {
    const { dealId } = await makeBook(request)
    const teammate = await openTeammate(page)
    await page.goto(`/deals/${dealId}`)
    await page.getByRole('button', { name: 'Edit' }).click()
    const typed = unique('Half typed')
    await page.getByLabel('Name *').fill(typed)

    const theirs = unique('Theirs')
    await teammate.goto(`/deals/${dealId}`)
    await teammate.getByRole('button', { name: 'Edit' }).click()
    await teammate.getByLabel('Name *').fill(theirs)
    await teammate.getByRole('button', { name: 'Save' }).click()

    // Their change arrives on the page behind, and the form keeps what was typed.
    await expect(page.locator('h1')).toHaveText(theirs, SHOWS)
    await expect(page.getByLabel('Name *')).toHaveValue(typed)

    await page.getByRole('button', { name: 'Save' }).click()
    const message = 'Someone else changed this deal while you had it open.'
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(message)
    await expect(page.getByLabel('Name *')).toHaveValue(typed)

    // Closing and opening again starts from their change, and saves.
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Edit' }).click()
    await expect(page.getByLabel('Name *')).toHaveValue(theirs)
    await page.getByLabel('Name *').fill(typed)
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { level: 1, name: typed })).toBeVisible()
    await teammate.context().close()
  })
})

test.describe('a deal a teammate deletes', () => {
  test.use({ allowedErrors: [/status of 404/] })

  test('its page says it was deleted', async ({ page, request }) => {
    const { dealId } = await makeBook(request)
    await page.goto(`/deals/${dealId}`)
    await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible()
    expect((await request.delete(`/api/deals/${dealId}`)).ok()).toBeTruthy()
    await expect(page.getByText('This deal was deleted, or never existed.')).toBeVisible(SHOWS)
  })

  test('a form opened from the table stays open with what was typed', async ({ page, request }) => {
    const name = unique('Going')
    const { dealId } = await makeBook(request, { deal: name })
    await page.goto('/deals')
    await search(page, 'Search deals', name)
    await rowAction(page, name, 'Edit')
    await page.getByLabel('Name *').fill('Typed before it went')
    expect((await request.delete(`/api/deals/${dealId}`)).ok()).toBeTruthy()
    await expect(page.getByText('No deal matches.')).toBeVisible(SHOWS)

    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
    await expect(page.getByLabel('Name *')).toHaveValue('Typed before it went')
  })
})

test('a card in mid-drag stays in the hand while a teammate adds a deal', async ({
  page,
  request,
}) => {
  const { organizationId, contactId, dealId } = await makeBook(request, {}, { stage: 'new' })
  await page.goto('/pipeline')
  const card = page.locator(`[data-deal-id="${dealId}"]`)
  const from = (await card.boundingBox())!
  const target = page.getByTestId('column-proposal').getByTestId('deal-card').first()
  const to = (await target.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height * 0.25, { steps: 20 })

  const addedId = await makeDeal(request, organizationId, contactId, { stage: 'proposal' })
  // Wait until the board has been sent the new deal, so this proves it was held back.
  await page.waitForResponse(
    async (response) =>
      new URL(response.url()).pathname === '/api/deals' &&
      (await response.text()).includes(`"id":${addedId},`),
    SHOWS,
  )
  const added = page.locator(`[data-deal-id="${addedId}"]`)
  await expect(added).toHaveCount(0)
  await expect(page.getByTestId('drop-line')).toBeVisible()

  await page.mouse.move(to.x + to.width / 2, to.y + to.height * 0.25 + 1, { steps: 2 })
  await page.mouse.up()
  await expect(
    page.getByTestId('column-proposal').locator(`[data-deal-id="${dealId}"]`),
  ).toBeVisible()
  await expect(added).toBeVisible(SHOWS)
})
