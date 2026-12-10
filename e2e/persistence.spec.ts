import { expect, test } from './fixtures'
import { row, rowAction, search, unique } from './helpers'

// A restart is tested in tests/test_startup.py.
test('added, edited and deleted records are as they were left after a refresh', async ({
  page,
}) => {
  const kept = unique('Kept Ltd')
  const gone = unique('Gone Ltd')
  await page.goto('/organizations')
  for (const name of [kept, gone]) {
    await page.getByRole('button', { name: 'Add organization' }).click()
    await page.getByLabel('Name').fill(name)
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
  }

  await page.reload()
  await search(page, 'Search organizations', kept)
  await expect(row(page, kept)).toHaveCount(1)

  await rowAction(page, kept, 'Edit')
  await page.getByLabel('Website').fill('kept.example')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, kept)).toContainText('kept.example')

  await search(page, 'Search organizations', gone)
  await rowAction(page, gone, 'Delete')
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(row(page, gone)).toHaveCount(0)

  await page.reload()
  await search(page, 'Search organizations', kept)
  await expect(row(page, kept)).toContainText('kept.example')
  await search(page, 'Search organizations', gone)
  await expect(page.locator('tbody tr')).toHaveCount(0)
})
