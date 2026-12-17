import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { getJson } from './helpers'

/** From here up the board's columns fit, and the top bar shows its side labels. */
const WIDE = 1440
const WIDTHS = [WIDE, 1280, 1024]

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
    '/people',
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

    // The board scrolls inside itself when its six columns don't fit.
    await page.goto('/pipeline')
    const board = page.getByTestId('board')
    await expect(board).toBeVisible()
    const overflow = await board.evaluate((element) => element.scrollWidth - element.clientWidth)
    expect(overflow > 0).toBe(width < WIDE)
  })
}

for (const width of WIDTHS) {
  test(`at ${width} px the menu is centred, with Sign out beside it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    const menu = await page.getByRole('navigation', { name: 'Main' }).boundingBox()
    const inner = await page.evaluate(() => document.documentElement.clientWidth)
    expect(Math.abs(menu!.x + menu!.width / 2 - inner / 2)).toBeLessThanOrEqual(2)

    // From 1440 px the names show. Below that only the icons do, with the name as a tooltip.
    const labelled = width >= WIDE
    for (const name of ['People', 'Recently deleted', 'Sign out']) {
      const item = page.getByRole('banner').getByLabel(name)
      await expect(item).toBeVisible()
      await expect(item.getByText(name)).toBeVisible({ visible: labelled })
      await item.hover()
      await expect(
        page.locator('[data-slot="tooltip-content"]').filter({ hasText: name }),
      ).toBeVisible({ visible: !labelled })
      await page.mouse.move(width / 2, 700, { steps: 5 }) // a tooltip stays while it's crossed
    }
  })
}
