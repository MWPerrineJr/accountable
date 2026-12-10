import { expect, test } from './fixtures'
import { logActivity, makeBook, makeContact, makeDeal, makeOrganization, unique } from './helpers'

test('the dialog names what goes with an organization, a contact and a deal', async ({
  page,
  request,
}) => {
  const names = {
    organization: unique('Named Co'),
    contact: unique('Named Person'),
    deal: unique('Named deal'),
  }
  const ids = await makeBook(request, names)
  await makeContact(request, ids.organizationId, unique('Other Person'))
  await logActivity(request, { contact_id: ids.contactId, description: 'A note' })
  await logActivity(request, { deal_id: ids.dealId, description: 'A call' })

  await page.goto(`/organizations/${ids.organizationId}`)
  await page.getByRole('button', { name: 'Delete' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText(`Delete ${names.organization}?`)
  await expect(dialog).toContainText('Also deletes 2 contacts, 1 deal and 2 activities.')
  await expect(dialog).toContainText(names.contact)
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  await page.goto(`/contacts/${ids.contactId}`)
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(dialog).toContainText('Also deletes 1 deal and 2 activities.')
  await expect(dialog).toContainText(names.deal)
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  await page.goto(`/deals/${ids.dealId}`)
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(dialog).toContainText('Also deletes 1 activity.')
})

test("a blocked organization delete leaves the other organization's deal alone", async ({
  page,
  request,
}) => {
  const leaving = unique('Leaving Co')
  const person = unique('Mover Person')
  const leavingId = await makeOrganization(request, leaving)
  const otherId = await makeOrganization(request, unique('Other Co'))
  const contactId = await makeContact(request, otherId, person)
  const dealId = await makeDeal(request, otherId, contactId)
  // The contact moves to the organization being deleted, and keeps the deal at the other one.
  await request.patch(`/api/contacts/${contactId}`, { data: { organization_id: leavingId } })

  await page.goto(`/organizations/${leavingId}`)
  await page.getByRole('button', { name: 'Delete' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText(`${person} is the main contact on 1 deal at`)
  await expect(dialog.getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close' }).click()
  expect((await request.get(`/api/deals/${dealId}`)).ok()).toBeTruthy()
})

test('Undo brings it all back', async ({ page, request }) => {
  const names = {
    organization: unique('Undo Co'),
    contact: unique('Undo Person'),
    deal: unique('Undo deal'),
  }
  const ids = await makeBook(request, names)
  await page.goto(`/organizations/${ids.organizationId}`)
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page).toHaveURL(/\/organizations$/)
  await expect(page.getByText(`Deleted ${names.organization}`)).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()

  await expect
    .poll(async () => (await request.get(`/api/contacts/${ids.contactId}`)).status())
    .toBe(200)
  await page.goto(`/organizations/${ids.organizationId}`)
  await expect(page.getByRole('list', { name: 'Contacts' })).toContainText(names.contact)
  await expect(page.getByRole('list', { name: 'Deals' })).toContainText(names.deal)
})

test('Recently deleted restores with linked records', async ({ page, request }) => {
  const names = {
    organization: unique('Restore Co'),
    contact: unique('Restore Person'),
    deal: unique('Restore deal'),
  }
  const ids = await makeBook(request, names)
  await request.delete(`/api/organizations/${ids.organizationId}`)

  await page.goto('/deleted')
  const entry = page.getByRole('row').filter({ hasText: names.organization })
  await expect(entry).toContainText('Organization')
  await expect(entry).toContainText('1 contact and 1 deal')
  await expect(entry).toContainText('30 days')
  await entry.getByRole('button', { name: `Restore ${names.organization}` }).click()
  await expect(entry).toHaveCount(0)

  await page.goto(`/contacts/${ids.contactId}`)
  await expect(page.getByRole('link', { name: names.organization })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Deals' })).toContainText(names.deal)
})

test('a restore whose parent is gone is refused with its message', async ({ page, request }) => {
  const names = { organization: unique('Parent Co'), contact: unique('Child Person') }
  const ids = await makeBook(request, names)
  await request.delete(`/api/contacts/${ids.contactId}`)
  await request.delete(`/api/organizations/${ids.organizationId}`)

  await page.goto('/deleted')
  const contactRow = page.getByRole('row').filter({ hasText: names.contact })
  await expect(contactRow).toContainText(`Restore ${names.organization} first`)
  await expect(contactRow.getByRole('button', { name: /Restore/ })).toHaveCount(0)

  // Once the organization is back, the contact can come back too.
  await page.getByRole('button', { name: `Restore ${names.organization}` }).click()
  await expect(contactRow.getByRole('button', { name: `Restore ${names.contact}` })).toBeVisible()
  await contactRow.getByRole('button', { name: `Restore ${names.contact}` }).click()
  await expect(contactRow).toHaveCount(0)
  expect((await request.get(`/api/contacts/${ids.contactId}`)).ok()).toBeTruthy()
})
