import { expect, test } from './fixtures'

// The app's mode comes from the `dark` class on <html>, never from the device setting,
// so shadcn/ui's `dark:` classes must not switch on when only the device is dark.
test('light mode ignores a device set to dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/contacts')
  const searchBox = page.getByRole('searchbox', { name: 'Search contacts' })
  await expect(searchBox).toHaveCSS('background-color', 'rgb(255, 255, 255)')
})
