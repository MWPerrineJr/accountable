// Signing in, with the real supabase-js and Supabase's answers made up here, so nothing leaves
// this computer. The backend is in local mode, so these check what the browser shows and sends.
import type { BrowserContext, Page, Request } from '@playwright/test'
import { expect, test } from './fixtures'
import { getJson } from './helpers'

// The app's own address, so a request these tests forget to answer still stays on this computer.
const SUPABASE = `http://localhost:${process.env.ACCOUNTABLE_TEST_WEB_PORT}`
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
      json: { local: false, supabase_url: SUPABASE, publishable_key: 'sb_publishable_made-up' },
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

const TEMPORARY = 'Kf7m-Qz3p-Wn8x'

/** Someone just added: the API refuses them every page until they've chosen a password. */
async function useTemporaryPassword(context: BrowserContext): Promise<void> {
  let hasChosen = false
  let wrongPasswords = 0
  await context.route('**/api/**', (route) =>
    hasChosen
      ? route.continue()
      : route.fulfill({ status: 403, json: { detail: 'Choose your own password first.' } }),
  )
  await context.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        id: 7,
        name: 'Ann Lee',
        email: EMAIL,
        role: 'rep',
        must_change_password: !hasChosen,
      },
    }),
  )
  await context.route('**/api/me/password', (route) => {
    const body = route.request().postDataJSON() as { current_password: string }
    if (body.current_password === TEMPORARY) {
      hasChosen = true
      return route.fulfill({ status: 204 })
    }
    wrongPasswords += 1
    return wrongPasswords < 5
      ? route.fulfill({
          status: 422,
          json: {
            detail: 'Check the highlighted fields.',
            errors: { current_password: 'Wrong password.' },
          },
        })
      : route.fulfill({ status: 401, json: { detail: 'Sign in to use Accountable.' } })
  })
}

async function choosePassword(page: Page, temporary: string): Promise<void> {
  await page.getByLabel('Temporary password').fill(temporary)
  await page.getByLabel('New password', { exact: true }).fill('a better one')
  await page.getByLabel('New password again').fill('a better one')
  await page.getByRole('button', { name: 'Save password' }).click()
}

const chooseTitle = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Choose your password' })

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
      (session) => localStorage.setItem('accountable-sign-in', JSON.stringify(session)),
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

test.describe('a temporary password', () => {
  test.beforeEach(async ({ context }) => {
    await useSharedMode(context)
    await useTemporaryPassword(context)
  })

  test('has to be replaced first, then the page that was asked for opens', async ({ page }) => {
    const requests = apiRequests(page)
    await page.goto('/deals?stage=won')
    await signIn(page)
    await expect(chooseTitle(page)).toBeVisible()
    await expect(page.getByRole('navigation')).toHaveCount(0)
    await page.reload()
    await expect(chooseTitle(page)).toBeVisible()
    expect(new Set(requests.map((r) => new URL(r.url()).pathname))).toEqual(new Set(['/api/me']))

    await choosePassword(page, TEMPORARY)
    await expect(page.getByRole('heading', { level: 1, name: 'Deals' })).toBeVisible()
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe('/deals?stage=won')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Deals' })).toBeVisible()
  })

  test('Sign out leaves without choosing', async ({ page }) => {
    await page.goto('/')
    await signIn(page)
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(signInTitle(page)).toBeVisible()
  })

  test.describe('typed wrong', () => {
    test.use({ allowedErrors: [/status of 4(22|01)/] })
    test('says so under its field, and the fifth time signs out', async ({ page }) => {
      await page.goto('/')
      await signIn(page)
      for (let attempt = 1; attempt < 5; attempt += 1) {
        const answered = page.waitForResponse('**/api/me/password')
        await choosePassword(page, 'wrong')
        await answered
        await expect(page.locator('#current-password-error')).toHaveText('Wrong password.')
        await expect(page.getByLabel('New password again')).toHaveValue('a better one')
      }
      await choosePassword(page, 'wrong')
      await expect(signInTitle(page)).toBeVisible()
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
