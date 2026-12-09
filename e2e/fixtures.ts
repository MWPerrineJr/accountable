import { test as base, expect } from '@playwright/test'

/**
 * A `page` that fails the test on any console error, uncaught error, or request that
 * leaves localhost (SC11, and fonts that ship with the app).
 */
export const test = base.extend<{ allowedErrors: RegExp[] }>({
  // A test that makes a request fail on purpose names the console error it expects.
  allowedErrors: [[], { option: true }],
  page: async ({ page, allowedErrors }, use) => {
    const problems: string[] = []
    page.on('console', (message) => {
      const text = message.text()
      if (message.type() === 'error' && !allowedErrors.some((allowed) => allowed.test(text))) {
        problems.push(`console error: ${text}`)
      }
    })
    page.on('pageerror', (error) => problems.push(`page error: ${error.message}`))
    page.on('request', (request) => {
      const { hostname, protocol } = new URL(request.url())
      const local = ['localhost', '127.0.0.1'].includes(hostname)
      if (!local && protocol !== 'data:' && protocol !== 'blob:') {
        problems.push(`request left localhost: ${request.url()}`)
      }
    })
    await use(page)
    expect(problems, 'console errors and outside requests').toEqual([])
  },
})

export { expect }
