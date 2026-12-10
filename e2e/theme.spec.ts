import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { getJson } from './helpers'

const LIGHT_PAGE = 'rgb(240, 244, 245)'
const DARK_PAGE = 'rgb(4, 35, 46)'

function toggle(page: Page) {
  return page.getByRole('button', { name: /^Switch to (dark|light) mode$/ })
}

async function expectMode(page: Page, mode: 'light' | 'dark') {
  await expect(page.locator('html')).toHaveClass(mode === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b)/)
  await expect(page.locator('body')).toHaveCSS(
    'background-color',
    mode === 'dark' ? DARK_PAGE : LIGHT_PAGE,
  )
}

test('opens in light mode', async ({ page }) => {
  await page.goto('/')
  await expectMode(page, 'light')
  await expect(page.getByRole('button', { name: 'Switch to dark mode' })).toBeVisible()
})

test('the choice is remembered after a reload, both ways', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expectMode(page, 'dark')
  await page.reload()
  await expectMode(page, 'dark')
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible()

  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  await expectMode(page, 'light')
  await page.reload()
  await expectMode(page, 'light')
})

test('a saved dark choice is dark from the first paint', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accountable-theme', 'dark'))
  // Serve an empty app so React never runs: the class must come from index.html's script.
  await page.route('**/src/main.tsx', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: '' }),
  )
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('html')).toHaveClass(/\bdark\b/)
})

test('opens light when storage cannot be read', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('accountable-theme', 'dark')
    Storage.prototype.getItem = () => {
      throw new Error('storage blocked')
    }
  })
  await page.goto('/')
  await expectMode(page, 'light')
  await toggle(page).click()
  await expectMode(page, 'dark')
})

test('another open tab follows a switch', async ({ page, context }) => {
  const other = await context.newPage()
  await page.goto('/')
  await other.goto('/pipeline')
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expectMode(other, 'dark')
  await expect(other.getByRole('button', { name: 'Switch to light mode' })).toBeVisible()
  await other.getByRole('button', { name: 'Switch to light mode' }).click()
  await expectMode(page, 'light')
})

test('the toggle is on every page and switches it', async ({ page, request }) => {
  const [organization] = await getJson<{ id: number }[]>(request, '/organizations')
  const [contact] = await getJson<{ id: number }[]>(request, '/contacts')
  const [deal] = await getJson<{ id: number }[]>(request, '/deals')
  const routes = [
    '/',
    '/pipeline',
    '/deals',
    '/contacts',
    '/organizations',
    '/deleted',
    `/organizations/${organization.id}`,
    `/contacts/${contact.id}`,
    `/deals/${deal.id}`,
  ]
  for (const route of routes) {
    await page.goto(route)
    await expectMode(page, 'light')
    await toggle(page).click()
    await expectMode(page, 'dark')
    await toggle(page).click()
    await expectMode(page, 'light')
  }
})

// The app's mode comes from the `dark` class on <html>, never from the device setting,
// so shadcn/ui's `dark:` classes must not switch on when only the device is dark.
test('light mode ignores a device set to dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/contacts')
  const searchBox = page.getByRole('searchbox', { name: 'Search contacts' })
  await expect(searchBox).toHaveCSS('background-color', 'rgb(255, 255, 255)')
})
