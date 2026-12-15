// Signing in, with the real supabase-js and Supabase's answers made up here, so nothing leaves
// this computer. The backend is in local mode, so these check what the browser shows and sends.
import type { BrowserContext, Page, Request } from '@playwright/test'
import { expect, test } from './fixtures'
import { getJson } from './helpers'

const SUPABASE = 'http://localhost:5174'
const EMAIL = 'ann@example.com'
const PASSWORD = 'right'

function base64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}

function makeSession(name: string, expiresIn = 3600) {
  const expires_at = Math.floor(Date.now() / 1000) + expiresIn
  const header = base64url({ alg: 'ES256', typ: 'JWT' })
  return {
    access_token: `${header}.${base64url({ sub: 'user-1', exp: expires_at, name })}.c2ln`,
    refresh_token: `refresh-${name}`,
    token_type: 'bearer',
    expires_in: expiresIn,
    expires_at,
    user: { id: 'user-1', email: EMAIL, aud: 'authenticated' },
  }
}

/** Shared mode for a whole context, its other tabs included. */
async function useSharedMode(context: BrowserContext): Promise<void> {
  await context.route('**/config.json', (route) =>
    route.fulfill({
      json: { local: false, supabase_url: SUPABASE, publishable_key: 'made-up-publishable' },
    }),
  )
  await context.route('**/auth/v1/token*', (route) => {
    const body = route.request().postDataJSON() as { password?: string; refresh_token?: string }
    if (body.refresh_token) return route.fulfill({ json: makeSession('renewed') })
    return body.password === PASSWORD
      ? route.fulfill({ json: makeSession('ann') })
      : route.fulfill({
          status: 400,
          json: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
        })
  })
  await context.route('**/auth/v1/logout*', (route) => route.fulfill({ status: 204 }))
}

async function signIn(page: Page, password = PASSWORD, email = EMAIL): Promise<void> {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

function apiRequests(page: Page): Request[] {
  const requests: Request[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api')) requests.push(request)
  })
  return requests
}

const signInTitle = (page: Page) => page.getByRole('heading', { level: 1, name: 'Sign in' })

test.describe('shared mode', () => {
  test.beforeEach(({ context }) => useSharedMode(context))

  test('signed out, every page is the sign-in screen and asks the API for nothing', async ({
    page,
    request,
  }) => {
    const [organization] = await getJson<{ id: number }[]>(request, '/organizations')
    const [contact] = await getJson<{ id: number }[]>(request, '/contacts')
    const [deal] = await getJson<{ id: number }[]>(request, '/deals')
    const requests = apiRequests(page)
    for (const path of [
      '/',
      '/pipeline',
      '/deals',
      `/deals/${deal.id}`,
      '/contacts',
      `/contacts/${contact.id}`,
      '/organizations',
      `/organizations/${organization.id}`,
      '/deleted',
    ]) {
      await page.goto(path)
      await expect(signInTitle(page)).toBeVisible()
      await expect(page.getByRole('navigation')).toHaveCount(0)
      await expect(page.getByText('Local mode')).toHaveCount(0)
    }
    expect(requests.map((r) => r.url())).toEqual([])
  })

  test.describe('a wrong password', () => {
    test.use({ allowedErrors: [/status of 400/] })
    test('says so, and the right one then works', async ({ page }) => {
      await page.goto('/')
      await signIn(page, 'wrong')
      await expect(page.getByRole('alert')).toHaveText('Wrong email or password.')
      await expect(page.getByLabel('Email')).toHaveValue(EMAIL)
      await signIn(page)
      await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
    })
  })

  test('opens the page that was asked for, and its requests carry the token', async ({ page }) => {
    const requests = apiRequests(page)
    await page.goto('/deals?stage=won')
    await signIn(page, PASSWORD, ` ${EMAIL} `)
    await expect(page.getByRole('heading', { level: 1, name: 'Deals' })).toBeVisible()
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe('/deals?stage=won')
    expect(requests.length).toBeGreaterThan(0)
    for (const request of requests)
      expect(request.headers()['authorization']).toMatch(/^Bearer .+\..+\.c2ln$/)
  })

  test('stays signed in after a reload, and signs out in every tab', async ({ page, context }) => {
    await page.goto('/organizations')
    await signIn(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Organizations' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Organizations' })).toBeVisible()

    const second = await context.newPage()
    await second.goto('/contacts')
    await expect(second.getByRole('heading', { level: 1, name: 'Contacts' })).toBeVisible()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(signInTitle(page)).toBeVisible()
    await expect(signInTitle(second)).toBeVisible()
    await page.reload()
    await expect(signInTitle(page)).toBeVisible()
  })

  test('a laptop waking after the token ran out stays signed in', async ({ page }) => {
    await page.goto('/')
    await page.evaluate(
      (session) => localStorage.setItem('sb-localhost-auth-token', JSON.stringify(session)),
      makeSession('old', -60),
    )
    const requests = apiRequests(page)
    await page.goto('/deals')
    await expect(page.getByRole('heading', { level: 1, name: 'Deals' })).toBeVisible()
    const token = requests[0].headers()['authorization'].split('.')[1]
    expect(JSON.parse(Buffer.from(token, 'base64url').toString())).toMatchObject({
      name: 'renewed',
    })
  })
})

test('local mode: Sign out shows the screen, and any email and password will do', async ({
  page,
}) => {
  await page.goto('/contacts')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByText('Local mode: any email and password will do.')).toBeVisible()
  await signIn(page, 'anything', 'anyone@example.com')
  await expect(page.getByRole('heading', { level: 1, name: 'Contacts' })).toBeVisible()

  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Contacts' })).toBeVisible()
})
