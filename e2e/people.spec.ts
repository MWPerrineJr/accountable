// The People page in local mode, where nothing is asked of Supabase and any password is right
// except "wrong". Each test leaves the list as it found it, as the suite shares one database.
import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { getJson, row, unique } from './helpers'

const YOUR_PASSWORD = 'anything'
const TEMPORARY = /^\w{4}-\w{4}-\w{4}$/

const dialog = (page: Page) => page.getByRole('dialog')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const temporaryPassword = (page: Page): Locator => dialog(page).getByText(TEMPORARY)

async function addPerson(page: Page, name: string, email: string): Promise<void> {
  await button(page, 'Add person').click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Your password').fill(YOUR_PASSWORD)
  await button(page, 'Save').click()
}

async function removePerson(page: Page, name: string): Promise<void> {
  await button(page, `Remove ${name}`).click()
  await page.getByLabel('Your password').fill(YOUR_PASSWORD)
  await button(page, 'Remove').click()
  await expect(dialog(page)).toBeHidden()
  await expect(row(page, name)).toHaveCount(0)
}

test.describe('someone new', () => {
  // The refusal tried on purpose.
  test.use({ allowedErrors: [/status of 422/], permissions: ['clipboard-read', 'clipboard-write'] })

  test('is added, edited, not reset with the wrong password, and removed', async ({ page }) => {
    const name = unique('Sam')
    const email = `${name.replace(' ', '.')}@example.com`.toLowerCase()
    await page.goto('/')
    await page.getByRole('link', { name: 'People' }).click()
    await addPerson(page, name, email)

    // The password stays through Escape, a click outside and Back.
    await expect(temporaryPassword(page)).toBeVisible()
    await expect(dialog(page)).toContainText(`Pass this on to ${name}. It won't be shown again.`)
    const password = (await temporaryPassword(page).textContent())!
    await page.keyboard.press('Escape')
    await page.mouse.click(5, 5)
    await page.goBack()
    await expect(temporaryPassword(page)).toHaveText(password)
    expect(new URL(page.url()).pathname).toBe('/people')
    await button(page, 'Copy').click()
    await expect(dialog(page).getByRole('status')).toHaveText('Copied.')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(password)
    await button(page, 'Done').click()
    await expect(dialog(page)).toBeHidden()
    await expect(button(page, 'Add person')).toBeFocused()
    expect(await page.content()).not.toContain(password)
    await expect(row(page, name)).toContainText(email)
    await expect(row(page, name)).toContainText('Sales rep')
    await expect(row(page, name)).toContainText("Hasn't signed in yet")

    await button(page, `Edit ${name}`).click()
    await expect(page.getByLabel('Your password')).toHaveValue('')
    await page.getByRole('combobox', { name: 'Role' }).click()
    await page.getByRole('option', { name: 'Manager' }).click()
    await page.getByLabel('Your password').fill(YOUR_PASSWORD)
    await button(page, 'Save').click()
    await expect(dialog(page)).toBeHidden()
    await expect(row(page, name)).toContainText('Manager')
    await expect(button(page, `Edit ${name}`)).toBeFocused()

    await button(page, `Reset password for ${name}`).click()
    await page.getByLabel('Your password').fill('wrong')
    await button(page, 'Reset password').click()
    await expect(page.locator('#your-password-error')).toHaveText('Wrong password.')
    await expect(temporaryPassword(page)).toHaveCount(0)
    await button(page, 'Cancel').click()

    await removePerson(page, name)
    await expect(button(page, 'Add person')).toBeFocused()
    const people = await getJson<{ email: string }[]>(page.request, '/people')
    expect(people.map((person) => person.email)).not.toContain(email)
  })
})

test('the made-up user changes their own password, and has no Remove', async ({ page }) => {
  const me = await getJson<{ name: string; email: string }>(page.request, '/me')
  await page.goto('/people')
  const mine = row(page, me.email)
  await expect(mine).toContainText('You')
  await expect(mine.getByRole('button')).toHaveText(['Edit', 'Change password'])

  await mine.getByRole('button', { name: /Change password/ }).click()
  await page.getByLabel('Current password').fill(YOUR_PASSWORD)
  await page.getByLabel('New password *', { exact: true }).fill('a much better one')
  await page.getByLabel('New password again').fill('a much better one')
  await button(page, 'Save').click()
  await expect(page.getByText('Password changed. Your other devices are signed out.')).toBeVisible()
  await expect(dialog(page)).toBeHidden()
  await page.reload()
  await expect(row(page, me.email)).toBeVisible()
})
