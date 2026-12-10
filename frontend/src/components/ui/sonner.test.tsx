import { act, render, screen } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, expect, test } from 'vitest'
import { setTheme } from '@/lib/theme'
import { Toaster } from './sonner'

afterEach(() => {
  act(() => toast.dismiss())
  document.documentElement.classList.remove('dark')
  localStorage.clear()
})

test('toasts follow the mode', async () => {
  render(<Toaster />)
  act(() => {
    toast('Deal deleted')
  })
  await screen.findByText('Deal deleted')
  const toaster = document.querySelector('[data-sonner-toaster]')
  expect(toaster).toHaveAttribute('data-sonner-theme', 'light')
  act(() => setTheme('dark'))
  expect(toaster).toHaveAttribute('data-sonner-theme', 'dark')
})
