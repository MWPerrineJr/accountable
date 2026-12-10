import { expect, test } from './fixtures'
import { makeBook } from './helpers'

type Page = import('@playwright/test').Page

async function log(page: Page, type: 'Note' | 'Call' | 'Email', text: string, when?: string) {
  const form = page.getByRole('form', { name: 'Log activity' })
  await form.getByRole('radio', { name: type }).click()
  await form.getByLabel('What happened').fill(text)
  if (when) await form.getByLabel('When').fill(when)
  await form.getByRole('button', { name: 'Log activity' }).click()
  await expect(form.getByLabel('What happened')).toHaveValue('')
}

function entries(page: Page) {
  return page.getByTestId('timeline-entry')
}

test('log a note, call and email on a contact, newest first', async ({ page, request }) => {
  const ids = await makeBook(request)
  await page.goto(`/contacts/${ids.contactId}`)
  await log(page, 'Note', 'Oldest note', '2026-01-05T09:00')
  await log(page, 'Call', 'Middle call', '2026-02-05T09:00')
  await log(page, 'Email', 'Newest email', '2026-03-05T09:00')
  await expect(entries(page)).toHaveCount(3)
  await expect(entries(page).nth(0)).toContainText('Email')
  await expect(entries(page).nth(0)).toContainText('Newest email')
  await expect(entries(page).nth(1)).toContainText('Middle call')
  await expect(entries(page).nth(2)).toContainText('Oldest note')

  await page.reload()
  await expect(entries(page).first()).toContainText('Newest email')
})

test("one logged on a deal shows on its main contact's timeline", async ({ page, request }) => {
  const ids = await makeBook(request)
  await page.goto(`/deals/${ids.dealId}`)
  await log(page, 'Call', 'Talked through pricing')
  await expect(entries(page).first()).toContainText('Talked through pricing')

  await page.goto(`/contacts/${ids.contactId}`)
  await expect(entries(page).first()).toContainText('Talked through pricing')
})

test('a stage change adds its entry, with no Edit or Delete', async ({ page, request }) => {
  const ids = await makeBook(request, {}, { stage: 'proposal' })
  const moved = await request.post(`/api/deals/${ids.dealId}/move`, {
    data: { stage: 'negotiation', index: 0 },
  })
  expect(moved.ok()).toBeTruthy()
  await page.goto(`/deals/${ids.dealId}`)
  const entry = entries(page).filter({ hasText: 'Moved from Proposal to Negotiation' })
  await expect(entry).toHaveCount(1)
  await expect(entry).toContainText('Stage change')
  await expect(entry.getByRole('button', { name: /Actions/ })).toHaveCount(0)
})

test('edit and delete an activity', async ({ page, request }) => {
  const ids = await makeBook(request)
  await page.goto(`/contacts/${ids.contactId}`)
  await log(page, 'Note', 'First draft')
  await entries(page)
    .first()
    .getByRole('button', { name: /Actions/ })
    .click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  await page.getByRole('dialog').getByLabel('What happened').fill('Second draft')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(entries(page).first()).toContainText('Second draft')

  await entries(page)
    .first()
    .getByRole('button', { name: /Actions/ })
    .click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('Nothing else goes with it.')
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(entries(page)).toHaveCount(0)
})

test('a follow-up can be logged and marked done on the timeline', async ({ page, request }) => {
  const ids = await makeBook(request)
  await page.goto(`/contacts/${ids.contactId}`)
  const form = page.getByRole('form', { name: 'Log activity' })
  await form.getByLabel('What happened').fill('Send the case study')
  await form.getByLabel('Follow up on').fill('2030-06-01')
  await form.getByRole('button', { name: 'Log activity' }).click()
  const done = page.getByRole('checkbox', { name: 'Follow-up done: Send the case study' })
  await expect(done).not.toBeChecked()
  await done.click()
  await expect(done).toBeChecked()
  await expect(entries(page).first()).toContainText('Followed up')
})
