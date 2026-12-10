import type { APIRequestContext, Locator, Page } from '@playwright/test'
import { expect } from './fixtures'

let counter = 0

/** A name no other test uses, so tests sharing the database never collide. */
export function unique(prefix: string): string {
  counter += 1
  return `${prefix} ${Date.now().toString(36)}${counter}`
}

async function post<T>(request: APIRequestContext, path: string, data: unknown): Promise<T> {
  const response = await request.post(`/api${path}`, { data })
  expect(response.ok(), `${path}: ${await response.text()}`).toBeTruthy()
  return (await response.json()) as T
}

export type Ids = { organizationId: number; contactId: number; dealId: number }

export async function makeOrganization(
  request: APIRequestContext,
  name = unique('Org'),
): Promise<number> {
  return (await post<{ id: number }>(request, '/organizations', { name, industry: 'Software' })).id
}

export async function makeContact(
  request: APIRequestContext,
  organizationId: number,
  name = unique('Person'),
  extra: Record<string, unknown> = {},
): Promise<number> {
  return (
    await post<{ id: number }>(request, '/contacts', {
      name,
      organization_id: organizationId,
      ...extra,
    })
  ).id
}

export async function makeDeal(
  request: APIRequestContext,
  organizationId: number,
  contactId: number,
  fields: Record<string, unknown> = {},
): Promise<number> {
  return (
    await post<{ id: number }>(request, '/deals', {
      name: unique('Deal'),
      organization_id: organizationId,
      contact_id: contactId,
      value_usd: 10_000,
      ...fields,
    })
  ).id
}

/** An organization with one contact and one deal. */
export async function makeBook(
  request: APIRequestContext,
  names: { organization?: string; contact?: string; deal?: string } = {},
  dealFields: Record<string, unknown> = {},
): Promise<Ids> {
  const organizationId = await makeOrganization(request, names.organization)
  const contactId = await makeContact(request, organizationId, names.contact)
  const dealId = await makeDeal(request, organizationId, contactId, {
    ...(names.deal ? { name: names.deal } : {}),
    ...dealFields,
  })
  return { organizationId, contactId, dealId }
}

export async function logActivity(
  request: APIRequestContext,
  data: Record<string, unknown>,
): Promise<number> {
  return (await post<{ id: number }>(request, '/activities', { type: 'note', ...data })).id
}

export async function getJson<T>(request: APIRequestContext, path: string): Promise<T> {
  const response = await request.get(`/api${path}`)
  expect(response.ok()).toBeTruthy()
  return (await response.json()) as T
}

/** The table row that contains a piece of text. */
export function row(page: Page, text: string): Locator {
  return page.getByRole('row').filter({ hasText: text })
}

/** Choose Edit or Delete from a table row's actions menu. */
export async function rowAction(
  page: Page,
  text: string,
  action: 'Edit' | 'Delete',
): Promise<void> {
  await row(page, text)
    .getByRole('button', { name: /Actions/ })
    .click()
  await page.getByRole('menuitem', { name: action }).click()
}

/** Pick an option in a searchable organization or contact picker. */
export async function pick(page: Page, label: string, option: string): Promise<void> {
  await page.getByRole('combobox', { name: label }).click()
  // Only the picker that's open, not one still fading out.
  const picker = page.locator('[data-slot="popover-content"][data-state="open"]')
  await picker.getByPlaceholder('Search…').fill(option)
  await picker.getByRole('option', { name: option }).first().click()
}

/** Type into a table's search box. */
export async function search(page: Page, label: string, text: string): Promise<void> {
  await page.getByRole('searchbox', { name: label }).fill(text)
}

/**
 * Drag with the mouse in small steps, as dnd-kit's pointer sensor needs real moves.
 * The card is held by its middle, so the point `to` is where its middle ends up.
 */
export async function drag(page: Page, from: Locator, to: { x: number; y: number }): Promise<void> {
  const box = await from.boundingBox()
  if (!box) throw new Error('Nothing to drag')
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 6, start.y + 6, { steps: 3 })
  await page.mouse.move(to.x, to.y, { steps: 20 })
  await page.mouse.move(to.x, to.y + 1, { steps: 2 })
  await page.mouse.up()
}
