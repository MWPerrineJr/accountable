// "Today" is the date in the browser of the person looking (Concern 11), not the server's.
import { expect, test } from './fixtures'
import { logActivity, makeBook, row, search, unique } from './helpers'

// 26 hours apart, so their dates always differ.
const FIRST_TO_A_DAY = 'Pacific/Kiritimati' // UTC+14
const LAST_TO_A_DAY = 'Etc/GMT+12' // UTC−12, whatever its name suggests

/** The date now in a time zone, moved by some days, as the API writes dates. */
function dateIn(timeZone: string, days: number): string {
  const moved = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(moved)
}

test('a deal is late by the date in each browser', async ({ browser, baseURL, request }) => {
  const name = unique('Far Apart')
  await makeBook(request, { deal: name }, { close_date: dateIn(FIRST_TO_A_DAY, -1) })

  for (const [timezoneId, late] of [
    [FIRST_TO_A_DAY, true],
    [LAST_TO_A_DAY, false],
  ] as const) {
    const context = await browser.newContext({ timezoneId, baseURL })
    const page = await context.newPage()
    await page.goto('/deals')
    await search(page, 'Search deals', name)
    await expect(row(page, name)).toBeVisible()
    await expect(row(page, name).getByText('Late', { exact: true })).toHaveCount(late ? 1 : 0)
    await context.close()
  }
})

test("an activity's time shows in each browser's own zone", async ({
  browser,
  baseURL,
  request,
}) => {
  const { contactId } = await makeBook(request)
  const description = unique('Rang')
  await logActivity(request, {
    contact_id: contactId,
    description,
    occurred_at: '2026-11-03T19:00:00Z',
  })

  for (const [timezoneId, shown] of [
    ['America/New_York', '2026-11-03T14:00'],
    ['Europe/London', '2026-11-03T19:00'],
  ] as const) {
    const context = await browser.newContext({ timezoneId, baseURL })
    const page = await context.newPage()
    await page.goto(`/contacts/${contactId}`)
    await page.getByRole('button', { name: `Actions for ${description}` }).click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    await expect(page.getByRole('dialog').getByLabel('When')).toHaveValue(shown)
    await context.close()
  }
})
