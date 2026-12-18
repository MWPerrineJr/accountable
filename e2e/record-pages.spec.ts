import { expect, test } from './fixtures'
import { makeBook, makeContact, search, unique } from './helpers'

test("each record's page shows its linked records", async ({ page, request }) => {
  const names = {
    organization: unique('Linked Co'),
    contact: unique('Linked Person'),
    deal: unique('Linked deal'),
  }
  const ids = await makeBook(request, names)
  const second = unique('Second Person')
  await makeContact(request, ids.organizationId, second)

  await page.goto(`/organizations/${ids.organizationId}`)
  await expect(page.getByRole('heading', { level: 1, name: names.organization })).toBeVisible()
  const contacts = page.getByRole('list', { name: 'Contacts' })
  await expect(contacts).toContainText(names.contact)
  await expect(contacts).toContainText(second)
  await expect(page.getByRole('list', { name: 'Deals' })).toContainText(names.deal)

  await contacts.getByRole('link', { name: names.contact }).click()
  await expect(page.getByRole('heading', { level: 1, name: names.contact })).toBeVisible()
  await expect(page.getByRole('link', { name: names.organization })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Deals' })).toContainText(names.deal)

  await page.getByRole('list', { name: 'Deals' }).getByRole('link', { name: names.deal }).click()
  await expect(page.getByRole('heading', { level: 1, name: names.deal })).toBeVisible()
  await expect(page.getByRole('link', { name: names.organization })).toBeVisible()
  await expect(page.getByRole('link', { name: names.contact })).toBeVisible()
})

test('the deal page shows ACV, TCV, probability and close date', async ({ page, request }) => {
  const ids = await makeBook(
    request,
    {},
    {
      value_usd: 36_000,
      term_months: 36,
      stage: 'negotiation',
      probability: 80,
      close_date: '2027-03-31',
    },
  )
  await page.goto(`/deals/${ids.dealId}`)
  await expect(page.getByTestId('deal-stage')).toHaveText('Negotiation')
  await expect(page.getByTestId('deal-acv')).toHaveText('$36,000')
  await expect(page.getByTestId('deal-tcv')).toHaveText('$108,000')
  await expect(page.getByTestId('deal-probability')).toHaveText('80%')
  await expect(page.getByTestId('deal-close-date')).toHaveText('31 Mar 2027')
})

test("a record's page says who added it and who last changed it", async ({ page }) => {
  const name = unique('Signed Co')
  await page.goto('/organizations')
  await page.getByRole('button', { name: 'Add organization' }).click()
  await page.getByRole('dialog').getByLabel('Name').fill(name)
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await search(page, 'Search organizations', name)
  await page.getByRole('cell', { name }).first().click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  const line = page.getByText(/^Added /)
  await expect(line).toHaveText(/^Added \d+ \w+ \d{4} by \S+$/)

  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Industry').fill('Logistics')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(line).toHaveText(/^Added \d+ \w+ \d{4} by \S+ · Last changed just now by \S+$/)
})
