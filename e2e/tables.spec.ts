import { expect, test } from './fixtures'
import {
  getJson,
  makeBook,
  makeContact,
  makeOrganization,
  pick,
  row,
  rowAction,
  search,
  unique,
} from './helpers'

type Page = import('@playwright/test').Page

async function firstNames(page: Page, count = 6): Promise<string[]> {
  return page
    .locator('tbody tr')
    .evaluateAll(
      (rows, n) => rows.slice(0, n).map((r) => (r.querySelector('td')?.textContent ?? '').trim()),
      count,
    )
}

function isSorted(names: string[], direction: 'asc' | 'desc'): boolean {
  const sorted = [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
  if (direction === 'desc') sorted.reverse()
  return names.every((name, i) => name.toLowerCase() === sorted[i].toLowerCase())
}

async function checkSortsBothWays(page: Page) {
  const heading = page.getByRole('columnheader', { name: 'Name' })
  await heading.getByRole('button').click()
  await expect(heading).toHaveAttribute('aria-sort', 'ascending')
  expect(isSorted(await firstNames(page), 'asc')).toBe(true)
  await heading.getByRole('button').click()
  await expect(heading).toHaveAttribute('aria-sort', 'descending')
  expect(isSorted(await firstNames(page), 'desc')).toBe(true)
}

test('organizations: add, search, sort, edit and delete, 50 a page', async ({ page }) => {
  const name = unique('Tablecorp')
  await page.goto('/organizations')
  await expect(page.locator('tbody tr')).toHaveCount(50)
  await expect(page.getByText(/Showing 1–50 of \d/)).toBeVisible()
  await checkSortsBothWays(page)

  await page.getByRole('button', { name: 'Add organization' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Industry').fill('Robotics')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await search(page, 'Search organizations', name)
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(row(page, name)).toContainText('Robotics')

  await rowAction(page, name, 'Edit')
  await page.getByLabel('Industry').fill('Aerospace')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, name)).toContainText('Aerospace')

  await rowAction(page, name, 'Delete')
  await expect(page.getByRole('alertdialog')).toContainText(`Delete ${name}?`)
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(row(page, name)).toHaveCount(0)
})

test('contacts: add, search, sort, edit, delete, and the status filter', async ({
  page,
  request,
}) => {
  const organization = unique('Contactco')
  await makeOrganization(request, organization)
  const name = unique('Zed Person')
  await page.goto('/contacts')
  await expect(page.locator('tbody tr')).toHaveCount(50)
  await checkSortsBothWays(page)

  await page.getByRole('button', { name: 'Add contact' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Choose an organization.')).toBeVisible()
  await pick(page, 'Organization', organization)
  await page.getByLabel('Job title').fill('Buyer')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await search(page, 'Search contacts', name)
  await expect(row(page, name)).toContainText(organization)
  await rowAction(page, name, 'Edit')
  await page.getByRole('dialog').getByLabel('Status').click()
  await page.getByRole('option', { name: 'Customer' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, name)).toContainText('Customer')

  await page.getByRole('radio', { name: 'Leads' }).click()
  await expect(page.locator('tbody tr')).toHaveCount(0)
  await page.getByRole('radio', { name: 'Customers' }).click()
  await expect(row(page, name)).toHaveCount(1)

  await search(page, 'Search contacts', '')
  const statuses = await page.locator('tbody tr td:nth-child(6)').allTextContents()
  expect(statuses.length).toBeGreaterThan(0)
  expect(new Set(statuses)).toEqual(new Set(['Customer']))
  const contacts = await getJson<{ status: string }[]>(request, '/contacts')
  await expect(page.getByText(/^\d[\d,]* contacts$/)).toHaveText(
    `${contacts.filter((c) => c.status === 'customer').length.toLocaleString('en-US')} contacts`,
  )

  await search(page, 'Search contacts', name)
  await rowAction(page, name, 'Delete')
  await page.getByRole('button', { name: 'Delete' }).click()
  await search(page, 'Search contacts', name)
  await expect(page.locator('tbody tr')).toHaveCount(0)
})

test('deals: add, search, sort, edit, delete, TCV and Late', async ({ page, request }) => {
  const organization = unique('Dealco')
  const organizationId = await makeOrganization(request, organization)
  const person = unique('Main Person')
  await makeContact(request, organizationId, person)
  const name = unique('Rollout')

  await page.goto('/deals')
  await expect(page.locator('tbody tr')).toHaveCount(50)
  await checkSortsBothWays(page)

  await page.getByRole('button', { name: 'Add deal' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Choose an organization.')).toBeVisible()
  await expect(page.getByText('Choose a main contact.')).toBeVisible()

  await pick(page, 'Organization', organization)
  await pick(page, 'Main contact', person)
  await page.getByLabel('ACV').fill('24000')
  await page.getByLabel('Contract term').fill('24')
  await page.getByRole('dialog').getByLabel('Stage').click()
  await page.getByRole('option', { name: 'Proposal' }).click()
  await expect(page.getByLabel('Probability of close')).toHaveValue('50')
  await page.getByLabel('Close date').fill('2020-01-15')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await search(page, 'Search deals', name)
  const dealRow = row(page, name)
  await expect(dealRow).toContainText('$24,000')
  await expect(dealRow).toContainText('$48,000')
  await expect(dealRow).toContainText('50%')
  await expect(dealRow).toContainText('Late')
  await expect(dealRow).toContainText('15 Jan 2020')

  await rowAction(page, name, 'Edit')
  await page.getByLabel('ACV').fill('30000')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(dealRow).toContainText('$60,000')

  await rowAction(page, name, 'Delete')
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.locator('tbody tr')).toHaveCount(0)
})

test("the contact picker only offers the deal organization's contacts", async ({
  page,
  request,
}) => {
  const here = await makeBook(request, {
    organization: unique('Here Co'),
    contact: unique('Here Person'),
  })
  const there = await makeBook(request, {
    organization: unique('There Co'),
    contact: unique('There Person'),
  })
  const [hereOrg, hereContact, thereContact] = await Promise.all([
    getJson<{ name: string }>(request, `/organizations/${here.organizationId}`),
    getJson<{ name: string }>(request, `/contacts/${here.contactId}`),
    getJson<{ name: string }>(request, `/contacts/${there.contactId}`),
  ])
  await page.goto('/deals')
  await page.getByRole('button', { name: 'Add deal' }).click()
  await expect(page.getByRole('combobox', { name: 'Main contact' })).toBeDisabled()
  await pick(page, 'Organization', hereOrg.name)
  await page.getByRole('combobox', { name: 'Main contact' }).click()
  const picker = page.locator('[data-slot="popover-content"][data-state="open"]')
  await expect(picker.getByRole('option')).toHaveText([new RegExp(hereContact.name)])
  await picker.getByPlaceholder('Search…').fill(thereContact.name)
  await expect(picker.getByRole('option')).toHaveCount(0)
})
