import { expect, test } from './fixtures'
import { getJson } from './helpers'

test('the app opens on the dashboard', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByTestId('tile-open-pipeline-figure')).toHaveText(/^\$/)
  await expect(page.getByTestId('funnel-new-count')).toBeVisible()
})

test('every screen shows data', async ({ page, request }) => {
  await page.goto('/pipeline')
  await expect(page.getByRole('heading', { level: 1, name: 'Pipeline' })).toBeVisible()
  await expect(page.getByTestId('deal-card').first()).toBeVisible()

  for (const [path, title] of [
    ['/deals', 'Deals'],
    ['/contacts', 'Contacts'],
    ['/organizations', 'Organizations'],
  ] as const) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(page.locator('tbody tr')).toHaveCount(50)
  }

  const [organization] = await getJson<{ id: number; name: string }[]>(request, '/organizations')
  await page.goto(`/organizations/${organization.id}`)
  await expect(page.getByRole('heading', { level: 1, name: organization.name })).toBeVisible()

  const [contact] = await getJson<{ id: number; name: string }[]>(request, '/contacts')
  await page.goto(`/contacts/${contact.id}`)
  await expect(page.getByRole('heading', { level: 1, name: contact.name })).toBeVisible()

  const [deal] = await getJson<{ id: number; name: string }[]>(request, '/deals')
  await page.goto(`/deals/${deal.id}`)
  await expect(page.getByRole('heading', { level: 1, name: deal.name })).toBeVisible()
  await expect(page.getByTestId('deal-tcv')).toHaveText(/^\$/)

  await page.goto('/deleted')
  await expect(page.getByRole('heading', { level: 1, name: 'Recently deleted' })).toBeVisible()
  const deleted = await getJson<unknown[]>(request, '/deletions')
  if (deleted.length) await expect(page.locator('tbody tr')).toHaveCount(deleted.length)
  else await expect(page.getByText('Nothing deleted in the last 30 days.')).toBeVisible()
})
