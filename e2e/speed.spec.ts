import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { makeBook, makeOrganization, rowAction, unique } from './helpers'

// SC9: each action finishes within 200 ms, from the action to the finished screen.
const ACTION_MS = 200
const FIRST_LOAD_MS = 1000

/**
 * Time an action inside the page: from the first input event it causes (a press, a release
 * or typing) to the first animation frame where `isDone` holds. Timing in the page leaves out
 * Playwright's own round trips, which would add about 100 ms to every action.
 * `isDone` is the body of a function run in the page that returns true once the screen is finished.
 */
async function timed(page: Page, action: () => Promise<unknown>, isDone: string): Promise<number> {
  await page.evaluate((isDone) => {
    const done = new Function(isDone) as () => boolean
    const timing: { start?: number; end?: number } = {}
    ;(window as unknown as { __timing: typeof timing }).__timing = timing
    const begin = () => {
      if (timing.start !== undefined) return
      timing.start = performance.now()
      const check = () => {
        if (done()) timing.end = performance.now()
        else requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
    }
    for (const type of ['pointerdown', 'pointerup', 'keydown', 'input']) {
      document.addEventListener(type, begin, { capture: true, once: true })
    }
  }, isDone)
  await action()
  const handle = await page.waitForFunction(() => {
    const timing = (window as unknown as { __timing: { start?: number; end?: number } }).__timing
    return timing.end !== undefined && timing.end - (timing.start ?? 0)
  })
  return (await handle.jsonValue()) as number
}

function expectFast(label: string, ms: number, limit = ACTION_MS) {
  test.info().annotations.push({ type: 'timing', description: `${label}: ${Math.round(ms)} ms` })
  expect(ms, `${label} took ${Math.round(ms)} ms`).toBeLessThan(limit)
}

// Page-side checks, as expressions.
const rowCount = `document.querySelectorAll('tbody tr').length`
const noDialog = `!document.querySelector('[role=dialog],[role=alertdialog]')`
const rowsInclude = (text: string) =>
  `[...document.querySelectorAll('tbody tr')].some((row) => row.textContent.includes(${JSON.stringify(text)}))`
// The URL changes before the old page leaves, so the new page's own heading is checked too.
const titled = (title: string) => `document.querySelector('h1')?.textContent === '${title}'`
const tableShows = (title: string) => `return ${titled(title)} && ${rowCount} === 50`

async function settledDialog(page: Page, role: 'dialog' | 'alertdialog') {
  const dialog = page.getByRole(role)
  await expect(dialog).toBeVisible()
  await dialog.evaluate((element) => Promise.all(element.getAnimations().map((a) => a.finished)))
}

test('the first load is under 1 second', async ({ page }) => {
  // Vite compiles each file the first time it's asked for, so that's done once before timing.
  await page.goto('/')
  await expect(page.getByTestId('funnel-new-count')).toBeVisible()
  await page.goto('about:blank')
  await page.goto('/', { waitUntil: 'commit' })
  // performance.now() counts from the start of the navigation.
  const handle = await page.waitForFunction(
    () => document.querySelector('[data-testid="funnel-new-count"]') && performance.now(),
  )
  expectFast('first load', (await handle.jsonValue()) as number, FIRST_LOAD_MS)
})

test('moving between pages, searching and sorting', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('funnel-new-count')).toBeVisible()
  const visits: [string, string][] = [
    [
      'Pipeline',
      `return ${titled('Pipeline')} && !!document.querySelector('[data-testid=deal-card]')`,
    ],
    ['Deals', tableShows('Deals')],
    ['Contacts', tableShows('Contacts')],
    ['Organizations', tableShows('Organizations')],
    [
      'Dashboard',
      `return ${titled('Dashboard')} && !!document.querySelector('[data-testid=funnel-new-count]')`,
    ],
  ]
  for (const [link, isDone] of visits) {
    const ms = await timed(
      page,
      () => page.getByRole('link', { name: link, exact: true }).click(),
      isDone,
    )
    expectFast(`open ${link}`, ms)
  }

  await page.getByRole('link', { name: 'Contacts', exact: true }).click()
  await expect(page.locator('tbody tr')).toHaveCount(50)
  const name = (await page.locator('tbody tr td').first().innerText()).trim()
  const search = page.getByRole('searchbox', { name: 'Search contacts' })
  // A search for one name leaves a handful of the 1,000 contacts.
  expectFast(
    'search',
    await timed(page, () => search.fill(name), `return ${rowCount} < 50 && ${rowsInclude(name)}`),
  )
  await search.fill('')
  await expect(page.locator('tbody tr')).toHaveCount(50)

  const heading = page.getByRole('columnheader', { name: 'Name' })
  const sorted = `return document.querySelector('th[aria-sort="ascending"]') !== null`
  expectFast('sort', await timed(page, () => heading.getByRole('button').click(), sorted))
})

test('saving, deleting and undoing', async ({ page, request }) => {
  const name = unique('Speedy Co')
  await makeOrganization(request, name)
  await page.goto('/organizations')
  await page.getByRole('searchbox', { name: 'Search organizations' }).fill(name)
  await expect(page.locator('tbody tr')).toHaveCount(1)

  await rowAction(page, name, 'Edit')
  await page.getByLabel('Industry').fill('Logistics')
  await settledDialog(page, 'dialog')
  const saved = `return ${noDialog} && ${rowsInclude('Logistics')}`
  expectFast(
    'save',
    await timed(page, () => page.getByRole('button', { name: 'Save' }).click(), saved),
  )

  await rowAction(page, name, 'Delete')
  const confirm = page.getByRole('alertdialog').getByRole('button', { name: 'Delete' })
  await expect(confirm).toBeEnabled()
  await settledDialog(page, 'alertdialog')
  expectFast(
    'delete',
    await timed(page, () => confirm.click(), `return ${noDialog} && ${rowCount} === 0`),
  )

  expectFast(
    'undo',
    await timed(
      page,
      () => page.getByRole('button', { name: 'Undo' }).click(),
      `return ${rowCount} === 1`,
    ),
  )
})

test('dropping a dragged card', async ({ page, request }) => {
  const { dealId } = await makeBook(request, {}, { stage: 'new' })
  await page.goto('/pipeline')
  const from = await page.locator(`[data-deal-id="${dealId}"]`).boundingBox()
  const to = await page
    .getByTestId('column-qualified')
    .getByTestId('deal-card')
    .first()
    .boundingBox()
  if (!from || !to) throw new Error('No cards to drag between')
  // The drag itself is the person's hand; the timing starts when the card is let go.
  const point = { x: to.x + to.width / 2, y: to.y + to.height * 0.25 }
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 6, from.y + from.height / 2 + 6, { steps: 3 })
  await page.mouse.move(point.x, point.y, { steps: 20 })
  await page.mouse.move(point.x, point.y + 1, { steps: 2 })
  const dropped = `return document.querySelector('[data-testid=column-qualified] [data-testid=deal-card]')?.dataset.dealId === '${dealId}'`
  expectFast('drop', await timed(page, () => page.mouse.up(), dropped))
})
