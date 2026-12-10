import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { getJson } from './helpers'

const WIDTHS = [1280, 1024]

async function pages(page: Page): Promise<string[]> {
  const [organization] = await getJson<{ id: number }[]>(page.request, '/organizations')
  const [contact] = await getJson<{ id: number }[]>(page.request, '/contacts')
  const [deal] = await getJson<{ id: number }[]>(page.request, '/deals')
  return [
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
}

/** How far the page itself scrolls sideways. */
function sidewaysScroll(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
}

for (const width of WIDTHS) {
  test(`at ${width} px no page scrolls sideways except the board`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    for (const path of await pages(page)) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByText('Loading…')).toHaveCount(0)
      expect(await sidewaysScroll(page), `${path} scrolls sideways`).toBe(0)
    }

    // The board scrolls inside itself once its six columns don't fit.
    await page.goto('/pipeline')
    const board = page.getByTestId('board')
    await expect(board).toBeVisible()
    const overflow = await board.evaluate((element) => element.scrollWidth - element.clientWidth)
    expect(overflow).toBeGreaterThan(0)
  })
}
